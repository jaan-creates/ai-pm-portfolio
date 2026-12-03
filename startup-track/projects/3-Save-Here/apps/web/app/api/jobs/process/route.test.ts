import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const { createAdminClient, enrichCapturedItem, rpc } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  enrichCapturedItem: vi.fn(),
  rpc: vi.fn(),
}));
const item = { id: "item-1", owner_id: "owner-1", original_url: "https://example.test/post" };
let job: Record<string, unknown>;

vi.mock("@/lib/supabase-admin", () => ({ createAdminClient }));
vi.mock("@/lib/link-enrichment", () => ({ enrichCapturedItem }));

function request(secret: string | null = "cron-test-secret") {
  return new Request("http://localhost/api/jobs/process", {
    method: "POST",
    headers: secret ? { authorization: `Bearer ${secret}` } : {},
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CRON_SECRET", "cron-test-secret");
  job = { id: "job-1", item_id: item.id, owner_id: item.owner_id, attempt_count: 1, max_attempts: 3 };
  rpc.mockResolvedValue({ data: [job], error: null });
  enrichCapturedItem.mockResolvedValue(true);
  createAdminClient.mockReturnValue({
    client: {
      rpc,
      from: (table: string) => {
        if (table === "items") return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: item, error: null }),
          update: vi.fn().mockReturnThis(),
        };
        return { update: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ error: null }) };
      },
    },
  });
});

describe("POST /api/jobs/process", () => {
  it("requires the configured bearer secret", async () => {
    const response = await POST(request("wrong-secret"));
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("enriches a claimed link and reports success", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ claimed: 1, succeeded: 1, retried: 0 });
    expect(enrichCapturedItem).toHaveBeenCalledWith(expect.anything(), item.owner_id, item.id, item.original_url);
  });

  it("schedules a bounded retry when enrichment fails", async () => {
    enrichCapturedItem.mockRejectedValue(new Error("provider_unavailable"));
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ claimed: 1, succeeded: 0, retried: 1 });
  });

  it("leaves a visible terminal failure after retries are exhausted", async () => {
    job = { ...job, attempt_count: 3, max_attempts: 3 };
    rpc.mockResolvedValue({ data: [job], error: null });
    enrichCapturedItem.mockRejectedValue(new Error("provider_unavailable"));
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ claimed: 1, succeeded: 0, retried: 0 });
  });
});

afterEach(() => vi.unstubAllEnvs());

it("reports AI readiness to authenticated operators without claiming jobs or exposing secrets", async () => {
  vi.stubEnv("FEATURE_OPENAI_ENRICHMENT", "false");
  vi.stubEnv("OPENAI_API_KEY", "");
  const response = await POST(new Request("http://localhost/api/jobs/process?diagnostics=1", { headers: { authorization: "Bearer cron-test-secret" } }));
  expect(await response.json()).toEqual({ ai_titles_enabled: false, openai_key_configured: false, monthly_cap_inr: 750 });
  expect(rpc).not.toHaveBeenCalled();
});

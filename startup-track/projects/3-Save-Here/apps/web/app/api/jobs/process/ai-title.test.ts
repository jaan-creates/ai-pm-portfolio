import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const { createAdminClient, enrichCapturedItem, from, rpc } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  enrichCapturedItem: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));
const item = {
  id: "item-1", owner_id: "owner-1", original_url: "https://example.test/post",
  title: "Source title", title_source: "source", user_note: null,
  ai_metadata: { preview_description: "A useful source description" },
};
const job = { id: "job-1", item_id: item.id, owner_id: item.owner_id, attempt_count: 1, max_attempts: 3 };
const updates: Array<Record<string, unknown>> = [];
const updateFilters = vi.fn();

vi.mock("@/lib/supabase-admin", () => ({ createAdminClient }));
vi.mock("@/lib/link-enrichment", () => ({ enrichCapturedItem }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CRON_SECRET", "cron-test-secret");
  vi.stubEnv("FEATURE_OPENAI_ENRICHMENT", "true");
  vi.stubEnv("OPENAI_API_KEY", "synthetic-openai-key");
  updates.length = 0;
  updateFilters.mockReturnThis();
  enrichCapturedItem.mockResolvedValue(true);
  rpc.mockImplementation(async (name: string) => {
    if (name === "claim_enrichment_jobs") return { data: [job], error: null };
    if (name === "reserve_ai_title_budget") return { data: true, error: null };
    if (name === "settle_ai_title_budget") return { data: true, error: null };
    if (name === "release_ai_title_budget") return { data: true, error: null };
    return { data: null, error: null };
  });
  const itemQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: item, error: null }),
  };
  const itemTable = {
    ...itemQuery,
    update: vi.fn((value: Record<string, unknown>) => {
      updates.push(value);
      return { eq: updateFilters, error: null };
    }),
  };
  const jobTable = { update: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }) };
  from.mockImplementation((table: string) => table === "items" ? itemTable : jobTable);
  createAdminClient.mockReturnValue({ client: { rpc, from } });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function request() {
  return POST(new Request("http://localhost/api/jobs/process", {
    method: "POST", headers: { authorization: "Bearer cron-test-secret" },
  }));
}

describe("worker AI title budget", () => {
  it("reserves ₹1 within the ₹750 cap, settles usage, and truncates titles to fewer than 30 words", async () => {
    const longTitle = Array.from({ length: 36 }, (_, index) => `title${index}`).join(" ");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      id: "req-test", choices: [{ message: { content: longTitle } }],
      usage: { prompt_tokens: 80, completion_tokens: 40 },
    }), { status: 200 })));
    const response = await request();
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("reserve_ai_title_budget", expect.objectContaining({
      p_budget_inr: 750, p_reservation_inr: 1, p_job_id: job.id,
    }));
    expect(rpc).toHaveBeenCalledWith("settle_ai_title_budget", expect.objectContaining({
      p_job_id: job.id, p_prompt_tokens: 80, p_completion_tokens: 40,
    }));
    const titleUpdate = updates.find((value) => value.title_source === "ai");
    expect(String(titleUpdate?.title).split(/\s+/)).toHaveLength(29);
    expect(updateFilters).toHaveBeenCalledWith("title_source", "source");
    expect(rpc).not.toHaveBeenCalledWith("release_ai_title_budget", expect.anything());
  });

  it("keeps the source title and skips OpenAI when budget is exhausted", async () => {
    rpc.mockImplementation(async (name: string) => name === "claim_enrichment_jobs"
      ? { data: [job], error: null }
      : { data: false, error: null });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await request();
    expect(response.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(updates.some((value) => value.title_source === "ai")).toBe(false);
  });

  it("releases its reservation when OpenAI fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("provider error", { status: 503 })));
    const response = await request();
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("release_ai_title_budget", { p_job_id: job.id });
    expect(updates.some((value) => value.title_source === "ai")).toBe(false);
  });
});

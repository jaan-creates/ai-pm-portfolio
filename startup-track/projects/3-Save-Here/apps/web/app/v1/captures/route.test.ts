import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const { after, createAdminClient, getCaptureTokenPepper, maybeSingle, rpc, update } = vi.hoisted(() => ({
  after: vi.fn(),
  createAdminClient: vi.fn(),
  getCaptureTokenPepper: vi.fn(),
  maybeSingle: vi.fn(),
  rpc: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/lib/supabase-admin", () => ({ createAdminClient }));
vi.mock("@/lib/env", () => ({ getCaptureTokenPepper }));
vi.mock("@/lib/link-enrichment", () => ({ enrichCapturedItem: vi.fn() }));
vi.mock("next/server", async (load) => ({
  ...(await load<typeof import("next/server")>()),
  after,
}));

const deviceId = "6a304b32-9339-4bcd-b902-5aa8c098c65c";
const captureId = "4dbf4715-847f-46d5-9739-9948a5fc2160";
const token = "synthetic-capture-token-for-tests";
const payload = {
  capture_id: captureId,
  input_type: "url",
  shared_url: "https://example.test/resources/?utm_source=demo#part",
  user_note: "Ideas for desks",
  device: { id: deviceId },
};
const stored = {
  capture_id: captureId,
  item_id: "4a55f27a-0805-4ef1-ab87-24e697f34f9a",
  result: "created",
  processing_status: "queued",
};

function post(body: unknown = payload, bearer = token) {
  return POST(new Request("http://localhost/v1/captures", {
    method: "POST",
    headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
    body: JSON.stringify(body),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  getCaptureTokenPepper.mockReturnValue("synthetic-capture-pepper-0123456789");
  const builder = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    maybeSingle,
    update,
  };
  update.mockReturnValue(builder);
  maybeSingle.mockResolvedValue({
    data: {
      id: "synthetic-token-row",
      owner_id: "synthetic-owner",
      device_id: deviceId,
      expires_at: null,
    },
    error: null,
  });
  rpc.mockResolvedValue({ data: stored, error: null });
  createAdminClient.mockReturnValue({
    client: { from: () => builder, rpc },
  });
});

describe("POST /v1/captures", () => {
  it("fails closed when the capture pepper is not configured", async () => {
    getCaptureTokenPepper.mockReturnValue(null);
    const response = await post();
    expect(response.status).toBe(503);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
  it("confirms the durable save before returning success", async () => {
    const response = await post();
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(stored);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("capture_url_or_text", expect.objectContaining({
      p_owner_id: "synthetic-owner",
      p_capture_id: captureId,
      p_canonical_url: "https://example.test/resources",
      p_user_note: "Ideas for desks",
    }));
    expect(after).toHaveBeenCalledOnce();
  });

  it("returns the merged result for a repeated link", async () => {
    rpc.mockResolvedValue({ data: { ...stored, result: "merged" }, error: null });
    const response = await post();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ item_id: stored.item_id, result: "merged" });
  });

  it("marks token lookup outages retryable", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { code: "08006" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await post();
      expect(response.status).toBe(503);
      expect(response.headers.get("Retry-After")).toBe("5");
      expect(await response.json()).toEqual({ error: "capture_temporarily_unavailable" });
      expect(rpc).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  it("marks a dropped capture RPC connection retryable", async () => {
    rpc.mockRejectedValue(new TypeError("fetch failed"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await post();
      expect(response.status).toBe(503);
      expect(response.headers.get("Retry-After")).toBe("5");
      expect(await response.json()).toEqual({ error: "capture_temporarily_unavailable" });
    } finally {
      log.mockRestore();
    }
  });
});

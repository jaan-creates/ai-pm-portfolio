import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  enrichCapturedItem: vi.fn(),
  after: vi.fn(),
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: mocks.after };
});
vi.mock("@/lib/supabase-admin", () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock("@/lib/link-enrichment", () => ({ enrichCapturedItem: mocks.enrichCapturedItem }));

import { POST } from "./route";

function request(body: unknown, authorization?: string) {
  return new Request("https://save-here.example/api/share", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(authorization ? { authorization } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/share", () => {
  const rpc = vi.fn();
  const getUser = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createAdminClient.mockReturnValue({ client: { auth: { getUser }, rpc } });
    getUser.mockResolvedValue({ data: { user: { id: "verified-user" } }, error: null });
    rpc.mockResolvedValue({
      data: { item_id: "saved-item", result: "created" },
      error: null,
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it("rejects a request without a bearer token", async () => {
    const response = await POST(request({ url: "https://youtu.be/abc" }));
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects an expired session", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: "expired" } });
    const response = await POST(request({ url: "https://youtu.be/abc" }, "Bearer expired"));
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects invalid and non-HTTPS URLs before capture", async () => {
    const invalid = await POST(request({ url: "not a link" }, "Bearer valid"));
    const insecure = await POST(request({ url: "http://example.com" }, "Bearer valid"));
    expect(invalid.status).toBe(400);
    expect(insecure.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("uses the authenticated user's ID when capturing a shared link", async () => {
    const response = await POST(request({
      url: "https://youtu.be/abc",
      owner_id: "attacker-selected-user",
    }, "Bearer valid"));

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ saved: true, item_id: "saved-item" });
    expect(rpc).toHaveBeenCalledWith("capture_url_or_text", expect.objectContaining({
      p_owner_id: "verified-user",
      p_device_id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i),
      p_canonical_url: "https://youtu.be/abc",
      p_shared_url: "https://youtu.be/abc",
    }));
    expect(mocks.after).toHaveBeenCalledOnce();
  });

  it("returns a retryable failure when the capture RPC fails", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000" } });
    const response = await POST(request({ url: "https://youtu.be/abc" }, "Bearer valid"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "capture_failed" });
  });
});

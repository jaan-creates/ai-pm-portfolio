import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";
const mocks = vi.hoisted(() => ({ createAuthenticatedSupabaseClient: vi.fn(), refreshCapturedItem: vi.fn(), getUser: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() }));
vi.mock("@/lib/supabase-authenticated", () => ({ createAuthenticatedSupabaseClient: mocks.createAuthenticatedSupabaseClient }));
vi.mock("@/lib/link-enrichment", () => ({ refreshCapturedItem: mocks.refreshCapturedItem }));
const params = { params: Promise.resolve({ id: "item" }) };
const request = (token = "session") => new Request("http://localhost/v1/items/item/reprocess", { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {} });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.eq.mockReturnThis();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "owner" } }, error: null });
  mocks.maybeSingle.mockResolvedValue({ data: { id: "item", original_url: "https://example.com/post" }, error: null });
  mocks.createAuthenticatedSupabaseClient.mockReturnValue({ auth: { getUser: mocks.getUser }, from: () => ({ select: vi.fn().mockReturnThis(), eq: mocks.eq, is: vi.fn().mockReturnThis(), maybeSingle: mocks.maybeSingle }) });
});
it.each(["updated", "unchanged", "unavailable"])("returns an explicit %s result", async (result) => {
  mocks.refreshCapturedItem.mockResolvedValue({ result, message: "Clear result" });
  const response = await POST(request(), params);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ item_id: "item", result, message: "Clear result" });
  expect(mocks.eq).toHaveBeenCalledWith("owner_id", "owner");
});
it("returns a retryable error with a safe explanation", async () => {
  mocks.refreshCapturedItem.mockResolvedValue({ result: "temporary_failure", reason: "timeout", message: "Try again shortly" });
  const response = await POST(request(), params);
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ reason: "timeout" });
});
it("rejects missing and expired sessions", async () => {
  expect((await POST(request(""), params)).status).toBe(401);
  mocks.getUser.mockResolvedValue({ data: { user: null }, error: {} });
  expect((await POST(request(), params)).status).toBe(401);
  expect(mocks.refreshCapturedItem).not.toHaveBeenCalled();
});
it("requires only the signed-in user's RLS-scoped client for refresh", async () => {
  mocks.createAuthenticatedSupabaseClient.mockReturnValue(null);
  expect((await POST(request(), params)).status).toBe(503);
  expect(mocks.createAuthenticatedSupabaseClient).toHaveBeenCalledWith("session");
  expect(mocks.refreshCapturedItem).not.toHaveBeenCalled();
});
it("does not refresh another owner's or a deleted item", async () => {
  mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
  expect((await POST(request(), params)).status).toBe(404);
  expect(mocks.refreshCapturedItem).not.toHaveBeenCalled();
});

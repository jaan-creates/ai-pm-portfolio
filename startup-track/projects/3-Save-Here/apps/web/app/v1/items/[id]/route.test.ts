import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "./route";

const { createAdminClient, getUser, maybeSingle, update } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  getUser: vi.fn(),
  maybeSingle: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/supabase-admin", () => ({ createAdminClient }));

function request(body: unknown, token = "session-token") {
  return new Request("http://localhost/v1/items/item-1", {
    method: "PATCH",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
const params = { params: Promise.resolve({ id: "item-1" }) };

beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "owner-1" } }, error: null });
  maybeSingle.mockResolvedValue({ data: { id: "item-1", status: "pending", title: "My edited title", title_source: "user" }, error: null });
  const builder = {
    update,
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle,
  };
  update.mockReturnValue(builder);
  createAdminClient.mockReturnValue({ client: { auth: { getUser }, from: () => builder } });
});

describe("PATCH /v1/items/:id title editing", () => {
  it("updates only the authenticated owner's title and marks it user-authored", async () => {
    const response = await PATCH(request({ title: "My edited title" }), params);
    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledWith({ title: "My edited title", title_source: "user" });
    expect((await response.json()).item.title_source).toBe("user");
  });

  it("rejects an empty title", async () => {
    const response = await PATCH(request({ title: "   " }), params);
    expect(response.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects expired sessions before updating", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new Error("expired") });
    const response = await PATCH(request({ title: "Another title" }), params);
    expect(response.status).toBe(401);
    expect(update).not.toHaveBeenCalled();
  });
});

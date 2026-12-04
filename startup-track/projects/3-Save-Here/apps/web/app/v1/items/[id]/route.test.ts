import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "./route";

const { createAdminClient, getUser, maybeSingle, update, eq } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  getUser: vi.fn(),
  maybeSingle: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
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
  eq.mockReturnThis();
  const builder = {
    update,
    eq,
    is: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle,
    insert: vi.fn().mockResolvedValue({ error: null }),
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

describe("owner-scoped category editing", () => {
  it("saves a valid category only against the verified account", async () => {
    const response = await PATCH(request({ intent: "visit", owner_id: "another-owner" }), params);
    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledWith({ intent: "visit" });
    expect(eq).toHaveBeenCalledWith("owner_id", "owner-1");
  });
  it("rejects unsupported categories", async () => {
    const response = await PATCH(request({ intent: "administrator" }), params);
    expect(response.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
  it("does not return another account's item", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const response = await PATCH(request({ intent: "visit" }), params);
    expect(response.status).toBe(404);
    expect(eq).toHaveBeenCalledWith("owner_id", "owner-1");
  });
});

it("enforces the 29-word boundary on saved titles", async () => {
  expect((await PATCH(request({ title: Array(29).fill("a").join(" ") }), params)).status).toBe(200);
  update.mockClear();
  const response = await PATCH(request({ title: Array(30).fill("a").join(" ") }), params);
  expect(response.status).toBe(400);
  expect((await response.json()).error).toContain("under 30");
  expect(update).not.toHaveBeenCalled();
});

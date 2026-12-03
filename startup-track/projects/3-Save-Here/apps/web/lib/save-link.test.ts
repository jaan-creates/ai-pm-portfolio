import { describe, expect, it, vi } from "vitest";
import { saveLink } from "./save-link";
describe("signed-in paste capture", () => {
  it("sends the current session and no client-selected owner", async () => {
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ saved: true, result: "created" }), { status: 201 }));
    expect(await saveLink(" https://example.com ", "my note", "session", request)).toBe("Saved to your library.");
    expect(request).toHaveBeenCalledWith("/api/share", expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer session" }), body: JSON.stringify({ url: "https://example.com", text: "my note" }) }));
  });
  it("reports duplicates as existing saves", async () => {
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ saved: true, result: "merged" }), { status: 201 }));
    expect(await saveLink("https://example.com", "", "session", request)).toContain("already");
  });
  it("does not capture without a session and explains an expired session", async () => {
    const request = vi.fn().mockResolvedValue(new Response("{}", { status: 401 }));
    await expect(saveLink("https://example.com", "", undefined, request)).rejects.toThrow("sign-in expired");
    expect(request).not.toHaveBeenCalled();
    await expect(saveLink("https://example.com", "", "expired", request)).rejects.toThrow("sign-in expired");
  });
  it("keeps network failures retryable and reports invalid links", async () => {
    await expect(saveLink("https://example.com", "", "session", vi.fn().mockRejectedValue(new Error("offline")))).rejects.toThrow("link is still here");
    await expect(saveLink("invalid", "", "session", vi.fn().mockResolvedValue(new Response("{}", { status: 400 })))).rejects.toThrow("valid HTTPS");
  });
});

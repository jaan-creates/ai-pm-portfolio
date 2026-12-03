import { describe, expect, it } from "vitest";
import { oauthCallbackMessage } from "./oauth-callback";
describe("OAuth callback feedback", () => {
  it("explains rejected signup returned in a fragment", () => {
    expect(oauthCallbackMessage("", "#error=server_error&error_code=unexpected_failure&error_description=Database+error+saving+new+user")).toContain("invite-only");
  });
  it("handles query callbacks and never renders arbitrary provider text", () => {
    const message = oauthCallbackMessage("?error=server_error&error_description=visit-evil-site", "");
    expect(message).toContain("invited Google account");
    expect(message).not.toContain("evil");
  });
  it("distinguishes cancellation and successful sign-in", () => {
    expect(oauthCallbackMessage("?error=access_denied", "")).toContain("not completed");
    expect(oauthCallbackMessage("", "#access_token=example")).toBeNull();
  });
});

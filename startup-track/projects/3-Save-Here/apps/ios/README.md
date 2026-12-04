# iPhone Share extension

The Next.js PWA remains the main library. This iOS app is a small sign-in host required to install and run the Share extension; it stores the Supabase session in a shared Keychain access group. The extension accepts web URLs, lets the member add one optional tag, and submits them to the same authenticated `/api/items` endpoint as the PWA. Members do not need a separate Shortcut.

## Build setup

1. Open `SaveRecall.xcodeproj` in Xcode on macOS. Set the development team and replace `com.saverecall` with the registered bundle IDs for the app and extension.
2. Register the App Group `group.com.saverecall.shared` and Keychain access group `$(AppIdentifierPrefix)com.saverecall.shared` for both targets. Keep the shared Keychain group enabled on both targets.
3. Set `SAVE_RECALL_APP_URL`, `SAVE_RECALL_SUPABASE_URL`, and `SAVE_RECALL_SUPABASE_ANON_KEY` in both target build configurations. These are public client values; never put the Supabase service-role key in the iOS project.
4. Enable Google as a Supabase OAuth provider. Add `save-recall://auth/callback` to Supabase Auth's allowed redirect URLs. The Google OAuth client still uses Supabase's `/auth/v1/callback` provider callback.
5. Build and install the host app on an iPhone, sign in with an invited Google account, then enable Save & Recall in the iOS Share sheet. For invitees, distribute the host app through the team's chosen iOS app distribution channel; they should not have to build it from Xcode.

If a shared session expires, the extension refreshes it through Supabase Auth. If the user has signed out or never signed in, it asks them to open the host app first. Link saves remain deduplicated by the existing capture function.


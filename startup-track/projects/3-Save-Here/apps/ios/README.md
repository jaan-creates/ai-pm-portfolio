# iPhone Share extension

The Next.js PWA remains the main library. This iOS app is a small sign-in host required to install and run the Share extension; it stores the Supabase session in a shared Keychain access group. The extension accepts web URLs and submits them to the same authenticated `/api/share` endpoint as the PWA.

## Build setup

1. Open `SaveRecall.xcodeproj` in Xcode on macOS. Set the development team and replace `com.saverecall` with the registered bundle IDs for the app and extension.
2. Register the App Group `group.com.saverecall.shared` and Keychain access group `$(AppIdentifierPrefix)com.saverecall.shared` for both targets. Keep the shared Keychain group enabled on both targets.
3. Set `SAVE_RECALL_APP_URL`, `SAVE_RECALL_SUPABASE_URL`, and `SAVE_RECALL_SUPABASE_ANON_KEY` in both target build configurations. These are public client values; never put the Supabase service-role key in the iOS project.
4. Enable Google as a Supabase OAuth provider. Add `save-recall://auth/callback` to Supabase Auth's allowed redirect URLs. The Google OAuth client still uses Supabase's `/auth/v1/callback` provider callback.
5. Build and install the host app on an iPhone, sign in with an invited Google account, then enable Save & Recall in the iOS Share sheet.

If a shared session expires, the extension refreshes it through Supabase Auth. If the user has signed out or never signed in, it asks them to open the host app first. Link saves remain deduplicated by the existing capture function.

## Private Ad Hoc release

The root `save-here-ios.yml` workflow validates plist files and builds both targets for the simulator with signing disabled. It does not create an installable iPhone release.

For the private pilot, use Apple Developer membership, register the test iPhone UDID, create the containing-app and extension identifiers with their shared entitlements, and create Ad Hoc provisioning profiles. Archive the Release host app in Xcode, choose Ad Hoc distribution, and export an IPA for those registered devices. Record app/build version and device smoke results. Do not publish signing certificates, profiles or private keys in this repository.

Supabase now allows the declared `save-recall://auth/callback` URI. Enter only public app/Supabase client settings in the target configurations. The user remains signed into their own Google account; an existing Shortcut is not needed for extension capture.

import SwiftUI
import UIKit
import AuthenticationServices
import CryptoKit

@main
struct SaveRecallApp: App {
    @StateObject private var auth = NativeAuth()

    var body: some Scene {
        WindowGroup {
            ContentView(auth: auth)
                .onOpenURL { auth.handleCallback($0) }
        }
    }
}

@MainActor
final class NativeAuth: NSObject, ObservableObject, ASWebAuthenticationPresentationContextProviding {
    @Published var status = AuthTokenStore.load() == nil ? "Sign in to enable link sharing" : "Signed in. Share links into your library."
    @Published var signedIn = AuthTokenStore.load() != nil
    private var verifier = ""
    private var webSession: ASWebAuthenticationSession?

    private var supabaseUrl: URL? { URL(string: Bundle.main.object(forInfoDictionaryKey: "SupabaseURL") as? String ?? "") }
    private var anonKey: String { Bundle.main.object(forInfoDictionaryKey: "SupabaseAnonKey") as? String ?? "" }

    func signIn() {
        guard let base = supabaseUrl, !anonKey.isEmpty else { status = "Add Supabase app settings in Xcode."; return }
        let random = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        verifier = random.base64URLEncodedString()
        let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64URLEncodedString()
        var components = URLComponents(url: base.appending(path: "auth/v1/authorize"), resolvingAgainstBaseURL: false)
        components?.queryItems = [
            URLQueryItem(name: "provider", value: "google"),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "s256"),
            URLQueryItem(name: "redirect_to", value: "save-recall://auth/callback"),
        ]
        guard let url = components?.url else { status = "Could not start sign-in."; return }
        webSession = ASWebAuthenticationSession(url: url, callbackURLScheme: "save-recall") { [weak self] callback, error in
            Task { @MainActor in
                if let error { self?.status = "Sign-in cancelled or failed: \(error.localizedDescription)"; return }
                guard let callback else { self?.status = "No sign-in response returned."; return }
                self?.handleCallback(callback)
            }
        }
        webSession?.presentationContextProvider = self
        webSession?.prefersEphemeralWebBrowserSession = false
        if webSession?.start() != true { status = "Could not open Google sign-in." }
    }

    func handleCallback(_ callback: URL) {
        guard let components = URLComponents(url: callback, resolvingAgainstBaseURL: false),
              let code = components.queryItems?.first(where: { $0.name == "code" })?.value,
              let base = supabaseUrl else { status = "Sign-in did not return an authorization code. Check that this account is invited."; return }
        Task {
            do {
                var tokenComponents = URLComponents(url: base.appending(path: "auth/v1/token"), resolvingAgainstBaseURL: false)
                tokenComponents?.queryItems = [URLQueryItem(name: "grant_type", value: "pkce")]
                guard let tokenUrl = tokenComponents?.url else { throw NativeAuthError.exchange }
                var request = URLRequest(url: tokenUrl)
                request.httpMethod = "POST"
                request.setValue(anonKey, forHTTPHeaderField: "apikey")
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.httpBody = try JSONSerialization.data(withJSONObject: ["auth_code": code, "code_verifier": verifier])
                let (data, response) = try await URLSession.shared.data(for: request)
                guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw NativeAuthError.exchange }
                let result = try JSONDecoder().decode(TokenResponse.self, from: data)
                try AuthTokenStore.save(AuthTokens(accessToken: result.accessToken, refreshToken: result.refreshToken, expiresAt: Date().addingTimeInterval(TimeInterval(result.expiresIn))))
                signedIn = true
                status = "Signed in. Share links into your library."
            } catch {
                status = "Could not complete sign-in. Check the Google provider and invite settings."
            }
        }
    }

    func signOut() {
        AuthTokenStore.remove()
        signedIn = false
        status = "Sign in to enable link sharing"
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? UIWindow()
    }
}

private struct TokenResponse: Decodable {
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int
    enum CodingKeys: String, CodingKey { case accessToken = "access_token", refreshToken = "refresh_token", expiresIn = "expires_in" }
}

private enum NativeAuthError: Error { case exchange }

private extension Data {
    func base64URLEncodedString() -> String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}

struct ContentView: View {
    @ObservedObject var auth: NativeAuth
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Image(systemName: "bookmark.circle.fill").font(.system(size: 44)).foregroundStyle(.green)
            Text("Save & Recall").font(.largeTitle.bold())
            Text(auth.status).foregroundStyle(.secondary)
            if auth.signedIn { Button("Sign out", action: auth.signOut).buttonStyle(.bordered) }
            else { Button("Continue with Google", action: auth.signIn).buttonStyle(.borderedProminent) }
            Text("After sign-in, choose Save & Recall in the iPhone Share menu.").font(.footnote).foregroundStyle(.secondary)
        }
        .padding(28)
    }
}


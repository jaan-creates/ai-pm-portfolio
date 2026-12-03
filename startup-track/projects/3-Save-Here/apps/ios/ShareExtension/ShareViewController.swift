import UIKit
import UniformTypeIdentifiers

final class ShareViewController: UIViewController {
    private let message = UILabel()
    private let retryButton = UIButton(type: .system)
    private var sharedUrl: String?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        message.numberOfLines = 0
        message.textAlignment = .center
        message.text = "Saving shared link…"
        retryButton.setTitle("Try again", for: .normal)
        retryButton.isHidden = true
        retryButton.addTarget(self, action: #selector(retry), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [message, retryButton])
        stack.axis = .vertical
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24),
            stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
        readSharedUrl()
    }

    private func readSharedUrl() {
        let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
        let providers = items.flatMap { $0.attachments ?? [] }
        guard let provider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.url.identifier) }) else {
            message.text = "Share a web link to save it."
            retryButton.isHidden = true
            return
        }
        provider.loadObject(ofClass: URL.self) { [weak self] object, error in
            DispatchQueue.main.async {
                guard let url = object as? URL, ["https", "http"].contains(url.scheme?.lowercased() ?? "") else {
                    self?.message.text = error == nil ? "This share does not contain a web link." : "Could not read the shared link."
                    return
                }
                self?.sharedUrl = url.absoluteString
                Task { await self?.save(url.absoluteString) }
            }
        }
    }

    private func save(_ url: String) async {
        do {
            guard let tokens = try await ShareAuth.currentTokens() else {
                await MainActor.run { self.message.text = "Sign in to Save & Recall, then share this link again."; self.retryButton.isHidden = true }
                return
            }
            let base = Bundle.main.object(forInfoDictionaryKey: "AppAPIURL") as? String ?? ""
            guard let endpoint = URL(string: base)?.appending(path: "api/share"), endpoint.scheme == "https" else { throw ShareError.configuration }
            var request = URLRequest(url: endpoint)
            request.httpMethod = "POST"
            request.setValue("Bearer \(tokens.accessToken)", forHTTPHeaderField: "Authorization")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: ["url": url])
            let (_, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse else { throw ShareError.save }
            if http.statusCode == 401 { throw ShareError.authentication }
            guard (200..<300).contains(http.statusCode) else { throw ShareError.save }
            await MainActor.run {
                self.message.text = "Saved to your library."
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { self.extensionContext?.completeRequest(returningItems: nil) }
            }
        } catch ShareError.authentication, ShareError.refresh {
            await MainActor.run { self.message.text = "Your sign-in expired. Open Save Here and sign in again, then share this link."; self.retryButton.isHidden = true }
        } catch ShareError.configuration {
            await MainActor.run { self.message.text = "Save Here is not ready on this device. Open the app and check its setup."; self.retryButton.isHidden = true }
        } catch {
            await MainActor.run { self.message.text = "Could not save. Check your connection and try again."; self.retryButton.isHidden = false }
        }
    }

    @objc private func retry() {
        guard let sharedUrl else { readSharedUrl(); return }
        retryButton.isHidden = true
        message.text = "Saving shared link…"
        Task { await save(sharedUrl) }
    }
}

private enum ShareError: Error { case configuration, save, refresh, authentication }

private enum ShareAuth {
    static func currentTokens() async throws -> AuthTokens? {
        guard let tokens = AuthTokenStore.load() else { return nil }
        if tokens.expiresAt > Date().addingTimeInterval(90) { return tokens }
        let base = Bundle.main.object(forInfoDictionaryKey: "SupabaseURL") as? String ?? ""
        let key = Bundle.main.object(forInfoDictionaryKey: "SupabaseAnonKey") as? String ?? ""
        guard var components = URLComponents(string: base + "/auth/v1/token") else { throw ShareError.refresh }
        components.queryItems = [URLQueryItem(name: "grant_type", value: "refresh_token")]
        guard let url = components.url else { throw ShareError.refresh }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue(key, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["refresh_token": tokens.refreshToken])
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw ShareError.refresh }
        let result = try JSONDecoder().decode(TokenResponse.self, from: data)
        let refreshed = AuthTokens(accessToken: result.accessToken, refreshToken: result.refreshToken, expiresAt: Date().addingTimeInterval(TimeInterval(result.expiresIn)))
        try AuthTokenStore.save(refreshed)
        return refreshed
    }
}

private struct TokenResponse: Decodable {
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int
    enum CodingKeys: String, CodingKey { case accessToken = "access_token", refreshToken = "refresh_token", expiresIn = "expires_in" }
}

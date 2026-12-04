import UIKit
import UniformTypeIdentifiers

final class ShareViewController: UIViewController {
    private let message = UILabel()
    private let sharedLink = UILabel()
    private let tagField = UITextField()
    private let saveButton = UIButton(type: .system)
    private let retryButton = UIButton(type: .system)
    private var sharedUrl: String?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        message.numberOfLines = 0
        message.textAlignment = .center
        message.text = "Review this link before saving."
        sharedLink.numberOfLines = 0
        sharedLink.textAlignment = .center
        sharedLink.textColor = .secondaryLabel
        tagField.placeholder = "Tag (optional)"
        tagField.borderStyle = .roundedRect
        tagField.returnKeyType = .done
        tagField.addTarget(self, action: #selector(limitTagLength), for: .editingChanged)
        saveButton.setTitle("Save link", for: .normal)
        saveButton.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        saveButton.addTarget(self, action: #selector(saveSharedLink), for: .touchUpInside)
        saveButton.isEnabled = false
        retryButton.setTitle("Try again", for: .normal)
        retryButton.isHidden = true
        retryButton.addTarget(self, action: #selector(retry), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [message, sharedLink, tagField, saveButton, retryButton])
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
                self?.sharedLink.text = url.absoluteString
                self?.saveButton.isEnabled = true
            }
        }
    }

    @objc private func limitTagLength() {
        guard let value = tagField.text, value.count > 40 else { return }
        tagField.text = String(value.prefix(40))
    }

    @objc private func saveSharedLink() {
        guard let sharedUrl else { return }
        saveButton.isEnabled = false
        tagField.isEnabled = false
        message.text = "Saving shared link…"
        Task { await save(sharedUrl) }
    }

    private func save(_ url: String) async {
        do {
            guard let tokens = try await ShareAuth.currentTokens() else {
                await MainActor.run { self.message.text = "Sign in to Save & Recall, then share this link again."; self.retryButton.isHidden = true }
                return
            }
            let base = Bundle.main.object(forInfoDictionaryKey: "AppAPIURL") as? String ?? ""
            guard let endpoint = URL(string: base)?.appending(path: "api/items") else { throw ShareError.configuration }
            var request = URLRequest(url: endpoint)
            request.httpMethod = "POST"
            request.setValue("Bearer \(tokens.accessToken)", forHTTPHeaderField: "Authorization")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            let tag = tagField.text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            var body: [String: String] = ["url": url]
            if !tag.isEmpty { body["tag"] = String(tag.prefix(40)) }
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { throw ShareError.save }
            let payload = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
            let result = payload?["result"] as? String
            await MainActor.run {
                self.message.text = result == "merged" ? "This link was already saved. Your tag was added to that item." : "Saved to your private library."
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { self.extensionContext?.completeRequest(returningItems: nil) }
            }
        } catch {
            await MainActor.run {
                self.message.text = "Could not save. Check your connection and try again."
                self.retryButton.isHidden = false
                self.tagField.isEnabled = true
            }
        }
    }

    @objc private func retry() {
        guard let sharedUrl else { readSharedUrl(); return }
        retryButton.isHidden = true
        saveButton.isEnabled = false
        tagField.isEnabled = true
        message.text = "Saving shared link…"
        Task { await save(sharedUrl) }
    }
}

private enum ShareError: Error { case configuration, save, refresh }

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


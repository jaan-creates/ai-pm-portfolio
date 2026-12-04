import Foundation
import Security
import CoreFoundation

struct AuthTokens: Codable {
    let accessToken: String
    let refreshToken: String
    let expiresAt: Date
}

enum AuthTokenStore {
    private static var accessGroup: String {
        Bundle.main.object(forInfoDictionaryKey: "KeychainAccessGroup") as? String ?? ""
    }

    static func load() -> AuthTokens? {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "SaveRecallAuth",
            kSecAttrAccount as String: "supabase-session",
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        if !accessGroup.isEmpty { query[kSecAttrAccessGroup as String] = accessGroup }
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(AuthTokens.self, from: data)
    }

    static func save(_ tokens: AuthTokens) throws {
        let data = try JSONEncoder().encode(tokens)
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "SaveRecallAuth",
            kSecAttrAccount as String: "supabase-session",
        ]
        if !accessGroup.isEmpty { query[kSecAttrAccessGroup as String] = accessGroup }
        let attributes = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly] as [String: Any]
        let updateStatus = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if updateStatus == errSecItemNotFound {
            query.merge(attributes) { _, new in new }
            guard SecItemAdd(query as CFDictionary, nil) == errSecSuccess else { throw TokenStoreError.keychain }
        } else if updateStatus != errSecSuccess {
            throw TokenStoreError.keychain
        }
    }

    static func remove() {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "SaveRecallAuth",
            kSecAttrAccount as String: "supabase-session",
        ]
        if !accessGroup.isEmpty { query[kSecAttrAccessGroup as String] = accessGroup }
        SecItemDelete(query as CFDictionary)
    }
}

enum TokenStoreError: Error { case keychain }


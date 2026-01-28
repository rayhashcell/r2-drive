// Secure Storage Module
//
// Cross-platform abstraction for secure credential storage.
// Uses platform-native secure storage mechanisms:
// - macOS: Keychain (via Security Framework)
// - Windows: Credential Manager
// - Linux: Secret Service (GNOME Keyring, KWallet)
// - Android: EncryptedSharedPreferences (future)
// - iOS: Keychain (future)

#[cfg(not(target_os = "android"))]
mod desktop;

#[cfg(target_os = "android")]
mod android;

use serde::{de::DeserializeOwned, Serialize};

/// Trait for platform-specific secure storage implementations
pub trait SecureStorage: Send + Sync {
    /// Save a value securely
    fn save(&self, key: &str, value: &str) -> Result<(), String>;
    
    /// Get a value from secure storage
    fn get(&self, key: &str) -> Result<Option<String>, String>;
    
    /// Delete a value from secure storage
    fn delete(&self, key: &str) -> Result<(), String>;
    
    /// Check if a key exists
    fn exists(&self, key: &str) -> Result<bool, String> {
        self.get(key).map(|v| v.is_some())
    }
}

/// Get the platform-specific storage implementation
pub fn get_storage() -> Box<dyn SecureStorage> {
    #[cfg(not(target_os = "android"))]
    {
        Box::new(desktop::DesktopStorage::new())
    }
    #[cfg(target_os = "android")]
    {
        Box::new(android::AndroidStorage::new())
    }
}

/// High-level API for secure storage with JSON serialization
pub struct SecureStorageManager;

impl SecureStorageManager {
    /// Save a JSON-serializable value
    pub fn save_json<T: Serialize>(key: &str, value: &T) -> Result<(), String> {
        let json = serde_json::to_string(value)
            .map_err(|e| format!("Failed to serialize: {}", e))?;
        get_storage().save(key, &json)
    }

    /// Get a JSON-deserializable value
    pub fn get_json<T: DeserializeOwned>(key: &str) -> Result<Option<T>, String> {
        match get_storage().get(key)? {
            Some(json) => serde_json::from_str(&json)
                .map(Some)
                .map_err(|e| format!("Failed to deserialize: {}", e)),
            None => Ok(None),
        }
    }

    /// Save a plain string value
    pub fn save_string(key: &str, value: &str) -> Result<(), String> {
        get_storage().save(key, value)
    }

    /// Get a plain string value
    pub fn get_string(key: &str) -> Result<Option<String>, String> {
        get_storage().get(key)
    }

    /// Delete a value
    pub fn delete(key: &str) -> Result<(), String> {
        get_storage().delete(key)
    }

    /// Check if a key exists
    pub fn exists(key: &str) -> Result<bool, String> {
        get_storage().exists(key)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_storage_roundtrip() {
        let storage = get_storage();
        let test_key = "test_secure_storage_key";
        let test_value = "test_value_12345";

        // Clean up first
        let _ = storage.delete(test_key);

        // Test save and get
        storage.save(test_key, test_value).unwrap();
        let retrieved = storage.get(test_key).unwrap();
        assert_eq!(retrieved, Some(test_value.to_string()));

        // Test exists
        assert!(storage.exists(test_key).unwrap());

        // Test delete
        storage.delete(test_key).unwrap();
        let after_delete = storage.get(test_key).unwrap();
        assert_eq!(after_delete, None);
    }
}

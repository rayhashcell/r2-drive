// Desktop Secure Storage Implementation
//
// Uses the `keyring` crate to access platform-native secure storage:
// - macOS: Keychain Services (Security Framework)
// - Windows: Credential Manager
// - Linux: Secret Service API (GNOME Keyring, KWallet)

use super::SecureStorage;
use keyring::Entry;

/// Service name used for all keychain entries
const SERVICE_NAME: &str = "com.r2drive.app";

/// Desktop implementation using the keyring crate
pub struct DesktopStorage;

impl DesktopStorage {
    pub fn new() -> Self {
        Self
    }

    /// Create a keyring entry for the given key
    fn get_entry(&self, key: &str) -> Result<Entry, String> {
        Entry::new(SERVICE_NAME, key)
            .map_err(|e| format!("Failed to create keyring entry: {}", e))
    }
}

impl SecureStorage for DesktopStorage {
    fn save(&self, key: &str, value: &str) -> Result<(), String> {
        log::debug!("SecureStorage: saving key '{}'", key);
        
        let entry = self.get_entry(key)?;
        
        entry.set_password(value)
            .map_err(|e| format!("Failed to save to secure storage: {}", e))?;
        
        log::debug!("SecureStorage: saved key '{}' successfully", key);
        Ok(())
    }

    fn get(&self, key: &str) -> Result<Option<String>, String> {
        log::debug!("SecureStorage: getting key '{}'", key);
        
        let entry = self.get_entry(key)?;
        
        match entry.get_password() {
            Ok(value) => {
                log::debug!("SecureStorage: found key '{}'", key);
                Ok(Some(value))
            }
            Err(keyring::Error::NoEntry) => {
                log::debug!("SecureStorage: key '{}' not found", key);
                Ok(None)
            }
            Err(e) => {
                log::error!("SecureStorage: failed to get key '{}': {}", key, e);
                Err(format!("Failed to get from secure storage: {}", e))
            }
        }
    }

    fn delete(&self, key: &str) -> Result<(), String> {
        log::debug!("SecureStorage: deleting key '{}'", key);
        
        let entry = self.get_entry(key)?;
        
        match entry.delete_credential() {
            Ok(_) => {
                log::debug!("SecureStorage: deleted key '{}'", key);
                Ok(())
            }
            Err(keyring::Error::NoEntry) => {
                // Key doesn't exist, that's fine
                log::debug!("SecureStorage: key '{}' not found (nothing to delete)", key);
                Ok(())
            }
            Err(e) => {
                log::error!("SecureStorage: failed to delete key '{}': {}", key, e);
                Err(format!("Failed to delete from secure storage: {}", e))
            }
        }
    }
}

impl Default for DesktopStorage {
    fn default() -> Self {
        Self::new()
    }
}

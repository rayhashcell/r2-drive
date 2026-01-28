// Keychain Manager
//
// High-level API for managing R2 credentials and encryption passwords.
// Uses the secure_storage module for cross-platform secure storage.

use crate::secure_storage::SecureStorageManager;
use serde::{Deserialize, Serialize};

// Storage keys
const R2_CREDENTIALS_KEY: &str = "r2_credentials";
const ENCRYPTION_PASSWORD_KEY: &str = "encryption_password";

/// R2 credentials stored in secure storage
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct R2Credentials {
    pub account_id: String,
    pub access_key_id: String,
    pub secret_access_key: String,
    pub bucket_name: String,
}

/// Keychain manager for R2 credentials and encryption passwords
pub struct KeychainManager;

impl KeychainManager {
    // ============ R2 Credentials ============

    /// Save R2 credentials to secure storage
    pub fn save_r2_credentials(creds: &R2Credentials) -> Result<(), String> {
        log::info!("Saving R2 credentials...");
        log::info!("  Account ID: {}", creds.account_id);
        log::info!("  Bucket: {}", creds.bucket_name);

        SecureStorageManager::save_json(R2_CREDENTIALS_KEY, creds)?;

        // Verify the save was successful
        let verify = Self::get_r2_credentials()?;
        if verify.is_none() {
            log::error!("Verification failed: R2 credentials not found after save!");
            return Err("Failed to verify saved credentials".to_string());
        }

        log::info!("R2 credentials saved and verified successfully");
        Ok(())
    }

    /// Get R2 credentials from secure storage
    pub fn get_r2_credentials() -> Result<Option<R2Credentials>, String> {
        log::info!("Getting R2 credentials...");

        match SecureStorageManager::get_json::<R2Credentials>(R2_CREDENTIALS_KEY)? {
            Some(creds) => {
                log::info!(
                    "R2 credentials found: account_id={}, bucket={}",
                    creds.account_id,
                    creds.bucket_name
                );
                Ok(Some(creds))
            }
            None => {
                log::info!("No R2 credentials found");
                Ok(None)
            }
        }
    }

    /// Delete R2 credentials from secure storage
    pub fn delete_r2_credentials() -> Result<(), String> {
        log::info!("Deleting R2 credentials...");
        SecureStorageManager::delete(R2_CREDENTIALS_KEY)?;
        log::info!("R2 credentials deleted");
        Ok(())
    }

    // ============ Global Encryption Password ============

    /// Save the global encryption password to secure storage
    pub fn save_encryption_password(password: &str) -> Result<(), String> {
        log::info!("Saving encryption password...");
        SecureStorageManager::save_string(ENCRYPTION_PASSWORD_KEY, password)?;
        log::info!("Encryption password saved");
        Ok(())
    }

    /// Get the global encryption password from secure storage
    pub fn get_encryption_password() -> Result<Option<String>, String> {
        log::debug!("Getting encryption password...");
        SecureStorageManager::get_string(ENCRYPTION_PASSWORD_KEY)
    }

    /// Delete the global encryption password from secure storage
    pub fn delete_encryption_password() -> Result<(), String> {
        log::info!("Deleting encryption password...");
        SecureStorageManager::delete(ENCRYPTION_PASSWORD_KEY)?;
        log::info!("Encryption password deleted");
        Ok(())
    }

    /// Check if a global encryption password has been set
    pub fn has_encryption_password() -> Result<bool, String> {
        SecureStorageManager::exists(ENCRYPTION_PASSWORD_KEY)
    }

    // ============ Utility Functions ============

    /// Delete all secrets (for testing or reset)
    pub fn delete_all_secrets() -> Result<(), String> {
        log::info!("Deleting all secrets...");
        
        // Delete R2 credentials
        let _ = SecureStorageManager::delete(R2_CREDENTIALS_KEY);
        
        // Delete encryption password
        let _ = SecureStorageManager::delete(ENCRYPTION_PASSWORD_KEY);
        
        log::info!("All secrets deleted");
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_r2_credentials_roundtrip() {
        let test_creds = R2Credentials {
            account_id: "test_account".to_string(),
            access_key_id: "test_access_key".to_string(),
            secret_access_key: "test_secret_key".to_string(),
            bucket_name: "test_bucket".to_string(),
        };

        // Clean up first
        let _ = KeychainManager::delete_r2_credentials();

        // Save and retrieve
        KeychainManager::save_r2_credentials(&test_creds).unwrap();
        let retrieved = KeychainManager::get_r2_credentials().unwrap();

        assert!(retrieved.is_some());
        let retrieved = retrieved.unwrap();
        assert_eq!(retrieved.account_id, test_creds.account_id);
        assert_eq!(retrieved.bucket_name, test_creds.bucket_name);

        // Clean up
        KeychainManager::delete_r2_credentials().unwrap();
    }

    #[test]
    fn test_encryption_password_roundtrip() {
        let test_password = "test_password_123";

        // Clean up first
        let _ = KeychainManager::delete_encryption_password();

        // Save and retrieve
        KeychainManager::save_encryption_password(test_password).unwrap();
        let retrieved = KeychainManager::get_encryption_password().unwrap();

        assert_eq!(retrieved, Some(test_password.to_string()));
        assert!(KeychainManager::has_encryption_password().unwrap());

        // Delete and verify
        KeychainManager::delete_encryption_password().unwrap();
        assert!(!KeychainManager::has_encryption_password().unwrap());
    }
}

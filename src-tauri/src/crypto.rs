//! Crypto module for note encryption/decryption
//!
//! Implements AES-256-GCM encryption with Argon2id key derivation.
//!
//! Encryption Format:
//! ┌──────────┬──────────┬──────────┬─────────────────┐
//! │  Salt    │  Nonce   │   Tag    │   Ciphertext    │
//! │ (16 bytes)│(12 bytes)│(16 bytes)│   (variable)    │
//! └──────────┴──────────┴──────────┴─────────────────┘
//!
//! Requirements: 10.1, 10.2

use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use argon2::{Argon2, Algorithm, Version, Params};
use rand::RngCore;
use thiserror::Error;

/// Size constants for encryption format
const SALT_SIZE: usize = 16;
const NONCE_SIZE: usize = 12;
const TAG_SIZE: usize = 16;
const KEY_SIZE: usize = 32;

/// Minimum size of encrypted data (salt + nonce + tag)
const MIN_ENCRYPTED_SIZE: usize = SALT_SIZE + NONCE_SIZE + TAG_SIZE;

/// Errors that can occur during cryptographic operations
#[derive(Debug, Error)]
pub enum CryptoError {
    #[error("Encryption failed: {0}")]
    EncryptionFailed(String),

    #[error("Decryption failed: invalid password or corrupted data")]
    DecryptionFailed,

    #[error("Invalid key derivation")]
    KeyDerivationFailed,

    #[error("Invalid encrypted data format")]
    InvalidFormat,
}

/// Crypto manager for note encryption/decryption operations
pub struct CryptoManager;

impl CryptoManager {
    /// Encrypt content with password using AES-256-GCM
    ///
    /// # Arguments
    /// * `content` - The plaintext content to encrypt
    /// * `password` - The user-provided password for encryption
    ///
    /// # Returns
    /// * `Ok(Vec<u8>)` - The encrypted data in format: salt || nonce || tag || ciphertext
    /// * `Err(CryptoError)` - If encryption fails
    ///
    /// # Requirements
    /// * 10.1: Encrypt content using AES-256-GCM with user-provided password
    pub fn encrypt(content: &[u8], password: &str) -> Result<Vec<u8>, CryptoError> {
        // Generate random salt for key derivation
        let mut salt = [0u8; SALT_SIZE];
        rand::thread_rng().fill_bytes(&mut salt);

        // Derive key from password using Argon2id
        let key = Self::derive_key(password, &salt)?;

        // Generate random nonce for AES-GCM
        let mut nonce_bytes = [0u8; NONCE_SIZE];
        rand::thread_rng().fill_bytes(&mut nonce_bytes);
        let nonce = Nonce::from_slice(&nonce_bytes);

        // Create cipher and encrypt
        let cipher = Aes256Gcm::new_from_slice(&key)
            .map_err(|e| CryptoError::EncryptionFailed(e.to_string()))?;

        let ciphertext_with_tag = cipher
            .encrypt(nonce, content)
            .map_err(|e| CryptoError::EncryptionFailed(e.to_string()))?;

        // AES-GCM appends the tag to the ciphertext
        // We need to separate them for our format
        if ciphertext_with_tag.len() < TAG_SIZE {
            return Err(CryptoError::EncryptionFailed(
                "Ciphertext too short".to_string(),
            ));
        }

        let ciphertext_len = ciphertext_with_tag.len() - TAG_SIZE;
        let ciphertext = &ciphertext_with_tag[..ciphertext_len];
        let tag = &ciphertext_with_tag[ciphertext_len..];

        // Build output: salt || nonce || tag || ciphertext
        let mut output = Vec::with_capacity(SALT_SIZE + NONCE_SIZE + TAG_SIZE + ciphertext.len());
        output.extend_from_slice(&salt);
        output.extend_from_slice(&nonce_bytes);
        output.extend_from_slice(tag);
        output.extend_from_slice(ciphertext);

        Ok(output)
    }

    /// Decrypt content with password
    ///
    /// # Arguments
    /// * `encrypted` - The encrypted data in format: salt || nonce || tag || ciphertext
    /// * `password` - The user-provided password for decryption
    ///
    /// # Returns
    /// * `Ok(Vec<u8>)` - The decrypted plaintext content
    /// * `Err(CryptoError)` - If decryption fails (wrong password or corrupted data)
    ///
    /// # Requirements
    /// * 10.4: Decrypt and display note content when correct password is provided
    /// * 10.5: Display error and not corrupt data if incorrect password is provided
    pub fn decrypt(encrypted: &[u8], password: &str) -> Result<Vec<u8>, CryptoError> {
        // Validate minimum size
        if encrypted.len() < MIN_ENCRYPTED_SIZE {
            return Err(CryptoError::InvalidFormat);
        }

        // Parse encrypted data: salt || nonce || tag || ciphertext
        let salt = &encrypted[..SALT_SIZE];
        let nonce_bytes = &encrypted[SALT_SIZE..SALT_SIZE + NONCE_SIZE];
        let tag = &encrypted[SALT_SIZE + NONCE_SIZE..SALT_SIZE + NONCE_SIZE + TAG_SIZE];
        let ciphertext = &encrypted[SALT_SIZE + NONCE_SIZE + TAG_SIZE..];

        // Derive key from password using the stored salt
        let key = Self::derive_key(password, salt)?;

        // Create nonce
        let nonce = Nonce::from_slice(nonce_bytes);

        // Create cipher
        let cipher = Aes256Gcm::new_from_slice(&key)
            .map_err(|_| CryptoError::DecryptionFailed)?;

        // Reconstruct ciphertext with tag appended (as expected by aes-gcm)
        let mut ciphertext_with_tag = Vec::with_capacity(ciphertext.len() + TAG_SIZE);
        ciphertext_with_tag.extend_from_slice(ciphertext);
        ciphertext_with_tag.extend_from_slice(tag);

        // Decrypt
        cipher
            .decrypt(nonce, ciphertext_with_tag.as_slice())
            .map_err(|_| CryptoError::DecryptionFailed)
    }

    /// Derive a 256-bit key from password using Argon2id
    ///
    /// # Arguments
    /// * `password` - The user-provided password
    /// * `salt` - Random salt for key derivation
    ///
    /// # Returns
    /// * `Ok([u8; 32])` - The derived 256-bit key
    /// * `Err(CryptoError)` - If key derivation fails
    fn derive_key(password: &str, salt: &[u8]) -> Result<[u8; KEY_SIZE], CryptoError> {
        // Argon2id parameters (OWASP recommended for password hashing)
        // - Memory: 19 MiB (19456 KiB)
        // - Iterations: 2
        // - Parallelism: 1
        let params = Params::new(19456, 2, 1, Some(KEY_SIZE))
            .map_err(|_| CryptoError::KeyDerivationFailed)?;

        let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);

        let mut key = [0u8; KEY_SIZE];
        argon2
            .hash_password_into(password.as_bytes(), salt, &mut key)
            .map_err(|_| CryptoError::KeyDerivationFailed)?;

        Ok(key)
    }
}

/// Helper function to check if a file path represents an encrypted note
pub fn is_encrypted_note(path: &str) -> bool {
    path.ends_with(".md.enc")
}

/// Convert a regular note path to encrypted note path
/// 
/// # Requirements
/// * 10.2: Rename file from `.md` to `.md.enc` when encrypted
pub fn to_encrypted_path(path: &str) -> String {
    if path.ends_with(".md") && !path.ends_with(".md.enc") {
        format!("{}.enc", path)
    } else {
        path.to_string()
    }
}

/// Convert an encrypted note path back to regular note path
pub fn to_decrypted_path(path: &str) -> String {
    if path.ends_with(".md.enc") {
        path.trim_end_matches(".enc").to_string()
    } else {
        path.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_encrypt_decrypt_roundtrip() {
        let content = b"Hello, World! This is a secret note.";
        let password = "my_secure_password";

        let encrypted = CryptoManager::encrypt(content, password).unwrap();
        let decrypted = CryptoManager::decrypt(&encrypted, password).unwrap();

        assert_eq!(content.to_vec(), decrypted);
    }

    #[test]
    fn test_encrypt_produces_different_output_each_time() {
        let content = b"Same content";
        let password = "same_password";

        let encrypted1 = CryptoManager::encrypt(content, password).unwrap();
        let encrypted2 = CryptoManager::encrypt(content, password).unwrap();

        // Due to random salt and nonce, encrypted outputs should differ
        assert_ne!(encrypted1, encrypted2);
    }

    #[test]
    fn test_wrong_password_fails() {
        let content = b"Secret content";
        let password = "correct_password";
        let wrong_password = "wrong_password";

        let encrypted = CryptoManager::encrypt(content, password).unwrap();
        let result = CryptoManager::decrypt(&encrypted, wrong_password);

        assert!(result.is_err());
        match result {
            Err(CryptoError::DecryptionFailed) => {}
            _ => panic!("Expected DecryptionFailed error"),
        }
    }

    #[test]
    fn test_corrupted_data_fails() {
        let content = b"Secret content";
        let password = "password";

        let mut encrypted = CryptoManager::encrypt(content, password).unwrap();
        
        // Corrupt the ciphertext
        if let Some(last) = encrypted.last_mut() {
            *last ^= 0xFF;
        }

        let result = CryptoManager::decrypt(&encrypted, password);
        assert!(result.is_err());
    }

    #[test]
    fn test_empty_content() {
        let content = b"";
        let password = "password";

        let encrypted = CryptoManager::encrypt(content, password).unwrap();
        let decrypted = CryptoManager::decrypt(&encrypted, password).unwrap();

        assert_eq!(content.to_vec(), decrypted);
    }

    #[test]
    fn test_unicode_content() {
        let content = "Hello 世界! 🎉 Привет мир!".as_bytes();
        let password = "пароль_密码_🔐";

        let encrypted = CryptoManager::encrypt(content, password).unwrap();
        let decrypted = CryptoManager::decrypt(&encrypted, password).unwrap();

        assert_eq!(content.to_vec(), decrypted);
    }

    #[test]
    fn test_invalid_format_too_short() {
        let short_data = vec![0u8; MIN_ENCRYPTED_SIZE - 1];
        let result = CryptoManager::decrypt(&short_data, "password");

        assert!(matches!(result, Err(CryptoError::InvalidFormat)));
    }

    #[test]
    fn test_encrypted_format_size() {
        let content = b"Test content";
        let password = "password";

        let encrypted = CryptoManager::encrypt(content, password).unwrap();

        // Encrypted size should be: salt(16) + nonce(12) + tag(16) + content_len
        assert_eq!(
            encrypted.len(),
            SALT_SIZE + NONCE_SIZE + TAG_SIZE + content.len()
        );
    }

    #[test]
    fn test_is_encrypted_note() {
        assert!(is_encrypted_note("notes/secret.md.enc"));
        assert!(is_encrypted_note("secret.md.enc"));
        assert!(!is_encrypted_note("notes/regular.md"));
        assert!(!is_encrypted_note("notes/file.enc"));
        assert!(!is_encrypted_note("notes/file.txt"));
    }

    #[test]
    fn test_to_encrypted_path() {
        assert_eq!(to_encrypted_path("notes/file.md"), "notes/file.md.enc");
        assert_eq!(to_encrypted_path("file.md"), "file.md.enc");
        // Already encrypted path should not change
        assert_eq!(to_encrypted_path("file.md.enc"), "file.md.enc");
        // Non-md files should not change
        assert_eq!(to_encrypted_path("file.txt"), "file.txt");
    }

    #[test]
    fn test_to_decrypted_path() {
        assert_eq!(to_decrypted_path("notes/file.md.enc"), "notes/file.md");
        assert_eq!(to_decrypted_path("file.md.enc"), "file.md");
        // Already decrypted path should not change
        assert_eq!(to_decrypted_path("file.md"), "file.md");
        // Non-enc files should not change
        assert_eq!(to_decrypted_path("file.enc"), "file.enc");
    }
}

/// Property-based tests for encryption module
/// 
/// These tests verify universal properties that should hold across all valid inputs.
/// 
/// **Validates: Requirements 10.1, 10.4, 10.5**
#[cfg(test)]
mod prop_tests {
    use super::*;
    use proptest::prelude::*;

    // Strategy for generating arbitrary byte content (including valid UTF-8)
    // Constrained to reasonable sizes for faster test execution
    fn arb_content() -> impl Strategy<Value = Vec<u8>> {
        prop::collection::vec(any::<u8>(), 0..512)
    }

    // Strategy for generating valid UTF-8 content specifically
    fn arb_utf8_content() -> impl Strategy<Value = String> {
        // Generate valid UTF-8 strings of reasonable length
        prop::string::string_regex("[\\x20-\\x7E\\u{0100}-\\u{FFFF}]{0,256}").unwrap()
    }

    // Strategy for generating non-empty passwords
    // Passwords must be non-empty for encryption to work properly
    fn arb_password() -> impl Strategy<Value = String> {
        // Generate passwords with at least 1 character, up to 32 characters
        // Using printable ASCII characters for reliable generation
        prop::string::string_regex("[a-zA-Z0-9!@#$%^&*()_+=\\-]{1,32}").unwrap()
    }

    // Strategy for generating two different passwords
    fn arb_different_passwords() -> impl Strategy<Value = (String, String)> {
        (arb_password(), arb_password()).prop_filter(
            "passwords must be different",
            |(p1, p2)| p1 != p2
        )
    }

    proptest! {
        // Configure for 20 iterations as specified in task requirements
        #![proptest_config(ProptestConfig::with_cases(20))]

        /// Feature: r2-drive-backend, Property 7: Encryption Round-Trip
        ///
        /// For any valid UTF-8 content and non-empty password, encrypting then
        /// decrypting with the same password should return content identical to
        /// the original.
        ///
        /// **Validates: Requirements 10.1, 10.4**
        #[test]
        fn prop_encryption_roundtrip(
            content in arb_utf8_content(),
            password in arb_password()
        ) {
            let content_bytes = content.as_bytes();
            
            // Encrypt the content
            let encrypted = CryptoManager::encrypt(content_bytes, &password)
                .expect("Encryption should succeed for valid inputs");

            // Decrypt with the same password
            let decrypted = CryptoManager::decrypt(&encrypted, &password)
                .expect("Decryption should succeed with correct password");

            // The decrypted content should be identical to the original
            prop_assert_eq!(
                content_bytes.to_vec(),
                decrypted.clone(),
                "Decrypted content must match original content"
            );
            
            // Verify the decrypted bytes are valid UTF-8 (since input was UTF-8)
            let decrypted_str = String::from_utf8(decrypted)
                .expect("Decrypted content should be valid UTF-8");
            prop_assert_eq!(
                content,
                decrypted_str,
                "Decrypted string must match original string"
            );
        }

        /// Feature: r2-drive-backend, Property 7: Encryption Round-Trip (Binary)
        ///
        /// For any arbitrary binary content and non-empty password, encrypting then
        /// decrypting with the same password should return content identical to
        /// the original.
        ///
        /// **Validates: Requirements 10.1, 10.4**
        #[test]
        fn prop_encryption_roundtrip_binary(
            content in arb_content(),
            password in arb_password()
        ) {
            // Encrypt the content
            let encrypted = CryptoManager::encrypt(&content, &password)
                .expect("Encryption should succeed for valid inputs");

            // Decrypt with the same password
            let decrypted = CryptoManager::decrypt(&encrypted, &password)
                .expect("Decryption should succeed with correct password");

            // The decrypted content should be identical to the original
            prop_assert_eq!(
                content,
                decrypted,
                "Decrypted content must match original content"
            );
        }

        /// Feature: r2-drive-backend, Property 16: Wrong Password Fails Safely
        ///
        /// For any encrypted content and incorrect password (different from
        /// encryption password), decryption should return an error and the
        /// encrypted data should remain unchanged.
        ///
        /// **Validates: Requirements 10.5**
        #[test]
        fn prop_wrong_password_fails_safely(
            content in arb_content(),
            (correct_password, wrong_password) in arb_different_passwords()
        ) {
            // Encrypt with the correct password
            let encrypted = CryptoManager::encrypt(&content, &correct_password)
                .expect("Encryption should succeed");

            // Store a copy of the encrypted data to verify it's not modified
            let encrypted_copy = encrypted.clone();

            // Attempt to decrypt with the wrong password
            let result = CryptoManager::decrypt(&encrypted, &wrong_password);

            // Decryption should fail
            prop_assert!(
                result.is_err(),
                "Decryption with wrong password should fail"
            );

            // Verify the error is DecryptionFailed (not a panic or other error)
            match result {
                Err(CryptoError::DecryptionFailed) => {
                    // This is the expected error - decryption failed safely
                }
                Err(other) => {
                    prop_assert!(
                        false,
                        "Expected DecryptionFailed error, got: {:?}",
                        other
                    );
                }
                Ok(_) => {
                    prop_assert!(
                        false,
                        "Decryption should have failed with wrong password"
                    );
                }
            }

            // Verify the encrypted data was not modified (data integrity preserved)
            prop_assert_eq!(
                encrypted,
                encrypted_copy,
                "Encrypted data should not be modified on failed decryption"
            );
        }
    }
}

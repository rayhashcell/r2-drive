// Android Secure Storage Implementation
//
// Placeholder for Android-specific secure storage.
// In production, this should use:
// - EncryptedSharedPreferences (AndroidX Security)
// - or Android Keystore for key management
//
// For now, this uses encrypted file storage in the app's private directory.

use super::SecureStorage;
use std::path::PathBuf;

/// Android implementation using encrypted file storage
/// 
/// Note: This is a placeholder implementation. For production use,
/// you should implement this using JNI to call Android's
/// EncryptedSharedPreferences or similar secure storage APIs.
pub struct AndroidStorage {
    base_path: PathBuf,
}

impl AndroidStorage {
    pub fn new() -> Self {
        // Use app's private data directory
        let base_path = dirs::data_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("R2Drive")
            .join("secure");
        
        Self { base_path }
    }

    fn get_file_path(&self, key: &str) -> PathBuf {
        // Sanitize key for use as filename
        let safe_key = key.replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
        self.base_path.join(format!("{}.sec", safe_key))
    }

    fn ensure_dir(&self) -> Result<(), String> {
        std::fs::create_dir_all(&self.base_path)
            .map_err(|e| format!("Failed to create secure storage directory: {}", e))
    }
}

impl SecureStorage for AndroidStorage {
    fn save(&self, key: &str, value: &str) -> Result<(), String> {
        self.ensure_dir()?;
        
        let path = self.get_file_path(key);
        
        // TODO: In production, encrypt the value before saving
        // For now, just save as base64 to provide minimal obfuscation
        use std::io::Write;
        
        // Simple XOR obfuscation (NOT secure, just a placeholder)
        // In production, use proper encryption with Android Keystore
        let obfuscated = obfuscate(value.as_bytes());
        
        let mut file = std::fs::File::create(&path)
            .map_err(|e| format!("Failed to create secure file: {}", e))?;
        
        file.write_all(&obfuscated)
            .map_err(|e| format!("Failed to write secure file: {}", e))?;
        
        Ok(())
    }

    fn get(&self, key: &str) -> Result<Option<String>, String> {
        let path = self.get_file_path(key);
        
        if !path.exists() {
            return Ok(None);
        }
        
        let obfuscated = std::fs::read(&path)
            .map_err(|e| format!("Failed to read secure file: {}", e))?;
        
        let deobfuscated = deobfuscate(&obfuscated);
        
        String::from_utf8(deobfuscated)
            .map(Some)
            .map_err(|e| format!("Invalid UTF-8 in secure file: {}", e))
    }

    fn delete(&self, key: &str) -> Result<(), String> {
        let path = self.get_file_path(key);
        
        if path.exists() {
            std::fs::remove_file(&path)
                .map_err(|e| format!("Failed to delete secure file: {}", e))?;
        }
        
        Ok(())
    }
}

impl Default for AndroidStorage {
    fn default() -> Self {
        Self::new()
    }
}

/// Simple XOR obfuscation - NOT SECURE, just a placeholder
/// In production, use proper encryption with Android Keystore
fn obfuscate(data: &[u8]) -> Vec<u8> {
    const KEY: &[u8] = b"R2DriveSecureStorageKey2024"; // Placeholder
    data.iter()
        .enumerate()
        .map(|(i, &b)| b ^ KEY[i % KEY.len()])
        .collect()
}

fn deobfuscate(data: &[u8]) -> Vec<u8> {
    // XOR is symmetric
    obfuscate(data)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_obfuscation_roundtrip() {
        let original = b"Hello, World! This is a test.";
        let obfuscated = obfuscate(original);
        let deobfuscated = deobfuscate(&obfuscated);
        assert_eq!(original.to_vec(), deobfuscated);
    }
}

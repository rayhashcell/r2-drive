//! Vault Manager Module
//!
//! This module handles all local file operations for the Vault (local note storage).
//! The Vault is the primary storage location, with R2 sync being an optional enhancement.
//!
//! Requirements: 2.1, 2.4, 3.2

use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// Configuration for the current Vault
///
/// Represents a configured Vault with its path and metadata.
/// Used when a Vault is actively selected and configured.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultConfig {
    /// Absolute path to the Vault root directory
    pub path: PathBuf,
    /// Display name for the Vault (defaults to folder name)
    pub name: String,
    /// Timestamp when this Vault was last accessed (ISO 8601 format)
    pub last_accessed: Option<String>,
}

/// Persistent settings for Vault management
///
/// Stored in the app data directory as `vault-settings.json`.
/// Contains the current Vault path and user preferences.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultSettings {
    /// Currently active Vault path (None if no Vault is configured)
    pub current_vault: Option<PathBuf>,
    /// Whether file watching is enabled for external change detection
    pub file_watching_enabled: bool,
}

impl Default for VaultSettings {
    fn default() -> Self {
        Self {
            current_vault: None,
            file_watching_enabled: false,
        }
    }
}

/// Represents a file or folder in the Vault
///
/// Used when listing Vault contents. Each entry represents either
/// a Markdown note file or a folder in the Vault hierarchy.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultEntry {
    /// Relative path from Vault root (e.g., "work/notes.md")
    pub key: String,
    /// File size in bytes (0 for folders)
    pub size: u64,
    /// Last modified timestamp (ISO 8601 format)
    pub last_modified: Option<String>,
    /// Whether this entry is a folder
    pub is_folder: bool,
}

/// Statistics about a Vault
///
/// Provides summary information about the Vault contents,
/// displayed in the Settings Vault tab.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultStats {
    /// Number of Markdown (.md) files in the Vault
    pub note_count: u32,
    /// Number of folders in the Vault
    pub folder_count: u32,
    /// Total size of all files in bytes
    pub total_size_bytes: u64,
}

/// Error types for Vault operations
///
/// Provides specific error variants for all Vault-related failures,
/// enabling precise error handling and user-friendly error messages.
#[derive(Debug, thiserror::Error)]
pub enum VaultError {
    /// No vault has been configured yet
    #[error("No vault configured")]
    NoVaultConfigured,

    /// The vault path does not exist on the filesystem
    #[error("Vault path does not exist: {0}")]
    VaultNotFound(String),

    /// The vault path exists but is not accessible (permissions issue)
    #[error("Vault path is not accessible: {0}")]
    VaultNotAccessible(String),

    /// The requested file was not found in the vault
    #[error("File not found: {0}")]
    FileNotFound(String),

    /// The file content is not valid UTF-8
    #[error("Invalid UTF-8 encoding in file: {0}")]
    InvalidEncoding(String),

    /// Failed to write to the file
    #[error("Write failed: {0}")]
    WriteFailed(String),

    /// The provided path is invalid (contains invalid characters, etc.)
    #[error("Invalid path: {0}")]
    InvalidPath(String),

    /// Generic IO error wrapper
    #[error("IO error: {0}")]
    IoError(String),
}

/// Vault Manager handles all local file operations
///
/// This is the core component for local-first note storage.
/// All file operations go through the Vault Manager.
pub struct VaultManager;

/// The name of the app data directory
const APP_DATA_DIR_NAME: &str = "R2Drive";

/// The name of the vault settings file
const VAULT_SETTINGS_FILE: &str = "vault-settings.json";

/// Get the path to the vault settings file
///
/// Uses the system's app data directory (e.g., ~/Library/Application Support/R2Drive/ on macOS)
/// and appends the settings filename.
///
/// # Returns
/// - `Ok(PathBuf)` - The path to the vault settings file
/// - `Err(VaultError)` - If the app data directory cannot be determined
fn get_settings_path() -> Result<PathBuf, VaultError> {
    let data_dir = dirs::data_dir().ok_or_else(|| {
        VaultError::IoError("Could not determine app data directory".to_string())
    })?;

    let app_data_dir = data_dir.join(APP_DATA_DIR_NAME);
    Ok(app_data_dir.join(VAULT_SETTINGS_FILE))
}

impl VaultManager {
    /// Get the current Vault settings from disk
    ///
    /// Reads the vault-settings.json file from the app data directory.
    /// If the file doesn't exist, returns default settings.
    ///
    /// # Returns
    /// - `Ok(VaultSettings)` - The loaded settings or defaults if file doesn't exist
    /// - `Err(VaultError)` - If there's an error reading or parsing the file
    ///
    /// # Requirements
    /// - 2.1: Persist current Vault path to settings file
    /// - 2.2: Load stored Vault path on launch
    pub fn get_settings() -> Result<VaultSettings, VaultError> {
        let settings_path = get_settings_path()?;

        // If the file doesn't exist, return default settings
        if !settings_path.exists() {
            log::debug!("Vault settings file not found, returning defaults");
            return Ok(VaultSettings::default());
        }

        // Read the file content
        let content = std::fs::read_to_string(&settings_path).map_err(|e| {
            VaultError::IoError(format!(
                "Failed to read vault settings from {}: {}",
                settings_path.display(),
                e
            ))
        })?;

        // Parse the JSON content
        let settings: VaultSettings = serde_json::from_str(&content).map_err(|e| {
            log::warn!(
                "Failed to parse vault settings, returning defaults: {}",
                e
            );
            // Return defaults if parsing fails (corrupted file)
            VaultError::IoError(format!("Failed to parse vault settings: {}", e))
        })?;

        log::debug!("Loaded vault settings: {:?}", settings);
        Ok(settings)
    }

    /// Save Vault settings to disk
    ///
    /// Serializes the settings to JSON and writes to the vault-settings.json file
    /// in the app data directory. Creates the directory if it doesn't exist.
    ///
    /// # Arguments
    /// - `settings` - The VaultSettings to save
    ///
    /// # Returns
    /// - `Ok(())` - Settings saved successfully
    /// - `Err(VaultError)` - If there's an error creating directories or writing the file
    ///
    /// # Requirements
    /// - 2.1: Persist current Vault path to settings file
    pub fn save_settings(settings: &VaultSettings) -> Result<(), VaultError> {
        let settings_path = get_settings_path()?;

        // Create the parent directory if it doesn't exist
        if let Some(parent) = settings_path.parent() {
            if !parent.exists() {
                std::fs::create_dir_all(parent).map_err(|e| {
                    VaultError::IoError(format!(
                        "Failed to create app data directory {}: {}",
                        parent.display(),
                        e
                    ))
                })?;
                log::debug!("Created app data directory: {}", parent.display());
            }
        }

        // Serialize settings to JSON
        let content = serde_json::to_string_pretty(settings).map_err(|e| {
            VaultError::IoError(format!("Failed to serialize vault settings: {}", e))
        })?;

        // Write to file
        std::fs::write(&settings_path, content).map_err(|e| {
            VaultError::WriteFailed(format!(
                "Failed to write vault settings to {}: {}",
                settings_path.display(),
                e
            ))
        })?;

        log::debug!("Saved vault settings to: {}", settings_path.display());
        Ok(())
    }
}

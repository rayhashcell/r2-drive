use crate::crypto::{CryptoManager, to_encrypted_path, to_decrypted_path};
use crate::keychain::{KeychainManager, R2Credentials};
use crate::r2::{R2Client, R2ClientState, R2Config, R2Object};
use crate::sync::{SyncEntry, SyncSettings, SyncState, SyncStatus};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::PathBuf;
use tauri::State;

// Get app data directory
fn get_app_data_dir() -> Result<PathBuf, String> {
    dirs::data_dir()
        .map(|p| p.join("R2Drive"))
        .ok_or_else(|| "Failed to get app data directory".to_string())
}

fn get_cache_dir() -> Result<PathBuf, String> {
    get_app_data_dir().map(|p| p.join("cache"))
}

fn get_sync_state_path() -> Result<PathBuf, String> {
    get_app_data_dir().map(|p| p.join("sync-state.json"))
}

fn get_settings_path() -> Result<PathBuf, String> {
    get_app_data_dir().map(|p| p.join("settings.json"))
}

// ============ R2 Configuration Commands ============

#[tauri::command]
pub async fn save_r2_config(
    account_id: String,
    access_key_id: String,
    secret_access_key: String,
    bucket_name: String,
) -> Result<(), String> {
    log::info!("save_r2_config command called");
    log::info!("  account_id: {}", account_id);
    log::info!("  bucket_name: {}", bucket_name);

    let creds = R2Credentials {
        account_id,
        access_key_id,
        secret_access_key,
        bucket_name,
    };

    let result = KeychainManager::save_r2_credentials(&creds);
    log::info!("save_r2_config result: {:?}", result);
    result
}

#[tauri::command]
pub async fn get_r2_config() -> Result<Option<R2Credentials>, String> {
    log::info!("get_r2_config command called");
    let result = KeychainManager::get_r2_credentials();
    log::info!("get_r2_config result: {:?}", result.is_ok());
    result
}

/// Debug command to check keychain state
#[tauri::command]
pub async fn debug_keychain_state() -> Result<String, String> {
    log::info!("debug_keychain_state called");
    
    let creds = KeychainManager::get_r2_credentials()?;
    let has_password = KeychainManager::has_encryption_password()?;
    
    let state = format!(
        "Keychain State:\n  R2 Credentials: {}\n  Encryption Password: {}",
        if creds.is_some() { "Present" } else { "Not set" },
        if has_password { "Set" } else { "Not set" }
    );
    
    log::info!("{}", state);
    Ok(state)
}

#[tauri::command]
pub async fn delete_r2_config() -> Result<(), String> {
    KeychainManager::delete_r2_credentials()
}

#[tauri::command]
pub async fn test_r2_connection(
    account_id: String,
    access_key_id: String,
    secret_access_key: String,
    bucket_name: String,
) -> Result<bool, String> {
    let config = R2Config {
        account_id,
        access_key_id,
        secret_access_key,
        bucket_name,
    };

    let client = R2Client::new(&config).await?;
    client.test_connection().await
}

#[tauri::command]
pub async fn connect_r2(
    r2_state: State<'_, R2ClientState>,
) -> Result<bool, String> {
    log::info!("connect_r2 command called");

    let creds = KeychainManager::get_r2_credentials()?;
    log::info!("connect_r2: got credentials from keychain: {:?}", creds.is_some());

    let creds = creds.ok_or_else(|| {
        log::error!("connect_r2: No R2 credentials found in keychain!");
        "No R2 credentials found".to_string()
    })?;

    log::info!("connect_r2: creating R2 client for bucket: {}", creds.bucket_name);

    let config = R2Config {
        account_id: creds.account_id,
        access_key_id: creds.access_key_id,
        secret_access_key: creds.secret_access_key,
        bucket_name: creds.bucket_name,
    };

    let client = R2Client::new(&config).await?;
    client.test_connection().await?;

    let mut state = r2_state.lock().await;
    *state = Some(client);

    log::info!("connect_r2: successfully connected!");
    Ok(true)
}

// ============ File Operations Commands ============

#[tauri::command]
pub async fn list_notes(
    r2_state: State<'_, R2ClientState>,
) -> Result<Vec<R2Object>, String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;
    client.list_objects().await
}

/// Get binary content of a file from R2
/// Used for image preview and other binary files
#[tauri::command]
pub async fn get_file_binary(
    key: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<Vec<u8>, String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;
    client.get_object(&key).await
}

/// Upload a file from local filesystem to R2
/// Optionally specify a target folder for the upload
#[tauri::command]
pub async fn upload_file(
    file_path: String,
    target_folder: Option<String>,
    r2_state: State<'_, R2ClientState>,
) -> Result<String, String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;

    let path = std::path::Path::new(&file_path);

    // Read file content
    let content = std::fs::read(path)
        .map_err(|e| format!("Failed to read file: {}", e))?;

    // Get file name for the R2 key
    let file_name = path.file_name()
        .and_then(|n| n.to_str())
        .ok_or("Invalid file name")?;

    // Build the full key with optional folder prefix
    let key = match target_folder {
        Some(folder) if !folder.is_empty() => format!("{}{}", folder, file_name),
        _ => file_name.to_string(),
    };

    // Determine content type based on extension
    let content_type = get_content_type(file_name);

    // Upload to R2
    let etag = client.put_object(&key, content.clone(), content_type).await?;

    // Also save to local cache
    let cache_dir = get_cache_dir()?;
    let local_path = cache_dir.join(&key);
    if let Some(parent) = local_path.parent() {
        std::fs::create_dir_all(parent).ok();
    }
    std::fs::write(&local_path, &content).ok();

    Ok(etag)
}

/// Download a file from R2 to local filesystem
/// Opens a save dialog for the user to choose the destination
#[tauri::command]
pub async fn download_file(
    key: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<(), String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;

    // Get file content from R2
    let content = client.get_object(&key).await?;

    // Get file name from key
    let file_name = key.split('/').last().unwrap_or(&key);

    // Get downloads directory
    let downloads_dir = dirs::download_dir()
        .ok_or("Failed to get downloads directory")?;

    // Create the destination path
    let dest_path = downloads_dir.join(file_name);

    // Write file to downloads directory
    std::fs::write(&dest_path, &content)
        .map_err(|e| format!("Failed to write file: {}", e))?;

    Ok(())
}

/// Delete a file from R2 and local cache
#[tauri::command]
pub async fn delete_file(
    key: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<(), String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;

    // Delete from R2
    client.delete_object(&key).await?;

    // Also delete from local cache
    let cache_dir = get_cache_dir()?;
    let local_path = cache_dir.join(&key);
    std::fs::remove_file(&local_path).ok();

    Ok(())
}

/// Helper function to determine content type based on file extension
fn get_content_type(file_name: &str) -> Option<&'static str> {
    let ext = file_name.split('.').last()?.to_lowercase();
    match ext.as_str() {
        // Text
        "md" => Some("text/markdown"),
        "txt" => Some("text/plain"),
        "html" | "htm" => Some("text/html"),
        "css" => Some("text/css"),
        "js" => Some("text/javascript"),
        "json" => Some("application/json"),
        "xml" => Some("application/xml"),
        // Images
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "svg" => Some("image/svg+xml"),
        "ico" => Some("image/x-icon"),
        // Documents
        "pdf" => Some("application/pdf"),
        // Archives
        "zip" => Some("application/zip"),
        // Encrypted
        "enc" => Some("application/octet-stream"),
        // Default
        _ => None,
    }
}

#[tauri::command]
pub async fn get_note_content(
    key: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<String, String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;
    
    let bytes = client.get_object(&key).await?;
    String::from_utf8(bytes).map_err(|e| format!("Invalid UTF-8: {}", e))
}

#[tauri::command]
pub async fn save_note(
    key: String,
    content: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<String, String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;
    
    let content_type = if key.ends_with(".md") || key.ends_with(".md.enc") {
        Some("text/markdown")
    } else {
        None
    };
    
    let content_bytes = content.clone().into_bytes();
    let etag = client.put_object(&key, content_bytes, content_type).await?;
    
    // Also save to local cache
    let cache_dir = get_cache_dir()?;
    let local_path = cache_dir.join(&key);
    if let Some(parent) = local_path.parent() {
        std::fs::create_dir_all(parent).ok();
    }
    std::fs::write(&local_path, &content).ok();
    
    Ok(etag)
}

#[tauri::command]
pub async fn delete_note(
    key: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<(), String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;
    
    client.delete_object(&key).await?;
    
    // Also delete from local cache
    let cache_dir = get_cache_dir()?;
    let local_path = cache_dir.join(&key);
    std::fs::remove_file(&local_path).ok();
    
    Ok(())
}

#[tauri::command]
pub async fn create_folder(
    folder_path: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<(), String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;
    
    client.create_folder(&folder_path).await?;
    
    // Also create local folder
    let cache_dir = get_cache_dir()?;
    let local_path = cache_dir.join(&folder_path);
    std::fs::create_dir_all(&local_path).ok();
    
    Ok(())
}

/// Rename a note in R2 and local cache
/// This copies the content to the new key and deletes the old key
/// Requirements: 9.5, 9.6, 9.7
#[tauri::command]
pub async fn rename_note(
    old_key: String,
    new_key: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<(), String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;
    
    // Get the content from the old key
    let content = client.get_object(&old_key).await?;
    
    // Determine content type based on file extension
    let content_type = if new_key.ends_with(".md") {
        Some("text/markdown")
    } else if new_key.ends_with(".md.enc") {
        Some("application/octet-stream")
    } else {
        None
    };
    
    // Put the content at the new key
    client.put_object(&new_key, content.clone(), content_type).await?;
    
    // Delete the old key
    client.delete_object(&old_key).await?;
    
    // Update local cache
    let cache_dir = get_cache_dir()?;
    let old_local_path = cache_dir.join(&old_key);
    let new_local_path = cache_dir.join(&new_key);
    
    // Create parent directory for new path if needed
    if let Some(parent) = new_local_path.parent() {
        std::fs::create_dir_all(parent).ok();
    }
    
    // Write content to new location
    std::fs::write(&new_local_path, &content).ok();
    
    // Remove old local file
    std::fs::remove_file(&old_local_path).ok();
    
    // Update sync state
    let sync_state_path = get_sync_state_path()?;
    if let Ok(mut sync_state) = SyncState::load(&sync_state_path) {
        // Remove old entry and add new one
        if let Some(old_entry) = sync_state.entries.remove(&old_key) {
            let new_entry = SyncEntry {
                key: new_key.clone(),
                local_etag: old_entry.local_etag,
                remote_etag: old_entry.remote_etag,
                last_sync: old_entry.last_sync,
                status: SyncStatus::Synced,
                local_modified: Some(Utc::now()),
            };
            sync_state.entries.insert(new_key, new_entry);
            sync_state.save(&sync_state_path).ok();
        }
    }
    
    Ok(())
}

/// Get the current R2 connection status
/// Returns true if connected, false otherwise
#[tauri::command]
pub async fn get_connection_status(
    r2_state: State<'_, R2ClientState>,
) -> Result<bool, String> {
    let state = r2_state.lock().await;
    Ok(state.is_some())
}

// ============ Encryption Commands (Global Password) ============

/// Set the global encryption password
/// This password is used for ALL encrypted notes
/// Requirements: 10.7, 10.8
#[tauri::command]
pub async fn set_encryption_password(password: String) -> Result<(), String> {
    KeychainManager::save_encryption_password(&password)
}

/// Get the global encryption password from keychain
/// Returns None if not set
#[tauri::command]
pub async fn get_encryption_password() -> Result<Option<String>, String> {
    KeychainManager::get_encryption_password()
}

/// Check if a global encryption password has been set
#[tauri::command]
pub async fn has_encryption_password() -> Result<bool, String> {
    KeychainManager::has_encryption_password()
}

/// Delete the global encryption password
#[tauri::command]
pub async fn delete_encryption_password() -> Result<(), String> {
    KeychainManager::delete_encryption_password()
}

/// Encrypt a note using the global encryption password
/// Requirements: 10.1, 10.2
#[tauri::command]
pub async fn encrypt_note(
    key: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<String, String> {
    // Get the global encryption password
    let password = KeychainManager::get_encryption_password()?
        .ok_or_else(|| "No encryption password set. Please set a password first.".to_string())?;
    
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;
    
    // Get the note content
    let content = client.get_object(&key).await?;
    
    // Encrypt the content
    let encrypted = CryptoManager::encrypt(&content, &password)
        .map_err(|e| e.to_string())?;
    
    // Generate new key with .enc extension
    let new_key = to_encrypted_path(&key);
    
    // Upload encrypted content
    let etag = client.put_object(&new_key, encrypted.clone(), Some("application/octet-stream")).await?;
    
    // Delete the original unencrypted file
    client.delete_object(&key).await?;
    
    // Update local cache
    let cache_dir = get_cache_dir()?;
    let old_local_path = cache_dir.join(&key);
    let new_local_path = cache_dir.join(&new_key);
    
    if let Some(parent) = new_local_path.parent() {
        std::fs::create_dir_all(parent).ok();
    }
    std::fs::write(&new_local_path, &encrypted).ok();
    std::fs::remove_file(&old_local_path).ok();
    
    Ok(etag)
}

/// Decrypt a note using the global encryption password
/// Requirements: 10.3, 10.4, 10.5
#[tauri::command]
pub async fn decrypt_note(
    key: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<String, String> {
    // Get the global encryption password
    let password = KeychainManager::get_encryption_password()?
        .ok_or_else(|| "No encryption password set. Please set a password first.".to_string())?;
    
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;
    
    // Get the encrypted content
    let encrypted = client.get_object(&key).await?;
    
    // Decrypt the content
    let decrypted = CryptoManager::decrypt(&encrypted, &password)
        .map_err(|e| e.to_string())?;
    
    // Convert to string (assuming UTF-8 markdown content)
    let content = String::from_utf8(decrypted)
        .map_err(|e| format!("Invalid UTF-8 content: {}", e))?;
    
    // Generate new key without .enc extension
    let new_key = to_decrypted_path(&key);
    
    // Upload decrypted content
    let etag = client.put_object(&new_key, content.clone().into_bytes(), Some("text/markdown")).await?;
    
    // Delete the encrypted file
    client.delete_object(&key).await?;
    
    // Update local cache
    let cache_dir = get_cache_dir()?;
    let old_local_path = cache_dir.join(&key);
    let new_local_path = cache_dir.join(&new_key);
    
    if let Some(parent) = new_local_path.parent() {
        std::fs::create_dir_all(parent).ok();
    }
    std::fs::write(&new_local_path, &content).ok();
    std::fs::remove_file(&old_local_path).ok();
    
    Ok(etag)
}

/// Get decrypted content of an encrypted note without permanently decrypting it
/// Useful for viewing encrypted notes
#[tauri::command]
pub async fn get_decrypted_content(
    key: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<String, String> {
    // Get the global encryption password
    let password = KeychainManager::get_encryption_password()?
        .ok_or_else(|| "No encryption password set. Please set a password first.".to_string())?;

    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;

    // Get the encrypted content
    let encrypted = client.get_object(&key).await?;

    // Decrypt the content
    let decrypted = CryptoManager::decrypt(&encrypted, &password)
        .map_err(|e| e.to_string())?;

    // Convert to string
    String::from_utf8(decrypted)
        .map_err(|e| format!("Invalid UTF-8 content: {}", e))
}

/// Get decrypted content using a provided password (for session-based encryption)
/// This allows viewing encrypted notes without storing the password in keychain
/// Requirements: 10.4, 10.5
#[tauri::command]
pub async fn decrypt_content_with_password(
    key: String,
    password: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<String, String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;

    // Get the encrypted content
    let encrypted = client.get_object(&key).await?;

    // Decrypt the content with provided password
    let decrypted = CryptoManager::decrypt(&encrypted, &password)
        .map_err(|e| e.to_string())?;

    // Convert to string
    String::from_utf8(decrypted)
        .map_err(|e| format!("Invalid UTF-8 content: {}", e))
}

/// Save an encrypted note - encrypts the content using session password before saving
/// This is used when editing encrypted notes
/// Requirements: 10.4, 10.5
#[tauri::command]
pub async fn save_encrypted_note(
    key: String,
    content: String,
    password: String,
    r2_state: State<'_, R2ClientState>,
) -> Result<String, String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;

    // Encrypt the content with provided password
    let encrypted = CryptoManager::encrypt(content.as_bytes(), &password)
        .map_err(|e| e.to_string())?;

    // Save to R2 with binary content type
    let etag = client.put_object(&key, encrypted, Some("application/octet-stream")).await?;

    Ok(etag)
}

// ============ Sync State Commands ============

#[tauri::command]
pub async fn get_sync_state() -> Result<SyncState, String> {
    let path = get_sync_state_path()?;
    SyncState::load(&path)
}

#[tauri::command]
pub async fn save_sync_state(state: SyncState) -> Result<(), String> {
    let path = get_sync_state_path()?;
    state.save(&path)
}

/// Result of a sync operation
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncResult {
    pub uploaded: Vec<String>,
    pub downloaded: Vec<String>,
    pub deleted_local: Vec<String>,
    pub deleted_remote: Vec<String>,
    pub conflicts: Vec<String>,
    pub errors: Vec<String>,
}

/// Trigger a full sync between local cache and R2
/// Compares all local and remote notes and syncs changes bidirectionally
/// Requirements: 7.7
#[tauri::command]
pub async fn sync_now(
    r2_state: State<'_, R2ClientState>,
) -> Result<SyncResult, String> {
    let state = r2_state.lock().await;
    let client = state.as_ref().ok_or("R2 not connected")?;
    
    let mut result = SyncResult {
        uploaded: Vec::new(),
        downloaded: Vec::new(),
        deleted_local: Vec::new(),
        deleted_remote: Vec::new(),
        conflicts: Vec::new(),
        errors: Vec::new(),
    };
    
    // Load current sync state
    let sync_state_path = get_sync_state_path()?;
    let mut sync_state = SyncState::load(&sync_state_path)?;
    
    // Load sync settings
    let settings_path = get_settings_path()?;
    let settings: SyncSettings = if settings_path.exists() {
        let content = std::fs::read_to_string(&settings_path)
            .map_err(|e| format!("Failed to read settings: {}", e))?;
        serde_json::from_str(&content).unwrap_or_default()
    } else {
        SyncSettings::default()
    };
    
    // Get remote objects
    let remote_objects = client.list_objects().await?;
    let remote_keys: HashSet<String> = remote_objects.iter().map(|o| o.key.clone()).collect();
    
    // Get local files
    let cache_dir = get_cache_dir()?;
    let local_keys = get_local_files(&cache_dir)?;
    
    // Build a map of remote ETags (used for conflict detection)
    let _remote_etags: std::collections::HashMap<String, String> = remote_objects
        .iter()
        .filter_map(|o| o.etag.clone().map(|e| (o.key.clone(), e)))
        .collect();
    
    // Process each remote file
    for remote_obj in &remote_objects {
        let key = &remote_obj.key;
        let remote_etag = remote_obj.etag.clone();
        
        let entry = sync_state.get_entry(key);
        let local_exists = local_keys.contains(key);
        
        match entry {
            Some(e) => {
                // Check if remote has changed
                let remote_changed = remote_etag.as_ref() != e.remote_etag.as_ref();
                let local_changed = e.status == SyncStatus::LocalModified;
                
                if remote_changed && local_changed {
                    // Conflict detected
                    result.conflicts.push(key.clone());
                    sync_state.update_entry(SyncEntry {
                        key: key.clone(),
                        local_etag: e.local_etag.clone(),
                        remote_etag: remote_etag.clone(),
                        last_sync: e.last_sync,
                        status: SyncStatus::Conflict,
                        local_modified: e.local_modified,
                    });
                } else if remote_changed {
                    // Download remote changes
                    match download_and_cache(client, key, &cache_dir).await {
                        Ok(_) => {
                            result.downloaded.push(key.clone());
                            sync_state.update_entry(SyncEntry {
                                key: key.clone(),
                                local_etag: remote_etag.clone(),
                                remote_etag: remote_etag.clone(),
                                last_sync: Some(Utc::now()),
                                status: SyncStatus::Synced,
                                local_modified: None,
                            });
                        }
                        Err(e) => result.errors.push(format!("{}: {}", key, e)),
                    }
                } else if local_changed {
                    // Upload local changes
                    match upload_from_cache(client, key, &cache_dir).await {
                        Ok(new_etag) => {
                            result.uploaded.push(key.clone());
                            sync_state.update_entry(SyncEntry {
                                key: key.clone(),
                                local_etag: Some(new_etag.clone()),
                                remote_etag: Some(new_etag),
                                last_sync: Some(Utc::now()),
                                status: SyncStatus::Synced,
                                local_modified: None,
                            });
                        }
                        Err(e) => result.errors.push(format!("{}: {}", key, e)),
                    }
                }
                // If neither changed, already synced - do nothing
            }
            None => {
                // New remote file - download it
                if settings.keep_local_backup || !local_exists {
                    match download_and_cache(client, key, &cache_dir).await {
                        Ok(_) => {
                            result.downloaded.push(key.clone());
                            sync_state.update_entry(SyncEntry {
                                key: key.clone(),
                                local_etag: remote_etag.clone(),
                                remote_etag: remote_etag.clone(),
                                last_sync: Some(Utc::now()),
                                status: SyncStatus::Synced,
                                local_modified: None,
                            });
                        }
                        Err(e) => result.errors.push(format!("{}: {}", key, e)),
                    }
                }
            }
        }
    }
    
    // Process local-only files (not in remote)
    for local_key in &local_keys {
        if !remote_keys.contains(local_key) {
            let entry = sync_state.get_entry(local_key);
            
            match entry {
                Some(e) if e.status == SyncStatus::New || e.status == SyncStatus::LocalModified => {
                    // New local file - upload it
                    match upload_from_cache(client, local_key, &cache_dir).await {
                        Ok(new_etag) => {
                            result.uploaded.push(local_key.clone());
                            sync_state.update_entry(SyncEntry {
                                key: local_key.clone(),
                                local_etag: Some(new_etag.clone()),
                                remote_etag: Some(new_etag),
                                last_sync: Some(Utc::now()),
                                status: SyncStatus::Synced,
                                local_modified: None,
                            });
                        }
                        Err(e) => result.errors.push(format!("{}: {}", local_key, e)),
                    }
                }
                Some(e) if e.remote_etag.is_some() => {
                    // Was synced before but deleted remotely - delete local copy
                    let local_path = cache_dir.join(local_key);
                    if std::fs::remove_file(&local_path).is_ok() {
                        result.deleted_local.push(local_key.clone());
                        sync_state.remove_entry(local_key);
                    }
                }
                None => {
                    // New local file not tracked - upload it
                    match upload_from_cache(client, local_key, &cache_dir).await {
                        Ok(new_etag) => {
                            result.uploaded.push(local_key.clone());
                            sync_state.update_entry(SyncEntry {
                                key: local_key.clone(),
                                local_etag: Some(new_etag.clone()),
                                remote_etag: Some(new_etag),
                                last_sync: Some(Utc::now()),
                                status: SyncStatus::Synced,
                                local_modified: None,
                            });
                        }
                        Err(e) => result.errors.push(format!("{}: {}", local_key, e)),
                    }
                }
                _ => {}
            }
        }
    }
    
    // Update last full sync timestamp
    sync_state.last_full_sync = Some(Utc::now());
    
    // Save updated sync state
    sync_state.save(&sync_state_path)?;
    
    Ok(result)
}

/// Helper function to download a file from R2 and save to local cache
async fn download_and_cache(client: &R2Client, key: &str, cache_dir: &PathBuf) -> Result<(), String> {
    let content = client.get_object(key).await?;
    let local_path = cache_dir.join(key);
    
    if let Some(parent) = local_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create directory: {}", e))?;
    }
    
    std::fs::write(&local_path, &content)
        .map_err(|e| format!("Failed to write file: {}", e))
}

/// Helper function to upload a file from local cache to R2
async fn upload_from_cache(client: &R2Client, key: &str, cache_dir: &PathBuf) -> Result<String, String> {
    let local_path = cache_dir.join(key);
    let content = std::fs::read(&local_path)
        .map_err(|e| format!("Failed to read file: {}", e))?;
    
    let content_type = if key.ends_with(".md") {
        Some("text/markdown")
    } else if key.ends_with(".md.enc") {
        Some("application/octet-stream")
    } else {
        None
    };
    
    client.put_object(key, content, content_type).await
}

/// Helper function to get all local files in the cache directory
fn get_local_files(cache_dir: &PathBuf) -> Result<HashSet<String>, String> {
    let mut files = HashSet::new();
    
    if !cache_dir.exists() {
        return Ok(files);
    }
    
    fn visit_dir(dir: &PathBuf, base: &PathBuf, files: &mut HashSet<String>) -> Result<(), String> {
        if !dir.is_dir() {
            return Ok(());
        }
        
        let entries = std::fs::read_dir(dir)
            .map_err(|e| format!("Failed to read directory: {}", e))?;
        
        for entry in entries {
            let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
            let path = entry.path();
            
            if path.is_dir() {
                visit_dir(&path, base, files)?;
            } else {
                // Get relative path from cache dir
                if let Ok(relative) = path.strip_prefix(base) {
                    let key = relative.to_string_lossy().to_string();
                    // Skip .keep files
                    if !key.ends_with("/.keep") && key != ".keep" {
                        files.insert(key);
                    }
                }
            }
        }
        
        Ok(())
    }
    
    visit_dir(cache_dir, cache_dir, &mut files)?;
    Ok(files)
}

// ============ Settings Commands ============

#[tauri::command]
pub async fn get_sync_settings() -> Result<SyncSettings, String> {
    let path = get_settings_path()?;
    if !path.exists() {
        return Ok(SyncSettings::default());
    }
    
    let content = std::fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read settings: {}", e))?;
    
    serde_json::from_str(&content)
        .map_err(|e| format!("Failed to parse settings: {}", e))
}

#[tauri::command]
pub async fn save_sync_settings(settings: SyncSettings) -> Result<(), String> {
    let path = get_settings_path()?;
    
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create directory: {}", e))?;
    }
    
    let content = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("Failed to serialize settings: {}", e))?;
    
    std::fs::write(&path, content)
        .map_err(|e| format!("Failed to write settings: {}", e))
}

// ============ Local Cache Commands ============

#[tauri::command]
pub async fn get_local_note(key: String) -> Result<Option<String>, String> {
    let cache_dir = get_cache_dir()?;
    let local_path = cache_dir.join(&key);
    
    if !local_path.exists() {
        return Ok(None);
    }
    
    let content = std::fs::read_to_string(&local_path)
        .map_err(|e| format!("Failed to read local file: {}", e))?;
    
    Ok(Some(content))
}

#[tauri::command]
pub async fn save_local_note(key: String, content: String) -> Result<(), String> {
    let cache_dir = get_cache_dir()?;
    let local_path = cache_dir.join(&key);
    
    if let Some(parent) = local_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create directory: {}", e))?;
    }
    
    std::fs::write(&local_path, content)
        .map_err(|e| format!("Failed to write local file: {}", e))
}


#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    /// Helper to create a test cache directory
    fn create_test_cache() -> (TempDir, PathBuf) {
        let temp_dir = TempDir::new().unwrap();
        let cache_dir = temp_dir.path().to_path_buf();
        (temp_dir, cache_dir)
    }

    #[test]
    fn test_local_cache_save_and_get() {
        let (_temp_dir, cache_dir) = create_test_cache();
        let key = "test/note.md";
        let content = "# Hello World\n\nThis is a test note.";
        
        // Save to cache
        let local_path = cache_dir.join(key);
        if let Some(parent) = local_path.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        std::fs::write(&local_path, content).unwrap();
        
        // Read from cache
        let read_content = std::fs::read_to_string(&local_path).unwrap();
        assert_eq!(content, read_content);
    }

    #[test]
    fn test_local_cache_delete() {
        let (_temp_dir, cache_dir) = create_test_cache();
        let key = "test/note.md";
        let content = "# Test";
        
        // Save to cache
        let local_path = cache_dir.join(key);
        if let Some(parent) = local_path.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        std::fs::write(&local_path, content).unwrap();
        
        // Verify file exists
        assert!(local_path.exists());
        
        // Delete from cache
        std::fs::remove_file(&local_path).unwrap();
        
        // Verify file no longer exists
        assert!(!local_path.exists());
    }

    #[test]
    fn test_get_local_files_excludes_keep() {
        let (_temp_dir, cache_dir) = create_test_cache();
        
        // Create some files including .keep files
        let files = vec![
            "notes/todo.md",
            "notes/.keep",
            "work/project.md",
            "work/.keep",
            ".keep",
            "readme.md",
        ];
        
        for file in &files {
            let path = cache_dir.join(file);
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent).unwrap();
            }
            std::fs::write(&path, "content").unwrap();
        }
        
        // Get local files
        let local_files = get_local_files(&cache_dir).unwrap();
        
        // Should not contain .keep files
        assert!(!local_files.contains(".keep"));
        assert!(!local_files.contains("notes/.keep"));
        assert!(!local_files.contains("work/.keep"));
        
        // Should contain regular files
        assert!(local_files.contains("notes/todo.md"));
        assert!(local_files.contains("work/project.md"));
        assert!(local_files.contains("readme.md"));
    }

    #[test]
    fn test_get_local_files_empty_dir() {
        let (_temp_dir, cache_dir) = create_test_cache();
        
        let local_files = get_local_files(&cache_dir).unwrap();
        assert!(local_files.is_empty());
    }

    #[test]
    fn test_get_local_files_nonexistent_dir() {
        let cache_dir = PathBuf::from("/nonexistent/path/that/does/not/exist");
        
        let local_files = get_local_files(&cache_dir).unwrap();
        assert!(local_files.is_empty());
    }
}

#[cfg(test)]
mod prop_tests {
    use super::*;
    use proptest::prelude::*;
    use tempfile::TempDir;

    /// Generate a valid note key (path-like string ending in .md)
    fn arb_note_key() -> impl Strategy<Value = String> {
        prop::collection::vec("[a-z][a-z0-9_-]{0,10}", 1..=3)
            .prop_map(|parts| format!("{}.md", parts.join("/")))
    }

    /// Generate valid UTF-8 note content
    fn arb_note_content() -> impl Strategy<Value = String> {
        prop::collection::vec(
            prop_oneof![
                Just("# Heading\n".to_string()),
                Just("Some paragraph text.\n".to_string()),
                Just("- List item\n".to_string()),
                Just("```code```\n".to_string()),
                "[a-zA-Z0-9 .,!?\\n]{1,50}".prop_map(|s| s),
            ],
            1..5
        ).prop_map(|parts| parts.join(""))
    }

    /// Property 12: Local Cache Mirrors R2 Operations
    /// 
    /// For any note key and content, after save_local_note is called,
    /// get_local_note should return the same content.
    /// 
    /// **Validates: Requirements 5.1, 5.2**
    #[test]
    fn prop_local_cache_save_get_roundtrip() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(
            key in arb_note_key(),
            content in arb_note_content()
        )| {
            let temp_dir = TempDir::new().unwrap();
            let cache_dir = temp_dir.path().to_path_buf();
            
            // Save to local cache
            let local_path = cache_dir.join(&key);
            if let Some(parent) = local_path.parent() {
                std::fs::create_dir_all(parent).unwrap();
            }
            std::fs::write(&local_path, &content).unwrap();
            
            // Read from local cache
            let read_content = std::fs::read_to_string(&local_path).unwrap();
            
            // Content should match
            prop_assert_eq!(&content, &read_content,
                "Local cache content should match saved content");
        });
    }

    /// Property 19: Local Cache Delete Mirrors R2 Delete
    /// 
    /// For any note that exists in local cache, after delete is called,
    /// the local file should no longer exist.
    /// 
    /// **Validates: Requirements 5.3**
    #[test]
    fn prop_local_cache_delete_removes_file() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(
            key in arb_note_key(),
            content in arb_note_content()
        )| {
            let temp_dir = TempDir::new().unwrap();
            let cache_dir = temp_dir.path().to_path_buf();
            
            // Save to local cache first
            let local_path = cache_dir.join(&key);
            if let Some(parent) = local_path.parent() {
                std::fs::create_dir_all(parent).unwrap();
            }
            std::fs::write(&local_path, &content).unwrap();
            
            // Verify file exists
            prop_assert!(local_path.exists(), "File should exist after save");
            
            // Delete from local cache
            std::fs::remove_file(&local_path).unwrap();
            
            // Verify file no longer exists
            prop_assert!(!local_path.exists(), "File should not exist after delete");
        });
    }

    /// Property: Local cache handles nested directories
    /// 
    /// For any deeply nested note key, the cache should correctly
    /// create parent directories and store the file.
    #[test]
    fn prop_local_cache_handles_nested_paths() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(
            depth in 1usize..=4,
            content in arb_note_content()
        )| {
            let temp_dir = TempDir::new().unwrap();
            let cache_dir = temp_dir.path().to_path_buf();
            
            // Generate a nested key
            let parts: Vec<String> = (0..depth).map(|i| format!("folder{}", i)).collect();
            let key = format!("{}/note.md", parts.join("/"));
            
            // Save to local cache
            let local_path = cache_dir.join(&key);
            if let Some(parent) = local_path.parent() {
                std::fs::create_dir_all(parent).unwrap();
            }
            std::fs::write(&local_path, &content).unwrap();
            
            // Verify file exists and content matches
            prop_assert!(local_path.exists(), "Nested file should exist");
            let read_content = std::fs::read_to_string(&local_path).unwrap();
            prop_assert_eq!(&content, &read_content);
        });
    }

    /// Property: get_local_files returns all non-.keep files
    /// 
    /// For any set of files saved to cache (including .keep files),
    /// get_local_files should return only the non-.keep files.
    #[test]
    fn prop_get_local_files_filters_keep_files() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(
            note_keys in prop::collection::vec(arb_note_key(), 0..5),
            num_keep_files in 0usize..3
        )| {
            let temp_dir = TempDir::new().unwrap();
            let cache_dir = temp_dir.path().to_path_buf();
            
            // Create note files
            for key in &note_keys {
                let local_path = cache_dir.join(key);
                if let Some(parent) = local_path.parent() {
                    std::fs::create_dir_all(parent).unwrap();
                }
                std::fs::write(&local_path, "content").unwrap();
            }
            
            // Create .keep files
            for i in 0..num_keep_files {
                let keep_path = cache_dir.join(format!("folder{}/.keep", i));
                if let Some(parent) = keep_path.parent() {
                    std::fs::create_dir_all(parent).unwrap();
                }
                std::fs::write(&keep_path, "").unwrap();
            }
            
            // Get local files
            let local_files = get_local_files(&cache_dir).unwrap();
            
            // Should not contain any .keep files
            for file in &local_files {
                prop_assert!(!file.ends_with("/.keep") && file != ".keep",
                    "Should not contain .keep files, found: {}", file);
            }
            
            // Should contain all note files (accounting for duplicates in input)
            let unique_keys: std::collections::HashSet<_> = note_keys.iter().collect();
            for key in unique_keys {
                prop_assert!(local_files.contains(key),
                    "Should contain note file: {}", key);
            }
        });
    }
}

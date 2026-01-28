use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use chrono::{DateTime, Utc};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub enum SyncStatus {
    Synced,
    LocalModified,
    RemoteModified,
    Conflict,
    New,
    Deleted,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncEntry {
    pub key: String,
    pub local_etag: Option<String>,
    pub remote_etag: Option<String>,
    pub last_sync: Option<DateTime<Utc>>,
    pub status: SyncStatus,
    pub local_modified: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SyncState {
    pub entries: HashMap<String, SyncEntry>,
    pub last_full_sync: Option<DateTime<Utc>>,
}

/// Result of a sync operation
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SyncResult {
    pub uploaded: Vec<String>,
    pub downloaded: Vec<String>,
    pub deleted_local: Vec<String>,
    pub deleted_remote: Vec<String>,
    pub conflicts: Vec<String>,
    pub errors: Vec<String>,
}

/// Remote object info for sync comparison
#[derive(Debug, Clone)]
pub struct RemoteObject {
    pub key: String,
    pub etag: Option<String>,
    pub last_modified: Option<DateTime<Utc>>,
}

/// Local file info for sync comparison
#[derive(Debug, Clone)]
pub struct LocalFile {
    pub key: String,
    pub modified: Option<DateTime<Utc>>,
}

impl SyncState {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn load(path: &PathBuf) -> Result<Self, String> {
        if !path.exists() {
            return Ok(Self::new());
        }

        let content = std::fs::read_to_string(path)
            .map_err(|e| format!("Failed to read sync state: {}", e))?;
        
        serde_json::from_str(&content)
            .map_err(|e| format!("Failed to parse sync state: {}", e))
    }

    pub fn save(&self, path: &PathBuf) -> Result<(), String> {
        let content = serde_json::to_string_pretty(self)
            .map_err(|e| format!("Failed to serialize sync state: {}", e))?;
        
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create directory: {}", e))?;
        }

        std::fs::write(path, content)
            .map_err(|e| format!("Failed to write sync state: {}", e))
    }

    pub fn get_entry(&self, key: &str) -> Option<&SyncEntry> {
        self.entries.get(key)
    }

    pub fn update_entry(&mut self, entry: SyncEntry) {
        self.entries.insert(entry.key.clone(), entry);
    }

    pub fn remove_entry(&mut self, key: &str) {
        self.entries.remove(key);
    }

    pub fn mark_synced(&mut self, key: &str, etag: &str) {
        if let Some(entry) = self.entries.get_mut(key) {
            entry.local_etag = Some(etag.to_string());
            entry.remote_etag = Some(etag.to_string());
            entry.last_sync = Some(Utc::now());
            entry.status = SyncStatus::Synced;
        }
    }

    pub fn mark_local_modified(&mut self, key: &str) {
        if let Some(entry) = self.entries.get_mut(key) {
            entry.status = SyncStatus::LocalModified;
            entry.local_modified = Some(Utc::now());
        } else {
            self.entries.insert(key.to_string(), SyncEntry {
                key: key.to_string(),
                local_etag: None,
                remote_etag: None,
                last_sync: None,
                status: SyncStatus::New,
                local_modified: Some(Utc::now()),
            });
        }
    }

    /// Compare local and remote state to determine sync actions
    /// 
    /// Algorithm:
    /// 1. For each remote object:
    ///    - If not in sync state → New remote file (RemoteModified)
    ///    - If ETag differs from recorded remote_etag → Remote modified
    /// 2. For each local file:
    ///    - If not in remote list and not in sync state → New local file
    ///    - If local_modified > last_sync → Local modified
    /// 3. For each entry:
    ///    - If LocalModified AND RemoteModified → Conflict
    /// 
    /// Requirements: 6.2, 6.3, 6.4, 6.5, 6.6
    pub fn compare(
        &mut self,
        remote_objects: &[RemoteObject],
        local_files: &[LocalFile],
    ) -> Vec<SyncEntry> {
        let mut results = Vec::new();
        let remote_map: HashMap<&str, &RemoteObject> = remote_objects
            .iter()
            .map(|o| (o.key.as_str(), o))
            .collect();
        let local_map: HashMap<&str, &LocalFile> = local_files
            .iter()
            .map(|f| (f.key.as_str(), f))
            .collect();

        // Step 1: Process remote objects
        for remote in remote_objects {
            let key = &remote.key;
            
            if let Some(entry) = self.entries.get_mut(key) {
                // Check if remote has changed
                let remote_changed = match (&entry.remote_etag, &remote.etag) {
                    (Some(recorded), Some(current)) => recorded != current,
                    (None, Some(_)) => true,
                    _ => false,
                };

                if remote_changed {
                    // Check if local also modified (conflict)
                    if entry.status == SyncStatus::LocalModified {
                        entry.status = SyncStatus::Conflict;
                    } else {
                        entry.status = SyncStatus::RemoteModified;
                    }
                    entry.remote_etag = remote.etag.clone();
                }
                results.push(entry.clone());
            } else {
                // New remote file
                let entry = SyncEntry {
                    key: key.clone(),
                    local_etag: None,
                    remote_etag: remote.etag.clone(),
                    last_sync: None,
                    status: SyncStatus::RemoteModified,
                    local_modified: None,
                };
                self.entries.insert(key.clone(), entry.clone());
                results.push(entry);
            }
        }

        // Step 2: Process local files not in remote
        for local in local_files {
            let key = &local.key;
            
            if !remote_map.contains_key(key.as_str()) {
                if let Some(entry) = self.entries.get_mut(key) {
                    // Was synced before but now deleted remotely
                    if entry.last_sync.is_some() {
                        // Check if local was modified after last sync
                        let local_modified_after_sync = match (&entry.last_sync, &local.modified) {
                            (Some(sync_time), Some(mod_time)) => mod_time > sync_time,
                            _ => false,
                        };

                        if local_modified_after_sync {
                            // Local modified after remote deleted - conflict
                            entry.status = SyncStatus::Conflict;
                        } else {
                            // Remote deleted, local unchanged - mark for local deletion
                            entry.status = SyncStatus::Deleted;
                        }
                    }
                    results.push(entry.clone());
                } else {
                    // New local file (never synced)
                    let entry = SyncEntry {
                        key: key.clone(),
                        local_etag: None,
                        remote_etag: None,
                        last_sync: None,
                        status: SyncStatus::New,
                        local_modified: local.modified,
                    };
                    self.entries.insert(key.clone(), entry.clone());
                    results.push(entry);
                }
            }
        }

        // Step 3: Check for entries that exist in sync state but not in local or remote
        let keys_to_check: Vec<String> = self.entries.keys().cloned().collect();
        for key in keys_to_check {
            let in_remote = remote_map.contains_key(key.as_str());
            let in_local = local_map.contains_key(key.as_str());
            
            if !in_remote && !in_local {
                // Both deleted - remove from sync state
                self.entries.remove(&key);
            }
        }

        results
    }

    /// Detect conflicts between local and remote changes
    /// 
    /// A conflict occurs when:
    /// - Local ETag differs from recorded local_etag (local modified)
    /// - Remote ETag differs from recorded remote_etag (remote modified)
    /// - Both conditions are true simultaneously
    /// 
    /// Requirements: 6.5
    pub fn detect_conflict(&self, key: &str, local_etag: Option<&str>, remote_etag: Option<&str>) -> bool {
        if let Some(entry) = self.entries.get(key) {
            let local_changed = match (&entry.local_etag, local_etag) {
                (Some(recorded), Some(current)) => recorded != current,
                (None, Some(_)) => true,
                _ => false,
            };

            let remote_changed = match (&entry.remote_etag, remote_etag) {
                (Some(recorded), Some(current)) => recorded != current,
                (None, Some(_)) => true,
                _ => false,
            };

            local_changed && remote_changed
        } else {
            false
        }
    }

    /// Get all entries with a specific status
    pub fn get_entries_by_status(&self, status: SyncStatus) -> Vec<&SyncEntry> {
        self.entries
            .values()
            .filter(|e| e.status == status)
            .collect()
    }

    /// Get all conflicts
    pub fn get_conflicts(&self) -> Vec<&SyncEntry> {
        self.get_entries_by_status(SyncStatus::Conflict)
    }

    /// Get all pending uploads (new or locally modified)
    pub fn get_pending_uploads(&self) -> Vec<&SyncEntry> {
        self.entries
            .values()
            .filter(|e| e.status == SyncStatus::New || e.status == SyncStatus::LocalModified)
            .collect()
    }

    /// Get all pending downloads (remote modified)
    pub fn get_pending_downloads(&self) -> Vec<&SyncEntry> {
        self.get_entries_by_status(SyncStatus::RemoteModified)
    }

    /// Update last full sync timestamp
    pub fn mark_full_sync_complete(&mut self) {
        self.last_full_sync = Some(Utc::now());
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum ConflictResolution {
    AskMe,
    KeepLocal,
    KeepRemote,
    KeepBoth,
}

impl Default for ConflictResolution {
    fn default() -> Self {
        Self::AskMe
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncSettings {
    pub auto_upload_on_save: bool,
    pub keep_local_backup: bool,
    pub conflict_resolution: ConflictResolution,
}

impl Default for SyncSettings {
    fn default() -> Self {
        Self {
            auto_upload_on_save: true,
            keep_local_backup: true,
            conflict_resolution: ConflictResolution::AskMe,
        }
    }
}

impl SyncSettings {
    pub fn load(path: &PathBuf) -> Result<Self, String> {
        if !path.exists() {
            return Ok(Self::default());
        }

        let content = std::fs::read_to_string(path)
            .map_err(|e| format!("Failed to read sync settings: {}", e))?;
        
        serde_json::from_str(&content)
            .map_err(|e| format!("Failed to parse sync settings: {}", e))
    }

    pub fn save(&self, path: &PathBuf) -> Result<(), String> {
        let content = serde_json::to_string_pretty(self)
            .map_err(|e| format!("Failed to serialize sync settings: {}", e))?;
        
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create directory: {}", e))?;
        }

        std::fs::write(path, content)
            .map_err(|e| format!("Failed to write sync settings: {}", e))
    }
}

/// Represents a conflict that needs resolution
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConflictInfo {
    pub key: String,
    pub local_modified: Option<DateTime<Utc>>,
    pub remote_modified: Option<DateTime<Utc>>,
    pub local_etag: Option<String>,
    pub remote_etag: Option<String>,
}

/// Action to take for a conflict
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum ConflictAction {
    /// Keep the local version, overwrite remote
    KeepLocal,
    /// Keep the remote version, overwrite local
    KeepRemote,
    /// Keep both versions (rename local with suffix)
    KeepBoth { local_suffix: String },
    /// Skip this conflict (leave unresolved)
    Skip,
}

impl SyncState {
    /// Resolve a conflict for a specific entry
    /// 
    /// Requirements: 7.3, 7.4, 7.5, 7.6
    pub fn resolve_conflict(&mut self, key: &str, action: ConflictAction) -> Option<ResolvedConflict> {
        let entry = self.entries.get_mut(key)?;
        
        if entry.status != SyncStatus::Conflict {
            return None;
        }

        let resolved = match action {
            ConflictAction::KeepLocal => {
                entry.status = SyncStatus::LocalModified;
                ResolvedConflict {
                    key: key.to_string(),
                    action: "upload".to_string(),
                    new_key: None,
                }
            }
            ConflictAction::KeepRemote => {
                entry.status = SyncStatus::RemoteModified;
                ResolvedConflict {
                    key: key.to_string(),
                    action: "download".to_string(),
                    new_key: None,
                }
            }
            ConflictAction::KeepBoth { local_suffix } => {
                // Create a new key for the local version
                let new_key = generate_conflict_key(key, &local_suffix);
                
                // Mark original for download (remote wins)
                entry.status = SyncStatus::RemoteModified;
                
                // Create new entry for local version
                let local_entry = SyncEntry {
                    key: new_key.clone(),
                    local_etag: entry.local_etag.clone(),
                    remote_etag: None,
                    last_sync: None,
                    status: SyncStatus::New,
                    local_modified: entry.local_modified,
                };
                self.entries.insert(new_key.clone(), local_entry);
                
                ResolvedConflict {
                    key: key.to_string(),
                    action: "keep_both".to_string(),
                    new_key: Some(new_key),
                }
            }
            ConflictAction::Skip => {
                ResolvedConflict {
                    key: key.to_string(),
                    action: "skipped".to_string(),
                    new_key: None,
                }
            }
        };

        Some(resolved)
    }

    /// Auto-resolve conflicts based on settings
    /// 
    /// Requirements: 7.3, 7.4, 7.5
    pub fn auto_resolve_conflicts(&mut self, resolution: &ConflictResolution) -> Vec<ResolvedConflict> {
        let conflict_keys: Vec<String> = self.entries
            .iter()
            .filter(|(_, e)| e.status == SyncStatus::Conflict)
            .map(|(k, _)| k.clone())
            .collect();

        let mut resolved = Vec::new();

        for key in conflict_keys {
            let action = match resolution {
                ConflictResolution::KeepLocal => ConflictAction::KeepLocal,
                ConflictResolution::KeepRemote => ConflictAction::KeepRemote,
                ConflictResolution::KeepBoth => ConflictAction::KeepBoth {
                    local_suffix: format!("_conflict_{}", Utc::now().format("%Y%m%d_%H%M%S")),
                },
                ConflictResolution::AskMe => ConflictAction::Skip,
            };

            if let Some(result) = self.resolve_conflict(&key, action) {
                resolved.push(result);
            }
        }

        resolved
    }

    /// Get conflict info for UI display
    pub fn get_conflict_info(&self, key: &str) -> Option<ConflictInfo> {
        let entry = self.entries.get(key)?;
        
        if entry.status != SyncStatus::Conflict {
            return None;
        }

        Some(ConflictInfo {
            key: key.to_string(),
            local_modified: entry.local_modified,
            remote_modified: entry.last_sync, // Use last_sync as proxy for remote modified
            local_etag: entry.local_etag.clone(),
            remote_etag: entry.remote_etag.clone(),
        })
    }
}

/// Result of resolving a conflict
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolvedConflict {
    pub key: String,
    pub action: String,
    pub new_key: Option<String>,
}

/// Generate a new key for a conflicted file
/// 
/// Example: "notes/todo.md" with suffix "_conflict_20240115" 
/// becomes "notes/todo_conflict_20240115.md"
fn generate_conflict_key(key: &str, suffix: &str) -> String {
    if let Some(dot_pos) = key.rfind('.') {
        let (name, ext) = key.split_at(dot_pos);
        format!("{}{}{}", name, suffix, ext)
    } else {
        format!("{}{}", key, suffix)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_generate_conflict_key() {
        assert_eq!(
            generate_conflict_key("notes/todo.md", "_conflict"),
            "notes/todo_conflict.md"
        );
        assert_eq!(
            generate_conflict_key("readme", "_backup"),
            "readme_backup"
        );
        assert_eq!(
            generate_conflict_key("file.tar.gz", "_v2"),
            "file.tar_v2.gz"
        );
    }

    #[test]
    fn test_mark_synced() {
        let mut state = SyncState::new();
        state.entries.insert("test.md".to_string(), SyncEntry {
            key: "test.md".to_string(),
            local_etag: None,
            remote_etag: None,
            last_sync: None,
            status: SyncStatus::New,
            local_modified: None,
        });

        state.mark_synced("test.md", "\"abc123\"");

        let entry = state.get_entry("test.md").unwrap();
        assert_eq!(entry.status, SyncStatus::Synced);
        assert_eq!(entry.local_etag, Some("\"abc123\"".to_string()));
        assert_eq!(entry.remote_etag, Some("\"abc123\"".to_string()));
    }

    #[test]
    fn test_mark_local_modified_existing() {
        let mut state = SyncState::new();
        state.entries.insert("test.md".to_string(), SyncEntry {
            key: "test.md".to_string(),
            local_etag: Some("\"old\"".to_string()),
            remote_etag: Some("\"old\"".to_string()),
            last_sync: Some(Utc::now()),
            status: SyncStatus::Synced,
            local_modified: None,
        });

        state.mark_local_modified("test.md");

        let entry = state.get_entry("test.md").unwrap();
        assert_eq!(entry.status, SyncStatus::LocalModified);
        assert!(entry.local_modified.is_some());
    }

    #[test]
    fn test_mark_local_modified_new() {
        let mut state = SyncState::new();
        
        state.mark_local_modified("new.md");

        let entry = state.get_entry("new.md").unwrap();
        assert_eq!(entry.status, SyncStatus::New);
        assert!(entry.local_modified.is_some());
    }

    #[test]
    fn test_detect_conflict() {
        let mut state = SyncState::new();
        state.entries.insert("test.md".to_string(), SyncEntry {
            key: "test.md".to_string(),
            local_etag: Some("\"local_old\"".to_string()),
            remote_etag: Some("\"remote_old\"".to_string()),
            last_sync: Some(Utc::now()),
            status: SyncStatus::Synced,
            local_modified: None,
        });

        // Both changed - conflict
        assert!(state.detect_conflict("test.md", Some("\"local_new\""), Some("\"remote_new\"")));
        
        // Only local changed - no conflict
        assert!(!state.detect_conflict("test.md", Some("\"local_new\""), Some("\"remote_old\"")));
        
        // Only remote changed - no conflict
        assert!(!state.detect_conflict("test.md", Some("\"local_old\""), Some("\"remote_new\"")));
        
        // Neither changed - no conflict
        assert!(!state.detect_conflict("test.md", Some("\"local_old\""), Some("\"remote_old\"")));
    }

    #[test]
    fn test_resolve_conflict_keep_local() {
        let mut state = SyncState::new();
        state.entries.insert("test.md".to_string(), SyncEntry {
            key: "test.md".to_string(),
            local_etag: Some("\"local\"".to_string()),
            remote_etag: Some("\"remote\"".to_string()),
            last_sync: Some(Utc::now()),
            status: SyncStatus::Conflict,
            local_modified: Some(Utc::now()),
        });

        let result = state.resolve_conflict("test.md", ConflictAction::KeepLocal);
        
        assert!(result.is_some());
        let resolved = result.unwrap();
        assert_eq!(resolved.action, "upload");
        
        let entry = state.get_entry("test.md").unwrap();
        assert_eq!(entry.status, SyncStatus::LocalModified);
    }

    #[test]
    fn test_resolve_conflict_keep_both() {
        let mut state = SyncState::new();
        state.entries.insert("test.md".to_string(), SyncEntry {
            key: "test.md".to_string(),
            local_etag: Some("\"local\"".to_string()),
            remote_etag: Some("\"remote\"".to_string()),
            last_sync: Some(Utc::now()),
            status: SyncStatus::Conflict,
            local_modified: Some(Utc::now()),
        });

        let result = state.resolve_conflict("test.md", ConflictAction::KeepBoth {
            local_suffix: "_backup".to_string(),
        });
        
        assert!(result.is_some());
        let resolved = result.unwrap();
        assert_eq!(resolved.action, "keep_both");
        assert_eq!(resolved.new_key, Some("test_backup.md".to_string()));
        
        // Original should be marked for download
        let entry = state.get_entry("test.md").unwrap();
        assert_eq!(entry.status, SyncStatus::RemoteModified);
        
        // New entry should exist for local version
        let new_entry = state.get_entry("test_backup.md").unwrap();
        assert_eq!(new_entry.status, SyncStatus::New);
    }
}

#[cfg(test)]
mod prop_tests {
    use super::*;
    use proptest::prelude::*;

    /// Generate a valid note key (path-like string ending in .md)
    fn arb_note_key() -> impl Strategy<Value = String> {
        prop::collection::vec("[a-z][a-z0-9_-]{0,10}", 1..=3)
            .prop_map(|parts| format!("{}.md", parts.join("/")))
    }

    /// Generate a valid ETag string
    fn arb_etag() -> impl Strategy<Value = String> {
        "[a-f0-9]{8,32}".prop_map(|s| format!("\"{}\"", s))
    }

    /// Property 13: Sync Status - Mark Synced
    /// 
    /// For any sync state and note key with an ETag, after mark_synced is called,
    /// the entry should have status=Synced and matching local_etag and remote_etag.
    /// 
    /// **Validates: Requirements 6.2**
    #[test]
    fn prop_mark_synced_sets_correct_state() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(key in arb_note_key(), etag in arb_etag())| {
            let mut state = SyncState::new();
            
            // Create an entry first (mark_synced only updates existing entries)
            state.entries.insert(key.clone(), SyncEntry {
                key: key.clone(),
                local_etag: None,
                remote_etag: None,
                last_sync: None,
                status: SyncStatus::New,
                local_modified: Some(Utc::now()),
            });
            
            // Mark as synced
            state.mark_synced(&key, &etag);
            
            // Verify the entry state
            let entry = state.get_entry(&key).unwrap();
            
            // Status should be Synced
            prop_assert_eq!(entry.status, SyncStatus::Synced);
            
            // Both ETags should match the provided ETag
            prop_assert_eq!(entry.local_etag.as_ref(), Some(&etag));
            prop_assert_eq!(entry.remote_etag.as_ref(), Some(&etag));
            
            // last_sync should be set
            prop_assert!(entry.last_sync.is_some());
        });
    }

    /// Property 14: Sync Status - Mark Local Modified
    /// 
    /// For any sync state and note key, after mark_local_modified is called,
    /// the entry should have status=LocalModified (or New if not previously tracked).
    /// 
    /// **Validates: Requirements 6.3, 6.6**
    #[test]
    fn prop_mark_local_modified_sets_correct_status() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(key in arb_note_key())| {
            // Test case 1: Existing synced entry
            let mut state1 = SyncState::new();
            state1.entries.insert(key.clone(), SyncEntry {
                key: key.clone(),
                local_etag: Some("\"old\"".to_string()),
                remote_etag: Some("\"old\"".to_string()),
                last_sync: Some(Utc::now()),
                status: SyncStatus::Synced,
                local_modified: None,
            });
            
            state1.mark_local_modified(&key);
            let entry1 = state1.get_entry(&key).unwrap();
            
            // Existing entry should become LocalModified
            prop_assert_eq!(entry1.status, SyncStatus::LocalModified);
            prop_assert!(entry1.local_modified.is_some());
            
            // Test case 2: New entry (not previously tracked)
            let mut state2 = SyncState::new();
            state2.mark_local_modified(&key);
            let entry2 = state2.get_entry(&key).unwrap();
            
            // New entry should have status New
            prop_assert_eq!(entry2.status, SyncStatus::New);
            prop_assert!(entry2.local_modified.is_some());
        });
    }

    /// Property 15: Sync Status - Conflict Detection
    /// 
    /// For any sync entry where local_etag differs from the original and 
    /// remote_etag differs from the original, the status should be Conflict.
    /// 
    /// **Validates: Requirements 6.5**
    #[test]
    fn prop_conflict_detection_when_both_changed() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(
            key in arb_note_key(),
            original_etag in arb_etag(),
            new_local_etag in arb_etag(),
            new_remote_etag in arb_etag()
        )| {
            // Skip if any ETags are the same (we want to test the conflict case)
            prop_assume!(original_etag != new_local_etag);
            prop_assume!(original_etag != new_remote_etag);
            
            let mut state = SyncState::new();
            state.entries.insert(key.clone(), SyncEntry {
                key: key.clone(),
                local_etag: Some(original_etag.clone()),
                remote_etag: Some(original_etag.clone()),
                last_sync: Some(Utc::now()),
                status: SyncStatus::Synced,
                local_modified: None,
            });
            
            // When both local and remote have changed, detect_conflict should return true
            let is_conflict = state.detect_conflict(
                &key,
                Some(&new_local_etag),
                Some(&new_remote_etag)
            );
            
            prop_assert!(is_conflict, "Should detect conflict when both local and remote changed");
        });
    }

    /// Property: No conflict when only one side changed
    /// 
    /// Validates that conflicts are only detected when BOTH sides have changed.
    #[test]
    fn prop_no_conflict_when_only_one_side_changed() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(
            key in arb_note_key(),
            original_etag in arb_etag(),
            new_etag in arb_etag()
        )| {
            prop_assume!(original_etag != new_etag);
            
            let mut state = SyncState::new();
            state.entries.insert(key.clone(), SyncEntry {
                key: key.clone(),
                local_etag: Some(original_etag.clone()),
                remote_etag: Some(original_etag.clone()),
                last_sync: Some(Utc::now()),
                status: SyncStatus::Synced,
                local_modified: None,
            });
            
            // Only local changed - no conflict
            let local_only = state.detect_conflict(
                &key,
                Some(&new_etag),
                Some(&original_etag)
            );
            prop_assert!(!local_only, "Should not detect conflict when only local changed");
            
            // Only remote changed - no conflict
            let remote_only = state.detect_conflict(
                &key,
                Some(&original_etag),
                Some(&new_etag)
            );
            prop_assert!(!remote_only, "Should not detect conflict when only remote changed");
            
            // Neither changed - no conflict
            let neither = state.detect_conflict(
                &key,
                Some(&original_etag),
                Some(&original_etag)
            );
            prop_assert!(!neither, "Should not detect conflict when neither changed");
        });
    }

    /// Property: Sync state persistence round-trip
    /// 
    /// For any valid SyncState, saving to file then loading should return
    /// a state equivalent to the original.
    #[test]
    fn prop_sync_state_persistence_roundtrip() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(
            keys in prop::collection::vec(arb_note_key(), 0..5),
            etags in prop::collection::vec(arb_etag(), 0..5)
        )| {
            let mut state = SyncState::new();
            
            // Add some entries
            for (i, key) in keys.iter().enumerate() {
                let etag = etags.get(i % etags.len().max(1)).cloned();
                state.entries.insert(key.clone(), SyncEntry {
                    key: key.clone(),
                    local_etag: etag.clone(),
                    remote_etag: etag,
                    last_sync: Some(Utc::now()),
                    status: SyncStatus::Synced,
                    local_modified: None,
                });
            }
            
            // Save and load
            let temp_dir = tempfile::tempdir().unwrap();
            let path = temp_dir.path().join("sync-state.json");
            
            state.save(&path).unwrap();
            let loaded = SyncState::load(&path).unwrap();
            
            // Verify entries match
            prop_assert_eq!(state.entries.len(), loaded.entries.len());
            
            for (key, entry) in &state.entries {
                let loaded_entry = loaded.entries.get(key);
                prop_assert!(loaded_entry.is_some(), "Entry {} should exist after load", key);
                
                let loaded_entry = loaded_entry.unwrap();
                prop_assert_eq!(&entry.key, &loaded_entry.key);
                prop_assert_eq!(&entry.local_etag, &loaded_entry.local_etag);
                prop_assert_eq!(&entry.remote_etag, &loaded_entry.remote_etag);
                prop_assert_eq!(entry.status, loaded_entry.status);
            }
        });
    }

    /// Property 5: Settings Persistence Round-Trip
    /// 
    /// For any valid SyncSettings (auto_upload_on_save, keep_local_backup, conflict_resolution),
    /// saving to file then loading should return settings equivalent to the original.
    /// 
    /// **Validates: Requirements 8.1, 8.2, 8.3, 8.4**
    #[test]
    fn prop_settings_persistence_roundtrip() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(
            auto_upload in prop::bool::ANY,
            keep_backup in prop::bool::ANY,
            resolution in prop::sample::select(vec![
                ConflictResolution::AskMe,
                ConflictResolution::KeepLocal,
                ConflictResolution::KeepRemote,
                ConflictResolution::KeepBoth,
            ])
        )| {
            let settings = SyncSettings {
                auto_upload_on_save: auto_upload,
                keep_local_backup: keep_backup,
                conflict_resolution: resolution.clone(),
            };
            
            // Save and load
            let temp_dir = tempfile::tempdir().unwrap();
            let path = temp_dir.path().join("settings.json");
            
            settings.save(&path).unwrap();
            let loaded = SyncSettings::load(&path).unwrap();
            
            // Verify all fields match
            prop_assert_eq!(settings.auto_upload_on_save, loaded.auto_upload_on_save);
            prop_assert_eq!(settings.keep_local_backup, loaded.keep_local_backup);
            
            // Compare conflict resolution
            let resolution_matches = match (&settings.conflict_resolution, &loaded.conflict_resolution) {
                (ConflictResolution::AskMe, ConflictResolution::AskMe) => true,
                (ConflictResolution::KeepLocal, ConflictResolution::KeepLocal) => true,
                (ConflictResolution::KeepRemote, ConflictResolution::KeepRemote) => true,
                (ConflictResolution::KeepBoth, ConflictResolution::KeepBoth) => true,
                _ => false,
            };
            prop_assert!(resolution_matches, "Conflict resolution should match after round-trip");
        });
    }
}

use aws_config::BehaviorVersion;
use aws_credential_types::Credentials;
use aws_sdk_s3::{config::Region, Client};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tokio::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct R2Config {
    pub account_id: String,
    pub access_key_id: String,
    pub secret_access_key: String,
    pub bucket_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct R2Object {
    pub key: String,
    pub size: i64,
    pub last_modified: Option<String>,
    pub etag: Option<String>,
    pub is_folder: bool,
}

pub struct R2Client {
    client: Client,
    bucket: String,
}

impl R2Client {
    pub async fn new(config: &R2Config) -> Result<Self, String> {
        let endpoint = format!(
            "https://{}.r2.cloudflarestorage.com",
            config.account_id
        );

        let credentials = Credentials::new(
            &config.access_key_id,
            &config.secret_access_key,
            None,
            None,
            "r2-drive",
        );

        let sdk_config = aws_config::defaults(BehaviorVersion::latest())
            .credentials_provider(credentials)
            .region(Region::new("auto"))
            .endpoint_url(&endpoint)
            .load()
            .await;

        let client = Client::new(&sdk_config);

        Ok(Self {
            client,
            bucket: config.bucket_name.clone(),
        })
    }

    pub async fn test_connection(&self) -> Result<bool, String> {
        self.client
            .head_bucket()
            .bucket(&self.bucket)
            .send()
            .await
            .map(|_| true)
            .map_err(|e| format!("Connection failed: {}", e))
    }

    pub async fn list_objects(&self) -> Result<Vec<R2Object>, String> {
        let mut objects = Vec::new();
        let mut folder_keys = std::collections::HashSet::new();
        let mut continuation_token: Option<String> = None;

        loop {
            let mut request = self
                .client
                .list_objects_v2()
                .bucket(&self.bucket);

            if let Some(token) = continuation_token {
                request = request.continuation_token(token);
            }

            let response = request
                .send()
                .await
                .map_err(|e| format!("Failed to list objects: {}", e))?;

            if let Some(contents) = response.contents {
                for obj in contents {
                    let key = obj.key.unwrap_or_default();

                    // Convert .keep files to folder entries
                    if key.ends_with("/.keep") {
                        // Extract folder path from .keep file (e.g., "myfolder/.keep" -> "myfolder/")
                        let folder_key = key.trim_end_matches(".keep").to_string();
                        if !folder_keys.contains(&folder_key) {
                            folder_keys.insert(folder_key.clone());
                            objects.push(R2Object {
                                key: folder_key,
                                size: 0,
                                last_modified: obj.last_modified.map(|t| t.to_string()),
                                etag: None,
                                is_folder: true,
                            });
                        }
                        continue;
                    }

                    // Skip root .keep file
                    if key == ".keep" {
                        continue;
                    }

                    objects.push(R2Object {
                        key,
                        size: obj.size.unwrap_or(0),
                        last_modified: obj.last_modified.map(|t| t.to_string()),
                        etag: obj.e_tag,
                        is_folder: false,
                    });
                }
            }

            if response.is_truncated.unwrap_or(false) {
                continuation_token = response.next_continuation_token;
            } else {
                break;
            }
        }

        Ok(objects)
    }

    pub async fn get_object(&self, key: &str) -> Result<Vec<u8>, String> {
        let response = self
            .client
            .get_object()
            .bucket(&self.bucket)
            .key(key)
            .send()
            .await
            .map_err(|e| format!("Failed to get object: {}", e))?;

        let bytes = response
            .body
            .collect()
            .await
            .map_err(|e| format!("Failed to read body: {}", e))?
            .into_bytes()
            .to_vec();

        Ok(bytes)
    }

    pub async fn put_object(&self, key: &str, content: Vec<u8>, content_type: Option<&str>) -> Result<String, String> {
        let mut request = self
            .client
            .put_object()
            .bucket(&self.bucket)
            .key(key)
            .body(content.into());

        if let Some(ct) = content_type {
            request = request.content_type(ct);
        }

        let response = request
            .send()
            .await
            .map_err(|e| format!("Failed to put object: {}", e))?;

        Ok(response.e_tag.unwrap_or_default())
    }

    pub async fn delete_object(&self, key: &str) -> Result<(), String> {
        self.client
            .delete_object()
            .bucket(&self.bucket)
            .key(key)
            .send()
            .await
            .map_err(|e| format!("Failed to delete object: {}", e))?;

        Ok(())
    }

    pub async fn create_folder(&self, folder_path: &str) -> Result<(), String> {
        let keep_key = format!("{}/.keep", folder_path.trim_end_matches('/'));
        self.put_object(&keep_key, Vec::new(), None).await?;
        Ok(())
    }

    pub async fn head_object(&self, key: &str) -> Result<R2Object, String> {
        let response = self
            .client
            .head_object()
            .bucket(&self.bucket)
            .key(key)
            .send()
            .await
            .map_err(|e| format!("Failed to head object: {}", e))?;

        Ok(R2Object {
            key: key.to_string(),
            size: response.content_length.unwrap_or(0),
            last_modified: response.last_modified.map(|t| t.to_string()),
            etag: response.e_tag,
            is_folder: false,
        })
    }
}

// Global R2 client state
pub type R2ClientState = Arc<Mutex<Option<R2Client>>>;

pub fn create_r2_state() -> R2ClientState {
    Arc::new(Mutex::new(None))
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_keep_file_to_folder_conversion() {
        // Simulate the .keep -> folder conversion logic from list_objects
        let keys = vec![
            "notes/todo.md",
            "notes/.keep",
            "folder/.keep",
            ".keep",
            "readme.md",
            "work/project.md",
        ];

        let mut folder_keys = std::collections::HashSet::new();
        let mut files: Vec<&str> = Vec::new();
        let mut folders: Vec<String> = Vec::new();

        for key in keys {
            if key.ends_with("/.keep") {
                let folder_key = key.trim_end_matches(".keep").to_string();
                if !folder_keys.contains(&folder_key) {
                    folder_keys.insert(folder_key.clone());
                    folders.push(folder_key);
                }
            } else if key != ".keep" {
                files.push(key);
            }
        }

        // Files should not contain .keep entries
        assert_eq!(files, vec!["notes/todo.md", "readme.md", "work/project.md"]);
        // Folders should be extracted from .keep files
        assert!(folders.contains(&"notes/".to_string()));
        assert!(folders.contains(&"folder/".to_string()));
    }

    #[test]
    fn test_r2_config_serialization() {
        let config = R2Config {
            account_id: "abc123".to_string(),
            access_key_id: "key123".to_string(),
            secret_access_key: "secret456".to_string(),
            bucket_name: "my-bucket".to_string(),
        };

        let json = serde_json::to_string(&config).unwrap();
        let parsed: R2Config = serde_json::from_str(&json).unwrap();

        assert_eq!(config.account_id, parsed.account_id);
        assert_eq!(config.access_key_id, parsed.access_key_id);
        assert_eq!(config.secret_access_key, parsed.secret_access_key);
        assert_eq!(config.bucket_name, parsed.bucket_name);
    }

    #[test]
    fn test_r2_object_serialization() {
        let obj = R2Object {
            key: "test.md".to_string(),
            size: 1024,
            last_modified: Some("2024-01-15T10:30:00Z".to_string()),
            etag: Some("\"abc123\"".to_string()),
            is_folder: false,
        };

        let json = serde_json::to_string(&obj).unwrap();
        let parsed: R2Object = serde_json::from_str(&json).unwrap();

        assert_eq!(obj.key, parsed.key);
        assert_eq!(obj.size, parsed.size);
        assert_eq!(obj.last_modified, parsed.last_modified);
        assert_eq!(obj.etag, parsed.etag);
        assert_eq!(obj.is_folder, parsed.is_folder);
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

    /// Generate a list of R2 object keys including some .keep files
    fn arb_object_keys() -> impl Strategy<Value = Vec<String>> {
        prop::collection::vec(
            prop_oneof![
                arb_note_key(),
                "[a-z][a-z0-9_-]{0,5}/.keep".prop_map(|s| s),
                Just(".keep".to_string()),
            ],
            0..10
        )
    }

    /// Property 9: List Objects Converts Keep Files to Folders
    ///
    /// For any list of R2 objects that includes `.keep` files, the processed list
    /// should convert them to folder entries and skip root `.keep`.
    ///
    /// **Validates: Requirements 4.1**
    #[test]
    fn prop_list_objects_converts_keep_to_folders() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(keys in arb_object_keys())| {
            // Apply the same processing logic as list_objects
            let mut folder_keys = std::collections::HashSet::new();
            let mut files: Vec<&String> = Vec::new();
            let mut folders: Vec<String> = Vec::new();

            for key in &keys {
                if key.ends_with("/.keep") {
                    let folder_key = key.trim_end_matches(".keep").to_string();
                    if !folder_keys.contains(&folder_key) {
                        folder_keys.insert(folder_key.clone());
                        folders.push(folder_key);
                    }
                } else if key != ".keep" {
                    files.push(key);
                }
            }

            // Verify no .keep files in files result
            for key in &files {
                prop_assert!(!key.ends_with("/.keep"),
                    "Files list should not contain keys ending with /.keep, found: {}", key);
                prop_assert!(*key != ".keep",
                    "Files list should not contain root .keep file");
            }

            // Verify folders are created from .keep files
            for key in &keys {
                if key.ends_with("/.keep") {
                    let expected_folder = key.trim_end_matches(".keep").to_string();
                    prop_assert!(folders.contains(&expected_folder),
                        "Folder {} should be created from .keep file {}", expected_folder, key);
                }
            }
        });
    }

    /// Property: R2Config serialization round-trip
    ///
    /// For any valid R2Config, serializing to JSON then deserializing should
    /// return an equivalent config.
    #[test]
    fn prop_r2_config_serialization_roundtrip() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(
            account_id in "[a-f0-9]{12,32}",
            access_key_id in "[A-Z0-9]{16,24}",
            secret_access_key in "[a-zA-Z0-9+/]{32,64}",
            bucket_name in "[a-z][a-z0-9-]{2,20}"
        )| {
            let original = R2Config {
                account_id,
                access_key_id,
                secret_access_key,
                bucket_name,
            };

            let json = serde_json::to_string(&original).unwrap();
            let parsed: R2Config = serde_json::from_str(&json).unwrap();

            prop_assert_eq!(&original.account_id, &parsed.account_id);
            prop_assert_eq!(&original.access_key_id, &parsed.access_key_id);
            prop_assert_eq!(&original.secret_access_key, &parsed.secret_access_key);
            prop_assert_eq!(&original.bucket_name, &parsed.bucket_name);
        });
    }

    /// Property: R2Object serialization round-trip
    ///
    /// For any valid R2Object, serializing to JSON then deserializing should
    /// return an equivalent object.
    #[test]
    fn prop_r2_object_serialization_roundtrip() {
        let config = ProptestConfig::with_cases(20);
        proptest!(config, |(
            key in arb_note_key(),
            size in 0i64..10_000_000i64,
            has_last_modified in prop::bool::ANY,
            has_etag in prop::bool::ANY,
            is_folder in prop::bool::ANY
        )| {
            let original = R2Object {
                key,
                size,
                last_modified: if has_last_modified {
                    Some("2024-01-15T10:30:00Z".to_string())
                } else {
                    None
                },
                etag: if has_etag {
                    Some(format!("\"{}\"", "abc123"))
                } else {
                    None
                },
                is_folder,
            };

            let json = serde_json::to_string(&original).unwrap();
            let parsed: R2Object = serde_json::from_str(&json).unwrap();

            prop_assert_eq!(&original.key, &parsed.key);
            prop_assert_eq!(original.size, parsed.size);
            prop_assert_eq!(&original.last_modified, &parsed.last_modified);
            prop_assert_eq!(&original.etag, &parsed.etag);
            prop_assert_eq!(original.is_folder, parsed.is_folder);
        });
    }
}

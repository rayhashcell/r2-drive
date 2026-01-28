// R2.NOTES Backend - Tauri Application
//
// This module registers all Tauri commands and manages application state.
// Requirements: 9.1-9.12

pub mod commands;
pub mod crypto;
pub mod keychain;
pub mod r2;
pub mod secure_storage;
pub mod sync;
pub mod vault;

use r2::create_r2_state;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(create_r2_state())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // R2 Configuration (Requirements 9.1-9.4)
            commands::save_r2_config,
            commands::get_r2_config,
            commands::delete_r2_config,
            commands::test_r2_connection,
            commands::connect_r2,
            commands::get_connection_status,
            commands::debug_keychain_state,
            // File Operations (Requirements 9.5-9.9)
            commands::list_notes,
            commands::get_note_content,
            commands::get_file_binary,
            commands::upload_file,
            commands::download_file,
            commands::delete_file,
            commands::save_note,
            commands::delete_note,
            commands::create_folder,
            commands::rename_note,
            // Encryption - Global Password (Requirements 10.1-10.8)
            commands::set_encryption_password,
            commands::get_encryption_password,
            commands::has_encryption_password,
            commands::delete_encryption_password,
            commands::encrypt_note,
            commands::decrypt_note,
            commands::get_decrypted_content,
            commands::decrypt_content_with_password,
            commands::save_encrypted_note,
            // Sync State (Requirements 9.10-9.12)
            commands::get_sync_state,
            commands::save_sync_state,
            commands::sync_now,
            commands::get_sync_settings,
            commands::save_sync_settings,
            // Local Cache
            commands::get_local_note,
            commands::save_local_note,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

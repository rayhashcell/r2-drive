/**
 * Custom hooks for the R2.NOTES application.
 */

export { useTheme } from './useTheme';
export { useDebounce, useDebouncedValue } from './useDebounce';
export { useEditorStats, type EditorStats } from './useEditorStats';
export { useR2Config, type R2Config, type UseR2ConfigReturn } from './useR2Config';
export { useNotes, type R2Object, type UseNotesReturn } from './useNotes';
export { useSync, type SyncSettings, type SyncState, type SyncResult, type UseSyncReturn } from './useSync';
export { useEncryption, type UseEncryptionReturn } from './useEncryption';
export { useAppState, type AppState, type UseAppStateReturn } from './useAppState';

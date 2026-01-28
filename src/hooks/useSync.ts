/**
 * useSync Hook
 * 
 * Provides sync state management and sync operations.
 * Requirements: 9.10, 9.11, 9.12
 */

import { useState, useCallback, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';

export type ConflictResolution = 'AskMe' | 'KeepLocal' | 'KeepRemote' | 'KeepBoth';

export interface SyncSettings {
  auto_upload_on_save: boolean;
  keep_local_backup: boolean;
  conflict_resolution: ConflictResolution;
}

export interface SyncEntry {
  key: string;
  local_etag: string | null;
  remote_etag: string | null;
  last_sync: string | null;
  status: string;
  local_modified: string | null;
}

export interface SyncState {
  entries: Record<string, SyncEntry>;
  last_full_sync: string | null;
}

export interface SyncResult {
  uploaded: string[];
  downloaded: string[];
  deleted_local: string[];
  deleted_remote: string[];
  conflicts: string[];
  errors: string[];
}

export interface UseSyncReturn {
  syncState: SyncState | null;
  syncSettings: SyncSettings | null;
  isLoading: boolean;
  isSyncing: boolean;
  error: string | null;
  lastSyncResult: SyncResult | null;
  getSyncState: () => Promise<void>;
  getSyncSettings: () => Promise<void>;
  saveSyncSettings: (settings: SyncSettings) => Promise<void>;
  syncNow: () => Promise<SyncResult>;
}

const defaultSettings: SyncSettings = {
  auto_upload_on_save: true,
  keep_local_backup: true,
  conflict_resolution: 'AskMe',
};

export function useSync(): UseSyncReturn {
  const [syncState, setSyncState] = useState<SyncState | null>(null);
  const [syncSettings, setSyncSettings] = useState<SyncSettings | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncResult, setLastSyncResult] = useState<SyncResult | null>(null);

  const getSyncState = useCallback(async (): Promise<void> => {
    try {
      setIsLoading(true);
      setError(null);
      const state = await invoke<SyncState>('get_sync_state');
      setSyncState(state);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const getSyncSettings = useCallback(async (): Promise<void> => {
    try {
      setIsLoading(true);
      setError(null);
      const settings = await invoke<SyncSettings>('get_sync_settings');
      setSyncSettings(settings);
    } catch (err) {
      setSyncSettings(defaultSettings);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const saveSyncSettings = useCallback(async (settings: SyncSettings): Promise<void> => {
    try {
      setIsLoading(true);
      setError(null);
      await invoke('save_sync_settings', { settings });
      setSyncSettings(settings);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const syncNow = useCallback(async (): Promise<SyncResult> => {
    try {
      setIsSyncing(true);
      setError(null);
      const result = await invoke<SyncResult>('sync_now');
      setLastSyncResult(result);
      await getSyncState();
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setIsSyncing(false);
    }
  }, [getSyncState]);

  useEffect(() => {
    getSyncSettings();
  }, [getSyncSettings]);

  return {
    syncState,
    syncSettings,
    isLoading,
    isSyncing,
    error,
    lastSyncResult,
    getSyncState,
    getSyncSettings,
    saveSyncSettings,
    syncNow,
  };
}

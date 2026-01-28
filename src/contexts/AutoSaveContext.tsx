/**
 * AutoSaveContext
 *
 * Manages auto-save settings, tracks unsaved files, and provides
 * background auto-save service with configurable intervals.
 */

import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';

// Storage keys
const AUTO_SAVE_STORAGE_KEY = 'auto-save-enabled';
const AUTO_SAVE_INTERVAL_KEY = 'auto-save-interval';

// Auto-save interval options (in milliseconds)
export const AUTO_SAVE_INTERVALS = {
  15000: '15 seconds',
  30000: '30 seconds',
  60000: '1 minute',
  120000: '2 minutes',
  300000: '5 minutes',
} as const;

export type AutoSaveIntervalMs = keyof typeof AUTO_SAVE_INTERVALS;

// Save status for UI display
export type SaveStatus = 'synced' | 'unsaved' | 'saving';

// Get saved setting from localStorage
function getSavedAutoSave(): boolean {
  try {
    const saved = localStorage.getItem(AUTO_SAVE_STORAGE_KEY);
    if (saved !== null) {
      return saved === 'true';
    }
  } catch (e) {
    console.error('[AutoSave] Failed to read setting:', e);
  }
  return true; // Default: auto-save enabled
}

// Get saved interval from localStorage
function getSavedInterval(): AutoSaveIntervalMs {
  try {
    const saved = localStorage.getItem(AUTO_SAVE_INTERVAL_KEY);
    if (saved !== null) {
      const value = parseInt(saved, 10) as AutoSaveIntervalMs;
      if (value in AUTO_SAVE_INTERVALS) {
        return value;
      }
    }
  } catch (e) {
    console.error('[AutoSave] Failed to read interval:', e);
  }
  return 30000; // Default: 30 seconds
}

// Save setting to localStorage
function saveAutoSaveSetting(value: boolean): void {
  try {
    localStorage.setItem(AUTO_SAVE_STORAGE_KEY, value.toString());
  } catch (e) {
    console.error('[AutoSave] Failed to save setting:', e);
  }
}

// Save interval to localStorage
function saveIntervalSetting(value: AutoSaveIntervalMs): void {
  try {
    localStorage.setItem(AUTO_SAVE_INTERVAL_KEY, value.toString());
  } catch (e) {
    console.error('[AutoSave] Failed to save interval:', e);
  }
}

interface AutoSaveContextValue {
  // Whether auto-save is enabled
  autoSaveEnabled: boolean;
  // Toggle auto-save setting
  setAutoSaveEnabled: (enabled: boolean) => void;
  // Auto-save interval in milliseconds
  autoSaveInterval: AutoSaveIntervalMs;
  // Set auto-save interval
  setAutoSaveInterval: (interval: AutoSaveIntervalMs) => void;
  // Current save status for UI
  saveStatus: SaveStatus;
  // Map of unsaved files (key -> content)
  unsavedFiles: Map<string, string>;
  // Mark a file as having unsaved changes
  markUnsaved: (key: string, content: string) => void;
  // Mark a file as saved (remove from unsaved list)
  markSaved: (key: string) => void;
  // Check if a file has unsaved changes
  hasUnsavedChanges: (key: string) => boolean;
  // Get unsaved content for a file
  getUnsavedContent: (key: string) => string | undefined;
  // Get count of unsaved files
  unsavedCount: number;
  // Clear all unsaved files (used when switching auto-save mode)
  clearAllUnsaved: () => void;
  // Trigger manual save of all unsaved files
  saveAllUnsaved: () => Promise<void>;
}

const AutoSaveContext = createContext<AutoSaveContextValue | null>(null);

export function AutoSaveProvider({ children }: { children: ReactNode }) {
  const [autoSaveEnabled, setAutoSaveEnabledState] = useState<boolean>(getSavedAutoSave);
  const [autoSaveInterval, setAutoSaveIntervalState] = useState<AutoSaveIntervalMs>(getSavedInterval);
  const [unsavedFiles, setUnsavedFiles] = useState<Map<string, string>>(new Map());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('synced');
  
  // Ref to track unsaved files for the interval callback
  const unsavedFilesRef = useRef<Map<string, string>>(unsavedFiles);
  useEffect(() => {
    unsavedFilesRef.current = unsavedFiles;
  }, [unsavedFiles]);

  // Toggle auto-save setting
  const setAutoSaveEnabled = useCallback((enabled: boolean) => {
    saveAutoSaveSetting(enabled);
    setAutoSaveEnabledState(enabled);
    // If enabling auto-save, clear unsaved files (they will be saved automatically)
    if (enabled) {
      setUnsavedFiles(new Map());
      setSaveStatus('synced');
    }
  }, []);

  // Set auto-save interval
  const setAutoSaveInterval = useCallback((interval: AutoSaveIntervalMs) => {
    saveIntervalSetting(interval);
    setAutoSaveIntervalState(interval);
  }, []);

  // Mark a file as having unsaved changes
  const markUnsaved = useCallback((key: string, content: string) => {
    setUnsavedFiles(prev => {
      const next = new Map(prev);
      next.set(key, content);
      return next;
    });
    setSaveStatus('unsaved');
  }, []);

  // Mark a file as saved
  const markSaved = useCallback((key: string) => {
    setUnsavedFiles(prev => {
      const next = new Map(prev);
      next.delete(key);
      // Update status based on remaining unsaved files
      if (next.size === 0) {
        setSaveStatus('synced');
      }
      return next;
    });
  }, []);

  // Check if a file has unsaved changes
  const hasUnsavedChanges = useCallback((key: string) => {
    return unsavedFiles.has(key);
  }, [unsavedFiles]);

  // Get unsaved content for a file
  const getUnsavedContent = useCallback((key: string) => {
    return unsavedFiles.get(key);
  }, [unsavedFiles]);

  // Clear all unsaved files
  const clearAllUnsaved = useCallback(() => {
    setUnsavedFiles(new Map());
    setSaveStatus('synced');
  }, []);

  // Save all unsaved files
  const saveAllUnsaved = useCallback(async () => {
    const files = unsavedFilesRef.current;
    if (files.size === 0) return;

    setSaveStatus('saving');
    
    const savePromises = Array.from(files.entries()).map(async ([key, content]) => {
      try {
        await invoke('save_note', { key, content });
        // Remove from unsaved after successful save
        setUnsavedFiles(prev => {
          const next = new Map(prev);
          next.delete(key);
          return next;
        });
        console.log(`[AutoSave] Saved: ${key}`);
      } catch (err) {
        console.error(`[AutoSave] Failed to save ${key}:`, err);
      }
    });

    await Promise.all(savePromises);
    
    // Check if all files were saved
    setUnsavedFiles(prev => {
      if (prev.size === 0) {
        setSaveStatus('synced');
      } else {
        setSaveStatus('unsaved');
      }
      return prev;
    });
  }, []);

  // Background auto-save service
  useEffect(() => {
    if (!autoSaveEnabled) return;

    const intervalId = setInterval(() => {
      const files = unsavedFilesRef.current;
      if (files.size > 0) {
        console.log(`[AutoSave] Auto-saving ${files.size} file(s)...`);
        saveAllUnsaved();
      }
    }, autoSaveInterval);

    return () => clearInterval(intervalId);
  }, [autoSaveEnabled, autoSaveInterval, saveAllUnsaved]);

  // Update status when unsaved files change
  useEffect(() => {
    if (unsavedFiles.size > 0) {
      setSaveStatus('unsaved');
    }
  }, [unsavedFiles.size]);

  const value: AutoSaveContextValue = {
    autoSaveEnabled,
    setAutoSaveEnabled,
    autoSaveInterval,
    setAutoSaveInterval,
    saveStatus,
    unsavedFiles,
    markUnsaved,
    markSaved,
    hasUnsavedChanges,
    getUnsavedContent,
    unsavedCount: unsavedFiles.size,
    clearAllUnsaved,
    saveAllUnsaved,
  };

  return (
    <AutoSaveContext.Provider value={value}>
      {children}
    </AutoSaveContext.Provider>
  );
}

export function useAutoSave(): AutoSaveContextValue {
  const context = useContext(AutoSaveContext);
  if (!context) {
    throw new Error('useAutoSave must be used within AutoSaveProvider');
  }
  return context;
}

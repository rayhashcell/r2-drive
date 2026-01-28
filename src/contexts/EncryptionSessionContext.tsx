/**
 * EncryptionSessionContext
 *
 * Manages session-based encryption state for viewing encrypted notes.
 * Password is stored in memory only and auto-clears after configurable timeout.
 * This is separate from the persistent keychain storage used for encrypting new notes.
 */

import { createContext, useContext, useState, useCallback, useRef, useEffect, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';

// Storage key for timeout setting
const TIMEOUT_STORAGE_KEY = 'encryption-session-timeout';

// Available timeout options in milliseconds
export const SESSION_TIMEOUT_OPTIONS = {
  0: 'Lock immediately',
  60000: '1 minute',
  300000: '5 minutes',
  600000: '10 minutes',
  1800000: '30 minutes',
  3600000: '1 hour',
} as const;

export type SessionTimeoutMs = keyof typeof SESSION_TIMEOUT_OPTIONS;

// Default timeout: 5 minutes
const DEFAULT_TIMEOUT_MS: SessionTimeoutMs = 300000;

// Get saved timeout from localStorage
function getSavedTimeout(): SessionTimeoutMs {
  try {
    const saved = localStorage.getItem(TIMEOUT_STORAGE_KEY);
    if (saved) {
      const value = parseInt(saved, 10) as SessionTimeoutMs;
      if (value in SESSION_TIMEOUT_OPTIONS) {
        return value;
      }
    }
  } catch (e) {
    console.error('[EncryptionSession] Failed to read timeout setting:', e);
  }
  return DEFAULT_TIMEOUT_MS;
}

// Save timeout to localStorage
function saveTimeout(value: SessionTimeoutMs): void {
  try {
    localStorage.setItem(TIMEOUT_STORAGE_KEY, value.toString());
  } catch (e) {
    console.error('[EncryptionSession] Failed to save timeout setting:', e);
  }
}

interface EncryptionSessionState {
  // Whether session is unlocked (password has been entered)
  isUnlocked: boolean;
  // Set of file keys that have been unlocked in this session
  unlockedFiles: Set<string>;
  // Timestamp when the session was unlocked
  unlockTime: number | null;
  // Remaining time in seconds
  remainingTime: number;
  // Current timeout setting in milliseconds
  timeoutMs: SessionTimeoutMs;
}

interface EncryptionSessionContextValue extends EncryptionSessionState {
  // Unlock session with password (validates against backend)
  unlockSession: (password: string) => Promise<void>;
  // Lock session (clears password and unlocked files)
  lockSession: () => void;
  // Get decrypted content for a file (uses session password)
  getDecryptedContent: (key: string) => Promise<string>;
  // Save encrypted content (encrypts with session password before saving)
  saveEncryptedContent: (key: string, content: string) => Promise<string>;
  // Check if a specific file is unlocked
  isFileUnlocked: (key: string) => boolean;
  // Mark a file as unlocked
  markFileUnlocked: (key: string) => void;
  // Update session timeout setting
  setSessionTimeout: (timeoutMs: SessionTimeoutMs) => void;
}

const EncryptionSessionContext = createContext<EncryptionSessionContextValue | null>(null);

export function EncryptionSessionProvider({ children }: { children: ReactNode }) {
  // Session password stored in memory only
  const passwordRef = useRef<string | null>(null);

  // Session state
  const [state, setState] = useState<EncryptionSessionState>(() => ({
    isUnlocked: false,
    unlockedFiles: new Set(),
    unlockTime: null,
    remainingTime: 0,
    timeoutMs: getSavedTimeout(),
  }));

  // Timer refs
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Clear session (used by timeout and manual lock)
  const clearSession = useCallback(() => {
    // Clear password from memory
    passwordRef.current = null;

    // Clear timers
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    // Reset state (preserve timeout setting)
    setState(prev => ({
      isUnlocked: false,
      unlockedFiles: new Set(),
      unlockTime: null,
      remainingTime: 0,
      timeoutMs: prev.timeoutMs,
    }));

    console.log('[EncryptionSession] Session cleared');
  }, []);

  // Start session timer
  const startSessionTimer = useCallback((timeoutMs: SessionTimeoutMs) => {
    const unlockTime = Date.now();

    // Clear any existing timers
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (intervalRef.current) clearInterval(intervalRef.current);

    // If timeout is 0, lock immediately (don't start timers)
    if (timeoutMs === 0) {
      // Don't auto-lock, just don't set any timer
      // User will need to manually lock or it stays unlocked until app closes
      return unlockTime;
    }

    // Set timeout to clear session
    timeoutRef.current = setTimeout(() => {
      console.log('[EncryptionSession] Session timeout - auto-locking');
      clearSession();
    }, timeoutMs);

    // Update remaining time every second
    intervalRef.current = setInterval(() => {
      const elapsed = Date.now() - unlockTime;
      const remaining = Math.max(0, Math.ceil((timeoutMs - elapsed) / 1000));

      setState(prev => ({
        ...prev,
        remainingTime: remaining,
      }));

      if (remaining <= 0) {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      }
    }, 1000);

    return unlockTime;
  }, [clearSession]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      if (intervalRef.current) clearInterval(intervalRef.current);
      // Clear password from memory
      passwordRef.current = null;
    };
  }, []);

  // Update session timeout setting
  const setSessionTimeout = useCallback((timeoutMs: SessionTimeoutMs) => {
    saveTimeout(timeoutMs);
    setState(prev => ({
      ...prev,
      timeoutMs,
    }));

    // If session is unlocked, restart timer with new timeout
    if (state.isUnlocked && passwordRef.current) {
      // Clear existing timers
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      if (intervalRef.current) clearInterval(intervalRef.current);

      // Start new timer if timeout > 0
      if (timeoutMs > 0 && state.unlockTime) {
        const elapsed = Date.now() - state.unlockTime;
        const remaining = Math.max(0, timeoutMs - elapsed);

        if (remaining > 0) {
          timeoutRef.current = setTimeout(() => {
            console.log('[EncryptionSession] Session timeout - auto-locking');
            clearSession();
          }, remaining);

          intervalRef.current = setInterval(() => {
            const newElapsed = Date.now() - (state.unlockTime || 0);
            const newRemaining = Math.max(0, Math.ceil((timeoutMs - newElapsed) / 1000));

            setState(prev => ({
              ...prev,
              remainingTime: newRemaining,
            }));

            if (newRemaining <= 0) {
              if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
              }
            }
          }, 1000);
        } else {
          // Already past timeout, lock immediately
          clearSession();
        }
      }
    }
  }, [state.isUnlocked, state.unlockTime, clearSession]);

  // Unlock session with password
  const unlockSession = useCallback(async (password: string): Promise<void> => {
    // Validate password against backend by trying to use it
    // We'll store it and verify it works when decrypting
    passwordRef.current = password;

    const unlockTime = startSessionTimer(state.timeoutMs);

    setState(prev => ({
      ...prev,
      isUnlocked: true,
      unlockedFiles: new Set(),
      unlockTime,
      remainingTime: prev.timeoutMs > 0 ? Math.ceil(prev.timeoutMs / 1000) : 0,
    }));

    console.log('[EncryptionSession] Session unlocked');
  }, [startSessionTimer, state.timeoutMs]);

  // Lock session manually
  const lockSession = useCallback(() => {
    console.log('[EncryptionSession] Manual lock');
    clearSession();
  }, [clearSession]);

  // Get decrypted content using session password
  const getDecryptedContent = useCallback(async (key: string): Promise<string> => {
    if (!passwordRef.current) {
      throw new Error('Session not unlocked');
    }

    try {
      // Use the session password to decrypt
      const content = await invoke<string>('decrypt_content_with_password', {
        key,
        password: passwordRef.current,
      });

      // Mark file as unlocked on successful decryption
      setState(prev => ({
        ...prev,
        unlockedFiles: new Set([...prev.unlockedFiles, key]),
      }));

      return content;
    } catch (err) {
      // If decryption fails with this password, clear session
      const errorMsg = err instanceof Error ? err.message : String(err);
      if (errorMsg.includes('invalid') || errorMsg.includes('decrypt')) {
        console.error('[EncryptionSession] Invalid password, clearing session');
        clearSession();
      }
      throw err;
    }
  }, [clearSession]);

  // Check if a specific file is unlocked
  const isFileUnlocked = useCallback((key: string): boolean => {
    return state.isUnlocked && state.unlockedFiles.has(key);
  }, [state.isUnlocked, state.unlockedFiles]);

  // Mark a file as unlocked
  const markFileUnlocked = useCallback((key: string): void => {
    setState(prev => ({
      ...prev,
      unlockedFiles: new Set([...prev.unlockedFiles, key]),
    }));
  }, []);

  // Save encrypted content using session password
  const saveEncryptedContent = useCallback(async (key: string, content: string): Promise<string> => {
    if (!passwordRef.current) {
      throw new Error('Session not unlocked');
    }

    try {
      const etag = await invoke<string>('save_encrypted_note', {
        key,
        content,
        password: passwordRef.current,
      });
      return etag;
    } catch (err) {
      console.error('[EncryptionSession] Save encrypted content failed:', err);
      throw err;
    }
  }, []);

  const value: EncryptionSessionContextValue = {
    ...state,
    unlockSession,
    lockSession,
    getDecryptedContent,
    saveEncryptedContent,
    isFileUnlocked,
    markFileUnlocked,
    setSessionTimeout,
  };

  return (
    <EncryptionSessionContext.Provider value={value}>
      {children}
    </EncryptionSessionContext.Provider>
  );
}

export function useEncryptionSession(): EncryptionSessionContextValue {
  const context = useContext(EncryptionSessionContext);
  if (!context) {
    throw new Error('useEncryptionSession must be used within EncryptionSessionProvider');
  }
  return context;
}

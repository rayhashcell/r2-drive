/**
 * useEncryption Hook
 * 
 * Provides note encryption/decryption functionality using a GLOBAL password.
 * All encrypted notes use the same password stored in the system keychain.
 * Requirements: 10.1-10.8
 */

import { useState, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';

export interface UseEncryptionReturn {
  isLoading: boolean;
  error: string | null;
  // Global password management
  setGlobalPassword: (password: string) => Promise<void>;
  getGlobalPassword: () => Promise<string | null>;
  hasGlobalPassword: () => Promise<boolean>;
  deleteGlobalPassword: () => Promise<void>;
  // Note encryption/decryption (uses global password)
  encryptNote: (key: string) => Promise<string>;
  decryptNote: (key: string) => Promise<string>;
  getDecryptedContent: (key: string) => Promise<string>;
}

export function useEncryption(): UseEncryptionReturn {
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // ============ Global Password Management ============

  /**
   * Set the global encryption password
   * This password will be used for ALL encrypted notes
   */
  const setGlobalPassword = useCallback(async (password: string): Promise<void> => {
    try {
      setIsLoading(true);
      setError(null);
      await invoke('set_encryption_password', { password });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Get the global encryption password from keychain
   * Returns null if not set
   */
  const getGlobalPassword = useCallback(async (): Promise<string | null> => {
    try {
      setIsLoading(true);
      setError(null);
      const password = await invoke<string | null>('get_encryption_password');
      return password;
    } catch (err) {
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Check if a global encryption password has been set
   */
  const hasGlobalPassword = useCallback(async (): Promise<boolean> => {
    try {
      setIsLoading(true);
      setError(null);
      const has = await invoke<boolean>('has_encryption_password');
      return has;
    } catch (err) {
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Delete the global encryption password from keychain
   */
  const deleteGlobalPassword = useCallback(async (): Promise<void> => {
    try {
      setIsLoading(true);
      setError(null);
      await invoke('delete_encryption_password');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // ============ Note Encryption/Decryption ============

  /**
   * Encrypt a note using the global password
   * The note will be renamed from .md to .md.enc
   * Requires global password to be set first
   */
  const encryptNote = useCallback(async (key: string): Promise<string> => {
    try {
      setIsLoading(true);
      setError(null);
      const etag = await invoke<string>('encrypt_note', { key });
      return etag;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Decrypt a note using the global password
   * The note will be renamed from .md.enc to .md
   * Requires global password to be set first
   */
  const decryptNote = useCallback(async (key: string): Promise<string> => {
    try {
      setIsLoading(true);
      setError(null);
      const etag = await invoke<string>('decrypt_note', { key });
      return etag;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Get decrypted content of an encrypted note without permanently decrypting it
   * Useful for viewing encrypted notes in the editor
   * Requires global password to be set first
   */
  const getDecryptedContent = useCallback(async (key: string): Promise<string> => {
    try {
      setIsLoading(true);
      setError(null);
      const content = await invoke<string>('get_decrypted_content', { key });
      return content;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  return {
    isLoading,
    error,
    // Global password management
    setGlobalPassword,
    getGlobalPassword,
    hasGlobalPassword,
    deleteGlobalPassword,
    // Note encryption/decryption
    encryptNote,
    decryptNote,
    getDecryptedContent,
  };
}

/**
 * useNotes Hook
 * 
 * Provides note management functionality for the frontend.
 * Handles listing, reading, saving, deleting notes, creating folders,
 * and renaming notes with offline fallback to local cache.
 * 
 * Requirements: 9.5, 9.6, 9.7, 9.8, 9.9
 */

import { useState, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';

/**
 * R2Object interface matching the Rust R2Object struct
 */
export interface R2Object {
  key: string;
  size: number;
  last_modified: string | null;
  etag: string | null;
  is_folder: boolean;
}

export interface UseNotesReturn {
  notes: R2Object[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  listNotes: (silent?: boolean) => Promise<void>;
  getNoteContent: (key: string) => Promise<string>;
  saveNote: (key: string, content: string) => Promise<string>;
  deleteNote: (key: string) => Promise<void>;
  createFolder: (folderPath: string) => Promise<void>;
  renameNote: (oldKey: string, newKey: string) => Promise<void>;
}

export function useNotes(): UseNotesReturn {
  const [notes, setNotes] = useState<R2Object[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(false);

  const listNotes = useCallback(async (silent: boolean = false): Promise<void> => {
    try {
      // Only show full loading state on initial load, otherwise use silent refresh
      if (!hasLoadedOnce && !silent) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setError(null);
      const notesList = await invoke<R2Object[]>('list_notes');
      setNotes(notesList);
      setHasLoadedOnce(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [hasLoadedOnce]);

  const getNoteContent = useCallback(async (key: string): Promise<string> => {
    try {
      setIsLoading(true);
      setError(null);
      const content = await invoke<string>('get_note_content', { key });
      return content;
    } catch (err) {
      // Fallback to local cache
      try {
        const localContent = await invoke<string | null>('get_local_note', { key });
        if (localContent !== null) return localContent;
      } catch { /* ignore */ }
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const saveNote = useCallback(async (key: string, content: string): Promise<string> => {
    try {
      setIsLoading(true);
      setError(null);
      const etag = await invoke<string>('save_note', { key, content });
      return etag;
    } catch (err) {
      try {
        await invoke('save_local_note', { key, content });
        return '';
      } catch {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        throw new Error(msg);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  const deleteNote = useCallback(async (key: string): Promise<void> => {
    try {
      setIsRefreshing(true);
      setError(null);
      await invoke('delete_note', { key });
      setNotes(prev => prev.filter(n => n.key !== key));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const createFolder = useCallback(async (folderPath: string): Promise<void> => {
    try {
      setIsRefreshing(true);
      setError(null);
      const path = folderPath.endsWith('/') ? folderPath : `${folderPath}/`;
      await invoke('create_folder', { folderPath: path });
      await listNotes(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setIsRefreshing(false);
    }
  }, [listNotes]);

  const renameNote = useCallback(async (oldKey: string, newKey: string): Promise<void> => {
    try {
      setIsRefreshing(true);
      setError(null);
      await invoke('rename_note', { oldKey, newKey });
      setNotes(prev => prev.map(n => n.key === oldKey ? { ...n, key: newKey } : n));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  return { notes, isLoading, isRefreshing, error, listNotes, getNoteContent, saveNote, deleteNote, createFolder, renameNote };
}

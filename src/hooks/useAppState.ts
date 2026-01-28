/**
 * useAppState Hook
 * 
 * Manages application initialization state and R2 connection status.
 * Determines whether to show onboarding or main interface.
 * 
 * Requirements: 12.3, 12.4, 12.5, 12.6
 */

import { useState, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';

export type AppState = 
  | 'loading'      // Initial state, checking for credentials
  | 'onboarding'   // No credentials, show setup screen
  | 'connecting'   // Credentials exist, attempting connection
  | 'ready'        // Connected and ready to use
  | 'error';       // Connection failed

export interface UseAppStateReturn {
  appState: AppState;
  error: string | null;
  isConnected: boolean;
  retry: () => Promise<void>;
  reconfigure: () => void;
}

export function useAppState(): UseAppStateReturn {
  const [appState, setAppState] = useState<AppState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  /**
   * Initialize app state by checking for stored credentials
   * and attempting to connect if they exist.
   */
  const initialize = useCallback(async () => {
    setAppState('loading');
    setError(null);
    
    try {
      // Check if R2 credentials exist
      const config = await invoke<{ account_id: string } | null>('get_r2_config');
      
      if (!config) {
        // No credentials - show onboarding
        setAppState('onboarding');
        return;
      }
      
      // Credentials exist - try to connect
      setAppState('connecting');
      
      try {
        await invoke('connect_r2');
        setIsConnected(true);
        setAppState('ready');
      } catch (connectErr) {
        // Connection failed - show error with retry option
        const msg = connectErr instanceof Error ? connectErr.message : String(connectErr);
        setError(msg);
        setAppState('error');
      }
    } catch (err) {
      // Failed to check credentials
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setAppState('error');
    }
  }, []);

  // Initialize on mount
  useEffect(() => {
    initialize();
  }, [initialize]);

  /**
   * Retry connection after error
   */
  const retry = useCallback(async () => {
    await initialize();
  }, [initialize]);

  /**
   * Go back to onboarding to reconfigure
   */
  const reconfigure = useCallback(() => {
    setAppState('onboarding');
    setError(null);
    setIsConnected(false);
  }, []);

  return {
    appState,
    error,
    isConnected,
    retry,
    reconfigure,
  };
}

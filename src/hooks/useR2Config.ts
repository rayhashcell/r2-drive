/**
 * useR2Config Hook
 *
 * Provides R2 configuration management for the frontend.
 * Handles saving, retrieving, and deleting R2 credentials,
 * as well as testing connections and managing connection state.
 *
 * Requirements: 9.1, 9.2, 9.3, 9.4
 */

import { useState, useCallback, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';

/**
 * R2 Configuration interface matching the Rust R2Credentials struct
 */
export interface R2Config {
  account_id: string;
  access_key_id: string;
  secret_access_key: string;
  bucket_name: string;
}

/**
 * Return type for the useR2Config hook
 */
export interface UseR2ConfigReturn {
  /** Current R2 configuration (null if not configured) */
  config: R2Config | null;
  /** Loading state for async operations */
  isLoading: boolean;
  /** Error message from the last operation (null if no error) */
  error: string | null;
  /** Whether the R2 client is currently connected */
  isConnected: boolean;
  /** Save R2 configuration to the keychain */
  saveConfig: (config: R2Config) => Promise<void>;
  /** Delete R2 configuration from the keychain */
  deleteConfig: () => Promise<void>;
  /** Test connection with provided credentials (without saving) */
  testConnection: (config: R2Config) => Promise<boolean>;
  /** Connect to R2 using stored credentials */
  connect: () => Promise<boolean>;
  /** Refresh the connection status */
  refreshStatus: () => Promise<void>;
}

/**
 * Hook for managing R2 cloud storage configuration.
 *
 * Provides functions to:
 * - Save R2 credentials securely to the OS keychain
 * - Retrieve stored credentials
 * - Delete stored credentials
 * - Test connection with provided credentials
 * - Connect to R2 using stored credentials
 * - Check connection status
 *
 * @example
 * ```tsx
 * const { config, isLoading, error, isConnected, saveConfig, testConnection, connect } = useR2Config();
 *
 * // Test connection before saving
 * const isValid = await testConnection(newConfig);
 * if (isValid) {
 *   await saveConfig(newConfig);
 *   await connect();
 * }
 * ```
 */
export function useR2Config(): UseR2ConfigReturn {
  const [config, setConfig] = useState<R2Config | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);

  /**
   * Fetch the current R2 configuration from the keychain
   * Requirement 9.2: get_r2_config retrieves stored credentials
   */
  const fetchConfig = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const storedConfig = await invoke<R2Config | null>('get_r2_config');
      setConfig(storedConfig);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(errorMessage);
      setConfig(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Fetch the current connection status
   * Requirement 9.4: get_connection_status returns connection state
   */
  const fetchConnectionStatus = useCallback(async () => {
    try {
      const status = await invoke<boolean>('get_connection_status');
      setIsConnected(status);
    } catch (err) {
      // If we can't get status, assume disconnected
      setIsConnected(false);
    }
  }, []);

  /**
   * Refresh both config and connection status
   */
  const refreshStatus = useCallback(async () => {
    await Promise.all([fetchConfig(), fetchConnectionStatus()]);
  }, [fetchConfig, fetchConnectionStatus]);

  /**
   * Save R2 configuration to the keychain
   * Requirement 9.1: save_r2_config accepts credentials and stores them
   */
  const saveConfig = useCallback(async (newConfig: R2Config): Promise<void> => {
    try {
      setIsLoading(true);
      setError(null);

      await invoke('save_r2_config', {
        accountId: newConfig.account_id,
        accessKeyId: newConfig.access_key_id,
        secretAccessKey: newConfig.secret_access_key,
        bucketName: newConfig.bucket_name,
      });

      setConfig(newConfig);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(errorMessage);
      throw new Error(errorMessage);
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Delete R2 configuration from the keychain
   * Requirement 3.3: delete_r2_config removes credentials from keychain
   */
  const deleteConfig = useCallback(async (): Promise<void> => {
    try {
      setIsLoading(true);
      setError(null);

      await invoke('delete_r2_config');

      setConfig(null);
      setIsConnected(false);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(errorMessage);
      throw new Error(errorMessage);
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Test connection with provided credentials (without saving)
   * Requirement 9.3: test_r2_connection tests connectivity with provided credentials
   */
  const testConnection = useCallback(async (testConfig: R2Config): Promise<boolean> => {
    try {
      setIsLoading(true);
      setError(null);

      const result = await invoke<boolean>('test_r2_connection', {
        accountId: testConfig.account_id,
        accessKeyId: testConfig.access_key_id,
        secretAccessKey: testConfig.secret_access_key,
        bucketName: testConfig.bucket_name,
      });

      return result;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(errorMessage);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Connect to R2 using stored credentials
   * Requirement 9.4: connect_r2 establishes a connection using stored credentials
   */
  const connect = useCallback(async (): Promise<boolean> => {
    try {
      setIsLoading(true);
      setError(null);

      const result = await invoke<boolean>('connect_r2');

      setIsConnected(result);
      return result;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(errorMessage);
      setIsConnected(false);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Load initial config and connection status on mount
  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  return {
    config,
    isLoading,
    error,
    isConnected,
    saveConfig,
    deleteConfig,
    testConnection,
    connect,
    refreshStatus,
  };
}

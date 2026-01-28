import { useEffect, useRef, useCallback, useState } from 'react';

/**
 * Custom hook for debouncing a callback function.
 * Useful for auto-save functionality where we want to delay execution
 * until the user stops typing.
 * 
 * @param callback - The function to debounce
 * @param delay - Delay in milliseconds (default: 100ms for responsive feedback)
 * @returns A debounced version of the callback
 * 
 * Requirements: 1.7 - Update preview within 100ms for responsive feedback
 */
export function useDebounce<T extends (...args: never[]) => unknown>(
  callback: T,
  delay: number = 100
): (...args: Parameters<T>) => void {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbackRef = useRef(callback);

  // Update callback ref when callback changes
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const debouncedCallback = useCallback(
    (...args: Parameters<T>) => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      timeoutRef.current = setTimeout(() => {
        callbackRef.current(...args);
      }, delay);
    },
    [delay]
  );

  return debouncedCallback;
}

/**
 * Hook that returns a debounced value.
 * The value will only update after the specified delay has passed
 * without any new values being set.
 * 
 * @param value - The value to debounce
 * @param delay - Delay in milliseconds
 * @returns The debounced value
 */
export function useDebouncedValue<T>(value: T, delay: number = 100): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(timer);
    };
  }, [value, delay]);

  return debouncedValue;
}

export default useDebounce;

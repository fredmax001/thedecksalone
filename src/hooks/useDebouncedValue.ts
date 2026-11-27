import { useState, useEffect } from 'react';

/**
 * Debounces a rapidly changing value (e.g. search input, location search, or range slider)
 * by `delayMs` (defaults to 300ms, within the 250–350ms window).
 */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [value, delayMs]);

  return debounced;
}

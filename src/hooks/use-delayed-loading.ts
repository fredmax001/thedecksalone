import { useEffect, useState } from 'react';

/**
 * Returns true while `isLoading` is active. Defaults to immediate (0ms) so
 * skeleton loaders render without a blank-screen gap; pass a positive `delay`
 * if a specific screen wants to defer skeleton display.
 */
export function useDelayedLoading(isLoading: boolean, delay = 0): boolean {
  const [show, setShow] = useState(delay <= 0);

  useEffect(() => {
    if (!isLoading) {
      setShow(false);
      return;
    }
    if (delay <= 0) {
      setShow(true);
      return;
    }
    const t = setTimeout(() => setShow(true), delay);
    return () => clearTimeout(t);
  }, [isLoading, delay]);

  if (delay <= 0) return isLoading;
  return isLoading && show;
}

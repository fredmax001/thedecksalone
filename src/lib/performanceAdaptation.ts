/**
 * Client-Side Performance Adaptation & Device Targeting
 * 
 * Inspects Network Information API (navigator.connection) and Hardware Concurrency / Device Memory
 * to dynamically adapt GPU rendering load, disabling heavy multi-pass blur shaders and ambient animations
 * on constrained connections (slow-2g, 2g, 3g) or low-spec mobile processors.
 */

interface NetworkInformation extends EventTarget {
  effectiveType?: 'slow-2g' | '2g' | '3g' | '4g';
  saveData?: boolean;
  downlink?: number;
  rtt?: number;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
}

function getNetworkConnection(): NetworkInformation | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (
    (navigator as any).connection ||
    (navigator as any).mozConnection ||
    (navigator as any).webkitConnection
  );
}

export function isConstrainedNetwork(): boolean {
  const conn = getNetworkConnection();
  if (!conn) return false;

  // Data saver enabled by user
  if (conn.saveData) return true;

  // 2G, Slow 2G, or 3G
  if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g' || conn.effectiveType === '3g') {
    return true;
  }

  // High round-trip latency (> 500ms) or extremely low bandwidth (< 1 Mbps)
  if (typeof conn.rtt === 'number' && conn.rtt > 500) return true;
  if (typeof conn.downlink === 'number' && conn.downlink < 1) return true;

  return false;
}

export function isLowPowerDevice(): boolean {
  if (typeof navigator === 'undefined') return false;

  // Mid-range or budget mobile processors (4 or fewer logical cores)
  const cores = navigator.hardwareConcurrency;
  if (typeof cores === 'number' && cores > 0 && cores <= 4) {
    return true;
  }

  // Constrained device RAM (4GB or less)
  const memory = (navigator as any).deviceMemory;
  if (typeof memory === 'number' && memory <= 4) {
    return true;
  }

  return false;
}

export function applyPerformanceAdaptation(): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  const constrained = isConstrainedNetwork();
  const lowPower = isLowPowerDevice();

  if (constrained) {
    root.setAttribute('data-network-constrained', 'true');
  } else {
    root.removeAttribute('data-network-constrained');
  }

  if (lowPower) {
    root.setAttribute('data-low-power', 'true');
  } else {
    root.removeAttribute('data-low-power');
  }
}

export function initPerformanceAdaptation(): () => void {
  applyPerformanceAdaptation();

  const conn = getNetworkConnection();
  if (conn && typeof conn.addEventListener === 'function') {
    const handleChange = () => {
      applyPerformanceAdaptation();
    };
    conn.addEventListener('change', handleChange);
    return () => {
      conn.removeEventListener('change', handleChange);
    };
  }

  return () => {};
}

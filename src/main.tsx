import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import './index.css';
import App from './App.tsx';
import { queryClient } from '@/lib/queryClient';
import { setupQueryPersistence } from '@/lib/queryPersistence';
import { initOfflineQueue } from '@/lib/offline-queue';
import { initPerformanceAdaptation } from '@/lib/performanceAdaptation';
import { initKeyboardManager } from '@/lib/keyboardManager';
import { useAuthStore } from '@/stores/authStore';
import { ErrorBoundary } from 'react-error-boundary';
import { GlobalErrorFallback } from '@/components/GlobalErrorFallback';

import { isCapacitorNative } from '@/lib/api';

// Only register PWA service worker on web/browser after initial load — NOT inside native Capacitor app
const isNativeApp = isCapacitorNative();

const CURRENT_BUILD_VERSION = '2026.11.27.v1';
if (import.meta.env?.VITE_PUBLIC_URL) {
  (globalThis as unknown as { __DECK_PUBLIC_URL__?: string }).__DECK_PUBLIC_URL__ =
    import.meta.env.VITE_PUBLIC_URL;
}
if (typeof window !== 'undefined') {
  try {
    const cachedVer = localStorage.getItem('ds_app_build_version');
    if (cachedVer !== CURRENT_BUILD_VERSION) {
      localStorage.setItem('ds_app_build_version', CURRENT_BUILD_VERSION);
      if ('caches' in window) {
        caches.keys().then((keys) => {
          for (const key of keys) {
            if (!key.includes('uploads')) {
              caches.delete(key).catch(() => {});
            }
          }
        }).catch(() => {});
      }
    }
  } catch {}
}

if (isNativeApp && typeof window !== 'undefined') {
  // Actively unregister any legacy Service Workers & clear Workbox caches on native iOS/Android
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        for (const registration of registrations) {
          registration.unregister().catch(() => {});
        }
      })
      .catch(() => {});
  }
  if ('caches' in window) {
    caches
      .keys()
      .then((keys) => {
        for (const key of keys) {
          caches.delete(key).catch(() => {});
        }
      })
      .catch(() => {});
  }
} else if (!isNativeApp && typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    import('virtual:pwa-register')
      .then(({ registerSW }) => {
        const updateSW = registerSW({
          immediate: true,
          onNeedRefresh() {
            // Automatically refresh with fresh assets when a new build is deployed
            updateSW(true);
          },
          onOfflineReady() {},
        });
      })
      .catch(() => {});
  });
}

// Restore the allowlisted public query cache from disk before first render,
// wrapped defensively so storage/privacy errors never prevent root mount.
try {
  setupQueryPersistence();
} catch (err) {
  console.warn('[main] setupQueryPersistence failed:', err);
}

try {
  initPerformanceAdaptation();
} catch (err) {
  console.warn('[main] performance adaptation init failed:', err);
}

try {
  initKeyboardManager();
} catch (err) {
  console.warn('[main] keyboard manager init failed:', err);
}

try {
  initOfflineQueue();
} catch (err) {
  console.warn('[main] initOfflineQueue failed:', err);
}

try {
  useAuthStore.getState().init();
} catch (err) {
  console.warn('[main] authStore init failed:', err);
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary FallbackComponent={GlobalErrorFallback} onReset={() => (window.location.href = '/')}>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

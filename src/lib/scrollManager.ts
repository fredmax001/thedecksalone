import { useEffect, useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { resetKeyboardViewportState } from '@/lib/keyboardManager';

/**
 * Synchronously and deterministically resets the active scroll position to (0, 0)
 * across window, documentElement, body, and any registered nested scroll containers.
 *
 * Uses `behavior: 'instant'` so CSS smooth-scrolling never delays or stalls a
 * route transition on iOS WKWebView / Safari / Android WebView.
 */
export function scrollToPageTop(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  try {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  } catch {
    window.scrollTo(0, 0);
  }

  document.documentElement.scrollTop = 0;
  document.documentElement.scrollLeft = 0;
  if (document.body) {
    document.body.scrollTop = 0;
    document.body.scrollLeft = 0;
  }

  // Also reset any explicit page-level scroll containers
  const scrollContainers = document.querySelectorAll<HTMLElement>('[data-scroll-container="page"]');
  scrollContainers.forEach((el) => {
    el.scrollTop = 0;
    el.scrollLeft = 0;
  });
}

/**
 * Clamps scrollY inside the current document bounds.
 * Fixes iOS WKWebView / Safari bug where closing the virtual keyboard or
 * shrinking dynamic page height leaves the viewport shifted upward with
 * empty black space at the bottom.
 */
export function clampViewportScroll(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const docHeight = Math.max(
    document.documentElement.scrollHeight,
    document.body?.scrollHeight || 0
  );
  const viewportHeight = window.visualViewport?.height || window.innerHeight;
  const maxScrollY = Math.max(0, docHeight - viewportHeight);
  if (window.scrollY > maxScrollY || window.scrollY < 0) {
    const clamped = Math.max(0, Math.min(window.scrollY, maxScrollY));
    try {
      window.scrollTo({ top: clamped, left: 0, behavior: 'instant' as ScrollBehavior });
    } catch {
      window.scrollTo(0, clamped);
    }
  }
}

/**
 * Hook to sync the rendered height of an active top header element into
 * the `--app-header-height` CSS custom property so sticky sub-headers
 * sit flush underneath the navbar across iOS Dynamic Island, Android
 * status bars, and desktop viewports.
 */
export function useSyncAppHeaderHeight(headerRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const root = document.documentElement;

    const update = () => {
      const el = headerRef.current;
      if (!el) return;
      // On mobile (< 768px) the top header scrolls naturally out of view, so sticky
      // sub-headers should align to the safe-area top instead of leaving a dead gap.
      if (window.innerWidth < 768) {
        root.style.setProperty('--app-header-height', '0px');
        return;
      }
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) {
        root.style.setProperty('--app-header-height', `${h}px`);
      }
    };

    update();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && headerRef.current) {
      ro = new ResizeObserver(update);
      ro.observe(headerRef.current);
    }
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);

    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      root.style.removeProperty('--app-header-height');
    };
  }, [headerRef]);
}

/**
 * Global navigation scroll & viewport stabilizer mounted once inside <BrowserRouter>.
 *
 * Handles ALL routes (public, DJ dashboard, user dashboard, moderator, admin, auth, onboarding):
 * 1. Disables browser native `history.scrollRestoration` so iOS/Android never snap back to stale offsets.
 * 2. Blurs lingering inputs and clears stuck keyboard viewport offsets on route transitions.
 * 3. Synchronously resets scroll to top before paint (`useLayoutEffect`) AND re-verifies on the
 *    next animation frame (catching React.lazy / Suspense chunks that finish mounting a frame later).
 * 4. Honors intentional `#hash` targets and explicit `location.state.preserveScroll`.
 */
export function GlobalScrollManager() {
  const location = useLocation();

  // Disable browser auto scroll restoration once globally
  useEffect(() => {
    if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
      try {
        window.history.scrollRestoration = 'manual';
      } catch {
        // ignore in restricted environments
      }
    }
  }, []);

  useLayoutEffect(() => {
    const state = (location.state as { preserveScroll?: boolean } | null) || null;

    // Always clear stuck keyboard/focus state when switching routes
    resetKeyboardViewportState();

    if (state?.preserveScroll) {
      return;
    }

    if (location.hash) {
      const targetId = location.hash.replace(/^#/, '');
      const targetEl = targetId ? document.getElementById(targetId) : null;
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'auto', block: 'start' });
        return;
      }
    }

    // Immediate pre-paint reset
    scrollToPageTop();

    // Post-paint + lazy-Suspense verification pass
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      if (!location.hash) {
        scrollToPageTop();
      }
      raf2 = window.requestAnimationFrame(() => {
        if (!location.hash) {
          clampViewportScroll();
        }
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [location.pathname, location.hash, location.key]);

  return null;
}

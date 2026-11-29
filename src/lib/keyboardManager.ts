/**
 * Global Keyboard & Viewport Manager
 *
 * Tracks visualViewport changes on iOS Safari, Android Chrome (interactive-widget=resizes-content),
 * and Capacitor native keyboard events.
 * Dynamically toggles `data-keyboard-open="true"` & `data-input-focused="true"` on <html>,
 * sets `--keyboard-height` & `--keyboard-offset`, hides obstructive floating navigation,
 * and smoothly centers focused text inputs without fighting manual user scrolling.
 */

import { useState, useEffect } from 'react';

let isInitialized = false;

/**
 * Snaps iOS WKWebView / mobile Safari scroll back inside valid document bounds
 * when the virtual keyboard dismisses or a route changes, preventing the entire
 * page from staying shifted upwards with empty space at the bottom.
 */
function snapViewportIntoBounds(): void {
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
 * Clears stuck keyboard/focus state on route transitions so an open keyboard
 * from a previous page never shifts or hides navigation on the destination route.
 */
export function resetKeyboardViewportState(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const root = document.documentElement;
  const active = document.activeElement as HTMLElement | null;
  if (active && isTextEntryElement(active) && typeof active.blur === 'function') {
    try {
      active.blur();
    } catch {
      // ignore
    }
  }
  root.removeAttribute('data-keyboard-open');
  root.removeAttribute('data-input-focused');
  root.style.setProperty('--keyboard-height', '0px');
  root.style.setProperty('--keyboard-offset', '0px');
}

const NON_KEYBOARD_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'file',
  'button',
  'submit',
  'reset',
  'image',
  'range',
  'color',
  'hidden',
]);

function isTextEntryElement(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') {
    const ta = el as HTMLTextAreaElement;
    return !ta.readOnly && !ta.disabled;
  }
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement;
    if (input.readOnly || input.disabled) return false;
    const type = (input.type || 'text').toLowerCase();
    return !NON_KEYBOARD_INPUT_TYPES.has(type);
  }
  return false;
}

export function initKeyboardManager(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }
  if (isInitialized) return () => {};
  isInitialized = true;

  const root = document.documentElement;
  let activeElement: HTMLElement | null = null;
  let scrollTimeout: ReturnType<typeof setTimeout> | null = null;
  let blurTimeout: ReturnType<typeof setTimeout> | null = null;
  let baselineHeight = window.innerHeight;
  let baselineWidth = window.innerWidth;
  let wasKeyboardOpen = false;
  let nativeKeyboardOpen = false;

  const scheduleCenterActive = (delayMs: number) => {
    if (!activeElement || typeof activeElement.scrollIntoView !== 'function') return;
    if (scrollTimeout) clearTimeout(scrollTimeout);
    const target = activeElement;
    scrollTimeout = setTimeout(() => {
      // Only scroll if still focused
      if (document.activeElement === target) {
        target.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      }
    }, delayMs);
  };

  const updateViewportState = () => {
    const isMobile = window.innerWidth < 768;

    // Reset baseline if orientation changed or no keyboard/input is active and height grew
    if (window.innerWidth !== baselineWidth) {
      baselineWidth = window.innerWidth;
      baselineHeight = window.innerHeight;
    } else if (!activeElement && !nativeKeyboardOpen) {
      baselineHeight = Math.max(baselineHeight, window.innerHeight);
    }

    const vv = window.visualViewport;
    const vvHeight = vv ? vv.height : window.innerHeight;
    const vvOffsetTop = vv ? vv.offsetTop || 0 : 0;

    // Non-zero on iOS Safari (overlay keyboard); ~0 on Android with interactive-widget=resizes-content
    const layoutDiff = Math.max(0, window.innerHeight - vvHeight);
    // Non-zero on BOTH iOS Safari and Android Chrome resizes-content
    const baselineDiff = Math.max(0, baselineHeight - vvHeight);

    const isKeyboardActive =
      isMobile &&
      (nativeKeyboardOpen ||
        layoutDiff > 120 ||
        (activeElement !== null && baselineDiff > 120));

    if (isKeyboardActive) {
      root.setAttribute('data-keyboard-open', 'true');
      const kbHeight = Math.round(Math.max(layoutDiff, baselineDiff));
      const kbOffset = nativeKeyboardOpen ? 0 : Math.round(Math.max(0, layoutDiff - vvOffsetTop));
      root.style.setProperty('--keyboard-height', `${kbHeight}px`);
      root.style.setProperty('--keyboard-offset', `${kbOffset}px`);

      if (!wasKeyboardOpen) {
        scheduleCenterActive(120);
      }
      wasKeyboardOpen = true;
    } else {
      root.removeAttribute('data-keyboard-open');
      root.style.setProperty('--keyboard-height', '0px');
      root.style.setProperty('--keyboard-offset', '0px');
      wasKeyboardOpen = false;
    }
  };

  const handleFocusIn = (e: FocusEvent) => {
    const target = e.target as HTMLElement | null;
    if (!isTextEntryElement(target)) {
      return;
    }

    if (blurTimeout) {
      clearTimeout(blurTimeout);
      blurTimeout = null;
    }

    activeElement = target;
    if (window.innerWidth < 768) {
      root.setAttribute('data-input-focused', 'true');
      scheduleCenterActive(180);
    }
  };

  const handleFocusOut = () => {
    if (blurTimeout) clearTimeout(blurTimeout);
    blurTimeout = setTimeout(() => {
      const currentActive = document.activeElement as HTMLElement | null;
      if (!isTextEntryElement(currentActive)) {
        activeElement = null;
        root.removeAttribute('data-input-focused');
        updateViewportState();
        setTimeout(snapViewportIntoBounds, 60);
      }
    }, 150);
  };

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateViewportState);
  }
  window.addEventListener('resize', updateViewportState);
  document.addEventListener('focusin', handleFocusIn);
  document.addEventListener('focusout', handleFocusOut);

  // Native Capacitor Keyboard listeners (if available; addListener returns Promise<PluginListenerHandle> in Cap v8)
  const capacitorHandles: Array<{ remove: () => Promise<void> | void }> = [];
  let disposed = false;
  try {
    const capacitorGlobal = (window as any).Capacitor;
    if (capacitorGlobal?.isPluginAvailable?.('Keyboard')) {
      const Keyboard = capacitorGlobal.Plugins?.Keyboard;
      if (Keyboard && typeof Keyboard.addListener === 'function') {
        const registerCap = (
          eventName: string,
          handler: (info: { keyboardHeight?: number }) => void
        ) => {
          Promise.resolve(Keyboard.addListener(eventName, handler))
            .then((handle) => {
              if (disposed) {
                handle?.remove?.();
              } else if (handle) {
                capacitorHandles.push(handle);
              }
            })
            .catch(() => {});
        };

        registerCap('keyboardWillShow', (info) => {
          nativeKeyboardOpen = true;
          root.setAttribute('data-keyboard-open', 'true');
          root.style.setProperty('--keyboard-height', `${Math.round(info?.keyboardHeight || 280)}px`);
          // Capacitor Keyboard config uses resize: 'body', so fixed elements already sit above keyboard
          root.style.setProperty('--keyboard-offset', '0px');
          if (!wasKeyboardOpen) {
            scheduleCenterActive(80);
          }
          wasKeyboardOpen = true;
        });

        registerCap('keyboardWillHide', () => {
          nativeKeyboardOpen = false;
          wasKeyboardOpen = false;
          root.removeAttribute('data-keyboard-open');
          root.removeAttribute('data-input-focused');
          root.style.setProperty('--keyboard-height', '0px');
          root.style.setProperty('--keyboard-offset', '0px');
          setTimeout(snapViewportIntoBounds, 60);
        });

        registerCap('keyboardDidHide', () => {
          nativeKeyboardOpen = false;
          wasKeyboardOpen = false;
          root.removeAttribute('data-keyboard-open');
          root.removeAttribute('data-input-focused');
          root.style.setProperty('--keyboard-height', '0px');
          root.style.setProperty('--keyboard-offset', '0px');
          snapViewportIntoBounds();
        });
      }
    }
  } catch {
    // Web / PWA fallback active
  }

  updateViewportState();

  return () => {
    disposed = true;
    isInitialized = false;
    if (window.visualViewport) {
      window.visualViewport.removeEventListener('resize', updateViewportState);
    }
    window.removeEventListener('resize', updateViewportState);
    document.removeEventListener('focusin', handleFocusIn);
    document.removeEventListener('focusout', handleFocusOut);
    if (scrollTimeout) clearTimeout(scrollTimeout);
    if (blurTimeout) clearTimeout(blurTimeout);
    capacitorHandles.forEach((handle) => {
      try {
        handle.remove();
      } catch {}
    });
  };
}

export function useKeyboardStatus() {
  const [isOpen, setIsOpen] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleUpdate = () => {
      const isKeyboard = document.documentElement.hasAttribute('data-keyboard-open');
      setIsOpen(isKeyboard);
      const h = parseInt(document.documentElement.style.getPropertyValue('--keyboard-height') || '0', 10);
      setKeyboardHeight(Number.isFinite(h) ? h : 0);
    };

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.attributeName === 'data-keyboard-open' || m.attributeName === 'style') {
          handleUpdate();
        }
      }
    });

    observer.observe(document.documentElement, { attributes: true });
    handleUpdate();

    return () => observer.disconnect();
  }, []);

  return { isKeyboardOpen: isOpen, keyboardHeight };
}

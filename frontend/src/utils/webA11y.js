import { Platform } from 'react-native';

/**
 * Blur the focused DOM node before React Navigation / RN Modal sets aria-hidden
 * on an ancestor (avoids the "Blocked aria-hidden…" console warning on web).
 */
export function blurActiveWebElement() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  try {
    const el = document.activeElement;
    if (el && el !== document.body && typeof el.blur === 'function') {
      el.blur();
    }
  } catch {
    /* ignore */
  }
}

/**
 * When RN Web / React Navigation sets aria-hidden on a screen that still holds
 * focus, blur immediately so assistive tech is not blocked.
 */
export function installWebA11yGuards() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (typeof window !== 'undefined' && window.__gendaA11yGuards) return;
  if (typeof window !== 'undefined') window.__gendaA11yGuards = true;

  const fixIfHiddenFocus = (node) => {
    try {
      if (!node || node.getAttribute?.('aria-hidden') !== 'true') return;
      const active = document.activeElement;
      if (active && node.contains(active) && typeof active.blur === 'function') {
        active.blur();
      }
    } catch {
      /* ignore */
    }
  };

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes' && m.attributeName === 'aria-hidden') {
        fixIfHiddenFocus(m.target);
      }
    }
  });

  const start = () => {
    if (!document.body) return;
    observer.observe(document.body, {
      attributes: true,
      subtree: true,
      attributeFilter: ['aria-hidden'],
    });
  };

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}

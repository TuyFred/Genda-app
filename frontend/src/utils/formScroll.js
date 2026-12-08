import { Dimensions, Platform, UIManager, findNodeHandle } from 'react-native';

function scrollWebField(scroll, field, topGap) {
  try {
    // RN-web View refs are often the DOM node (or expose one).
    const candidates = [
      field,
      field?.scrollIntoView ? field : null,
      field?._node,
      field?.getNode?.(),
      field?.firstChild,
    ].filter(Boolean);

    for (const el of candidates) {
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'center', behavior: 'smooth', inline: 'nearest' });
        return true;
      }
    }

    // Fallback: nudge ScrollView toward top of form
    if (scroll && typeof scroll.scrollTo === 'function') {
      scroll.scrollTo({ y: Math.max(0, topGap), animated: true });
      return true;
    }
  } catch {
    /* ignore web scroll failures */
  }
  return false;
}

/**
 * Keep the focused field in the upper visible area above the keyboard.
 * Web-safe: never calls findNodeHandle on web (unsupported).
 */
export function scrollInputIntoView(scrollRef, fieldRef, opts = {}) {
  const scroll = scrollRef?.current;
  const field = fieldRef?.current;
  if (!scroll || !field) return;

  const {
    topGap = 28,
    keyboardHeight = 0,
    aboveKeyboard = 140,
  } = typeof opts === 'number' ? { topGap: opts } : opts;

  const run = () => {
    if (Platform.OS === 'web') {
      scrollWebField(scroll, field, topGap);
      return;
    }

    const winH = Dimensions.get('window').height;
    const visibleH = Math.max(220, winH - Math.max(0, keyboardHeight));
    const targetFromTop = Math.min(topGap, Math.max(16, visibleH * 0.12));
    const keyboardClearance = Math.max(aboveKeyboard, Math.round(keyboardHeight * 0.35));

    try {
      if (typeof scroll.scrollResponderScrollNativeHandleToKeyboard === 'function') {
        const node = findNodeHandle(field);
        if (node) {
          scroll.scrollResponderScrollNativeHandleToKeyboard(node, keyboardClearance, true);
          return;
        }
      }
    } catch {
      /* measureLayout fallback */
    }

    let scrollNode;
    let fieldNode;
    try {
      scrollNode = findNodeHandle(scroll);
      fieldNode = findNodeHandle(field);
    } catch {
      return;
    }
    if (!scrollNode || !fieldNode) return;

    UIManager.measureInWindow(fieldNode, (_fx, fy, _fw, fh) => {
      const fieldBottom = fy + fh;
      const visibleBottom = winH - Math.max(0, keyboardHeight) - 24;
      const tooLow = fieldBottom > visibleBottom - 8;
      const tooHigh = fy < targetFromTop;
      if (!tooLow && !tooHigh) return;

      UIManager.measureLayout(
        fieldNode,
        scrollNode,
        () => {},
        (_x, y) => {
          scroll.scrollTo({ y: Math.max(0, y - targetFromTop), animated: true });
        }
      );
    });
  };

  const delays = Platform.OS === 'ios' ? [30, 140, 280, 420] : [60, 180, 320, 500];
  delays.forEach((ms) => setTimeout(run, ms));
}

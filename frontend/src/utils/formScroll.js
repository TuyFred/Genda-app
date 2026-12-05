import { findNodeHandle, UIManager } from 'react-native';

/**
 * Keep the focused field visible above the keyboard inside a ScrollView.
 */
export function scrollInputIntoView(scrollRef, fieldRef, pad = 20) {
  const scroll = scrollRef?.current;
  const field = fieldRef?.current;
  if (!scroll || !field) return;

  const run = () => {
    const scrollNode = findNodeHandle(scroll);
    const fieldNode = findNodeHandle(field);
    if (!scrollNode || !fieldNode) return;
    UIManager.measureLayout(
      fieldNode,
      scrollNode,
      () => {},
      (_x, y) => {
        scroll.scrollTo({ y: Math.max(0, y - pad), animated: true });
      }
    );
  };

  // Wait a beat so the keyboard has started opening.
  setTimeout(run, 80);
  setTimeout(run, 280);
}

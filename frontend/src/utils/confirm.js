import { Alert, Platform } from 'react-native';

/** Clear yes/no dialog. Resolves true only when the confirm button is pressed. */
export function confirmAction({ title, message, confirmLabel, cancelLabel, destructive = true }) {
  return new Promise((resolve) => {
    // RN Alert is unreliable on web — use the browser confirm dialog.
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const ok = window.confirm(`${title || ''}\n\n${message || ''}`.trim());
      resolve(!!ok);
      return;
    }

    Alert.alert(
      title,
      message,
      [
        { text: cancelLabel || 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        {
          text: confirmLabel || 'Confirm',
          style: destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}

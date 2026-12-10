import 'react-native-gesture-handler';
import { registerRootComponent } from 'expo';

import './src/tasks/riderLocationTask';
import App from './App';

// Soften uncaught JS errors so production APKs show a recoverable state
// instead of immediately force-closing on some Android devices.
try {
  const ErrorUtils = global.ErrorUtils;
  if (ErrorUtils?.getGlobalHandler && ErrorUtils?.setGlobalHandler) {
    const prev = ErrorUtils.getGlobalHandler();
    ErrorUtils.setGlobalHandler((error, isFatal) => {
      if (typeof console !== 'undefined') {
        console.warn('[GENDA] uncaught', isFatal, error?.message || error);
      }
      // In release builds, avoid force-closing — ErrorBoundary recovers the UI.
      const isRelease =
        (typeof __DEV__ !== 'undefined' && !__DEV__) ||
        (typeof process !== 'undefined' && process.env?.NODE_ENV === 'production');
      if (isRelease && isFatal) return;
      if (typeof prev === 'function') prev(error, isFatal);
    });
  }
} catch {
  /* ignore */
}

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);

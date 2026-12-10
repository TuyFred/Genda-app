import React, { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { LanguageProvider, useLanguage } from './src/context/LanguageContext';
import { RideEventProvider } from './src/context/RideEventContext';
import { ToastProvider } from './src/context/ToastContext';
import RootNavigator from './src/navigation/RootNavigator';
import RiderLocationTracker from './src/components/RiderLocationTracker';
import RideSocketListener from './src/components/RideSocketListener';
import WelcomeModal from './src/components/WelcomeModal';
import ErrorBoundary from './src/components/ErrorBoundary';
import { Colors } from './src/constants/brand';
import { injectWebStyles } from './src/web/injectWebStyles';
import { applyTextScaling } from './src/utils/textScale';
import { installWebA11yGuards } from './src/utils/webA11y';

applyTextScaling();
installWebA11yGuards();

const ICON_FONTS = {
  'FontAwesome5Free-Regular': require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/FontAwesome5_Regular.ttf'),
  'FontAwesome5Free-Solid': require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/FontAwesome5_Solid.ttf'),
  'FontAwesome5Free-Brand': require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/FontAwesome5_Brands.ttf'),
  'material-community': require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf'),
};

function AppReady() {
  const { loading } = useAuth();
  const { ready } = useLanguage();
  const [fontsLoaded, fontError] = useFonts(ICON_FONTS);

  useEffect(() => {
    injectWebStyles();
  }, []);

  // Don't block forever if fonts fail — APK must still open.
  if (loading || !ready || (!fontsLoaded && !fontError)) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <View style={styles.appRoot}>
        <RiderLocationTracker />
        <RideSocketListener />
        <RootNavigator />
        <WelcomeModal />
      </View>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <LanguageProvider>
            <AuthProvider>
              <RideEventProvider>
                <ToastProvider>
                  <StatusBar style="light" />
                  <AppReady />
                </ToastProvider>
              </RideEventProvider>
            </AuthProvider>
          </LanguageProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  appRoot: {
    flex: 1,
    backgroundColor: Colors.background,
    ...(Platform.OS === 'web' ? { height: '100%', minHeight: '100vh' } : null),
  },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
    ...(Platform.OS === 'web' ? { minHeight: '100vh' } : null),
  },
});

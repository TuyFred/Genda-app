import React, { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet, Platform } from 'react-native';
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
import { Colors } from './src/constants/brand';
import { injectWebStyles } from './src/web/injectWebStyles';

const ICON_FONTS = {
  'FontAwesome5Free-Regular': require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/FontAwesome5_Regular.ttf'),
  'FontAwesome5Free-Solid': require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/FontAwesome5_Solid.ttf'),
  'FontAwesome5Free-Brand': require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/FontAwesome5_Brands.ttf'),
  'material-community': require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf'),
};

function AppReady() {
  const { loading } = useAuth();
  const { ready } = useLanguage();
  const [fontsLoaded] = useFonts(ICON_FONTS);

  useEffect(() => {
    injectWebStyles();
  }, []);

  if (loading || !ready || !fontsLoaded) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.appRoot}>
      <RiderLocationTracker />
      <RideSocketListener />
      <RootNavigator />
      <WelcomeModal />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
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
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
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

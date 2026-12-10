import React, { useEffect, useState } from 'react';
import { View, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { FontAwesome5 } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Colors } from '../constants/brand';
import { navigationRef } from './navigationRef';
import { useWebLayout } from '../hooks/useWebLayout';
import WebSideNav from '../components/web/WebSideNav';
import { blurActiveWebElement } from '../utils/webA11y';

import OnboardingScreen, { ONBOARD_DONE_KEY } from '../screens/OnboardingScreen';
import LandingHomeScreen from '../screens/LandingHomeScreen';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import HomeMapScreen from '../screens/HomeMapScreen';
import BookRideScreen from '../screens/BookRideScreen';
import TrackRideScreen from '../screens/TrackRideScreen';
import HistoryScreen from '../screens/HistoryScreen';
import ProfileScreen from '../screens/ProfileScreen';
import SendPackageScreen from '../screens/SendPackageScreen';
import RiderDashboardScreen from '../screens/RiderDashboardScreen';
import SupportScreen from '../screens/SupportScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import AdminDashboardScreen from '../screens/AdminDashboardScreen';
import RiderSubscribeScreen from '../screens/RiderSubscribeScreen';
import RiderDocumentsScreen from '../screens/RiderDocumentsScreen';
import VerifyEmailScreen from '../screens/VerifyEmailScreen';
import PrivacyPolicyScreen from '../screens/PrivacyPolicyScreen';
import ErrorBoundary from '../components/ErrorBoundary';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function withBoundary(Screen) {
  return function BoundScreen(props) {
    return (
      <ErrorBoundary>
        <Screen {...props} />
      </ErrorBoundary>
    );
  };
}

const SafeHomeMapScreen = withBoundary(HomeMapScreen);
const SafeBookRideScreen = withBoundary(BookRideScreen);
const SafeTrackRideScreen = withBoundary(TrackRideScreen);
const SafeLandingHomeScreen = withBoundary(LandingHomeScreen);
const SafeHistoryScreen = withBoundary(HistoryScreen);
const SafeProfileScreen = withBoundary(ProfileScreen);
const SafeRiderDashboardScreen = withBoundary(RiderDashboardScreen);
const SafeSendPackageScreen = withBoundary(SendPackageScreen);
const SafeAdminDashboardScreen = withBoundary(AdminDashboardScreen);
const SafeLoginScreen = withBoundary(LoginScreen);
const SafeRegisterScreen = withBoundary(RegisterScreen);

function TabIcon({ name, focused }) {
  return (
    <View
      style={{
        width: 42,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? Colors.primarySoft : 'transparent',
      }}
    >
      <FontAwesome5
        name={name}
        size={focused ? 20 : 18}
        color={focused ? Colors.primary : Colors.muted}
        solid
      />
    </View>
  );
}

function useTabBarStyle() {
  const { showSideNav } = useWebLayout();
  if (showSideNav) {
    return { display: 'none', height: 0 };
  }
  return {
    height: Platform.OS === 'ios' ? 78 : 64,
    paddingBottom: Platform.OS === 'ios' ? 18 : 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.surface,
    elevation: 12,
    shadowColor: '#0C0E16',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
  };
}

function PassengerTabs() {
  const { t } = useLanguage();
  const { showSideNav } = useWebLayout();
  const tabBarStyle = useTabBarStyle();

  return (
    <View style={[styles.shell, showSideNav && styles.shellDesktop]}>
      {showSideNav ? <WebSideNav mode="passenger" /> : null}
      <View style={styles.main}>
        <Tab.Navigator
          screenOptions={{
            headerShown: false,
            tabBarStyle,
            tabBarActiveTintColor: Colors.primary,
            tabBarInactiveTintColor: Colors.muted,
            tabBarLabelStyle: { fontSize: 10, fontWeight: '700' },
            tabBarAllowFontScaling: false,
            lazy: true,
          }}
        >
          <Tab.Screen
            name="Home"
            component={SafeLandingHomeScreen}
            options={{
              title: t('home'),
              tabBarIcon: ({ focused }) => <TabIcon name="home" focused={focused} />,
              // Home uses its own bottom action strip — hide duplicate tab bar
              tabBarStyle: { display: 'none', height: 0 },
            }}
          />
          <Tab.Screen
            name="FindRide"
            component={SafeHomeMapScreen}
            options={{
              title: t('map'),
              tabBarIcon: ({ focused }) => <TabIcon name="map" focused={focused} />,
              tabBarStyle,
            }}
          />
          <Tab.Screen
            name="BookRideTab"
            component={SafeBookRideScreen}
            options={{
              title: t('book'),
              tabBarLabel: t('book'),
              tabBarIcon: ({ focused }) => <TabIcon name="motorcycle" focused={focused} />,
              tabBarStyle,
            }}
            listeners={({ navigation }) => ({
              tabPress: (e) => {
                e.preventDefault();
                navigation.navigate('BookRide');
              },
            })}
          />
          <Tab.Screen
            name="History"
            component={SafeHistoryScreen}
            options={{
              title: t('rides'),
              tabBarIcon: ({ focused }) => <TabIcon name="clock" focused={focused} />,
              tabBarStyle,
            }}
          />
          <Tab.Screen
            name="Profile"
            component={SafeProfileScreen}
            options={{
              title: t('profile'),
              tabBarIcon: ({ focused }) => <TabIcon name="user" focused={focused} />,
              tabBarStyle,
            }}
          />
        </Tab.Navigator>
      </View>
    </View>
  );
}

function RiderTabs() {
  const { t } = useLanguage();
  const { showSideNav } = useWebLayout();
  const tabBarStyle = useTabBarStyle();

  return (
    <View style={[styles.shell, showSideNav && styles.shellDesktop]}>
      {showSideNav ? <WebSideNav mode="rider" /> : null}
      <View style={styles.main}>
        <Tab.Navigator
          screenOptions={{
            headerShown: false,
            tabBarStyle,
            tabBarActiveTintColor: Colors.primary,
            tabBarInactiveTintColor: Colors.muted,
            tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
            lazy: true,
          }}
        >
          <Tab.Screen
            name="Duty"
            component={SafeRiderDashboardScreen}
            options={{
              title: t('incomingRequests'),
              tabBarIcon: ({ focused }) => <TabIcon name="motorcycle" focused={focused} />,
            }}
          />
          <Tab.Screen
            name="FindRide"
            component={SafeHomeMapScreen}
            options={{
              title: t('map'),
              tabBarIcon: ({ focused }) => <TabIcon name="map" focused={focused} />,
            }}
          />
          <Tab.Screen
            name="BookRideTab"
            component={SafeBookRideScreen}
            options={{
              title: t('book'),
              tabBarIcon: ({ focused }) => <TabIcon name="map-marker-alt" focused={focused} />,
            }}
            listeners={({ navigation }) => ({
              tabPress: (e) => {
                e.preventDefault();
                navigation.navigate('BookRide');
              },
            })}
          />
          <Tab.Screen
            name="History"
            component={SafeHistoryScreen}
            options={{
              title: t('rides'),
              tabBarIcon: ({ focused }) => <TabIcon name="clock" focused={focused} />,
            }}
          />
          <Tab.Screen
            name="Profile"
            component={SafeProfileScreen}
            options={{
              title: t('profile'),
              tabBarIcon: ({ focused }) => <TabIcon name="user" focused={focused} />,
            }}
          />
        </Tab.Navigator>
      </View>
    </View>
  );
}

function buildLinking() {
  const origin =
    Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : '';
  return {
    prefixes: [origin, 'https://api.gnitafrica.com', 'https://www.gnitafrica.com', 'genda://'].filter(Boolean),
    config: {
      screens: {
        Onboarding: 'welcome',
        Landing: '',
        Login: 'login',
        Register: 'register',
        VerifyEmail: 'verify-email',
        Support: 'support',
        Notifications: 'notifications',
        PrivacyPolicy: 'privacy-policy',
        Main: {
          path: 'app',
          screens: {
            Home: 'home',
            FindRide: 'map',
            BookRideTab: 'book-tab',
            Duty: 'duty',
            History: 'history',
            Profile: 'profile',
          },
        },
        BookRide: 'book',
        TrackRide: 'track/:id?',
        SendPackage: 'package',
        AdminDashboard: 'admin',
        RiderSubscribe: 'rider/subscribe',
        RiderDocuments: 'rider/documents',
      },
    },
  };
}

export default function RootNavigator() {
  const { user, pendingVerify, loading: authLoading } = useAuth();
  const { t } = useLanguage();
  const linking = React.useMemo(() => buildLinking(), []);
  const [onboardReady, setOnboardReady] = useState(false);
  const [seenOnboard, setSeenOnboard] = useState(true);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const done = await AsyncStorage.getItem(ONBOARD_DONE_KEY);
        if (live) setSeenOnboard(done === '1');
      } catch {
        if (live) setSeenOnboard(true);
      } finally {
        if (live) setOnboardReady(true);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  if (!onboardReady || authLoading) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator size="large" color={Colors.cta} />
      </View>
    );
  }

  return (
    <NavigationContainer
      ref={navigationRef}
      linking={linking}
      onStateChange={blurActiveWebElement}
      documentTitle={{
        enabled: Platform.OS === 'web',
        formatter: (options, route) =>
          options?.title ? `${options.title} · GENDA` : 'GENDA — Safe. Fast. Nearby.',
      }}
    >
      <Stack.Navigator
        key={
          user
            ? `auth-${user.id}-${user.role}`
            : pendingVerify
              ? 'verify'
              : seenOnboard
                ? 'guest'
                : 'onboard'
        }
        screenOptions={{
          headerShown: false,
          animation: 'fade_from_bottom',
          animationDuration: 280,
          gestureEnabled: true,
          contentStyle: { backgroundColor: Colors.background },
        }}
      >
        {pendingVerify && !user ? (
          <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
        ) : !user ? (
          <>
            {!seenOnboard ? (
              <Stack.Screen
                name="Onboarding"
                component={OnboardingScreen}
                options={{ animation: 'fade', animationDuration: 320 }}
              />
            ) : null}
            <Stack.Screen
              name="Landing"
              component={SafeLandingHomeScreen}
              options={{ animation: 'fade', animationDuration: 260 }}
            />
            <Stack.Screen
              name="Login"
              component={SafeLoginScreen}
              options={{
                title: t('login') || 'Sign in',
                animation: 'slide_from_right',
                animationDuration: 280,
              }}
            />
            <Stack.Screen
              name="Register"
              component={SafeRegisterScreen}
              options={{
                headerShown: false,
                title: t('signUp') || 'Sign up',
                animation: 'slide_from_right',
                animationDuration: 280,
              }}
            />
            <Stack.Screen name="Support" component={SupportScreen} />
            <Stack.Screen name="Notifications" component={NotificationsScreen} />
            <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} options={{ title: 'Privacy Policy' }} />
          </>
        ) : (
          <>
            <Stack.Screen
              name="Main"
              component={user.role === 'rider' ? RiderTabs : PassengerTabs}
              options={{ animation: 'fade', animationDuration: 240 }}
            />
            <Stack.Screen
              name="BookRide"
              component={SafeBookRideScreen}
              options={{
                headerShown: false,
                title: t('bookAMoto'),
                animation: 'slide_from_bottom',
                animationDuration: 300,
              }}
            />
            <Stack.Screen
              name="TrackRide"
              component={SafeTrackRideScreen}
              options={{
                headerShown: false,
                title: t('liveTracking'),
                animation: 'fade_from_bottom',
                animationDuration: 280,
              }}
            />
            <Stack.Screen
              name="SendPackage"
              component={SafeSendPackageScreen}
              options={{
                headerShown: true,
                title: t('sendPackage'),
                headerTintColor: Colors.primary,
              }}
            />
            <Stack.Screen name="Support" component={SupportScreen} />
            <Stack.Screen name="Notifications" component={NotificationsScreen} />
            <Stack.Screen
              name="AdminDashboard"
              component={SafeAdminDashboardScreen}
              options={{ title: 'Admin' }}
            />
            <Stack.Screen
              name="RiderSubscribe"
              component={RiderSubscribeScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="RiderDocuments"
              component={RiderDocumentsScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} options={{ title: 'Privacy Policy' }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
  },
  shell: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  shellDesktop: {
    flexDirection: 'row',
    width: '100%',
    ...(Platform.OS === 'web' ? { height: '100%', minHeight: '100vh' } : null),
  },
  main: {
    flex: 1,
    minWidth: 0,
    ...(Platform.OS === 'web' ? { minHeight: 0 } : null),
  },
});

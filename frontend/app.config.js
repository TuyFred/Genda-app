const LIVE_API = 'https://api.gnitafrica.com';

/** GENDA maps: MapLibre + OpenStreetMap (OpenFreeMap) — no Google Maps API key. */
const apiUrl = process.env.EXPO_PUBLIC_API_URL || LIVE_API;
const socketUrl = process.env.EXPO_PUBLIC_SOCKET_URL || apiUrl;
const easProfile = process.env.EAS_BUILD_PROFILE || '';
const isStandaloneBuild = easProfile === 'production' || easProfile === 'preview' || easProfile === 'apk';

export default {
  expo: {
    name: 'GENDA',
    slug: 'genda',
    version: '1.2.4',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    scheme: 'genda',
    newArchEnabled: false,
    primaryColor: '#4A90E2',
    description:
      'GENDA — Safe. Fast. Nearby. Book verified moto rides across Rwanda with live GPS tracking. Pay your rider directly (cash, MoMo, or other).',
    splash: {
      image: './assets/splash-icon.png',
      resizeMode: 'contain',
      backgroundColor: '#061A45',
    },
    androidStatusBar: {
      backgroundColor: '#061A45',
      barStyle: 'light-content',
    },
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'rw.genda.app',
      buildNumber: '2',
      infoPlist: {
        NSLocationWhenInUseUsageDescription:
          'GENDA needs your phone GPS to find nearby moto riders and show your live location on the map.',
        NSLocationAlwaysAndWhenInUseUsageDescription:
          'GENDA uses your phone GPS for live ride tracking while you are on a trip.',
        NSPhotoLibraryUsageDescription:
          'GENDA needs photo access so riders can upload ID documents and payment proof.',
        LSApplicationQueriesSchemes: [
          'whatsapp',
          'googlegmail',
          'instagram',
          'twitter',
        ],
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: 'rw.genda.app',
      versionCode: 41,
      softwareKeyboardLayoutMode: 'resize',
      permissions: [
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
        'FOREGROUND_SERVICE',
        'FOREGROUND_SERVICE_LOCATION',
        'CAMERA',
        'POST_NOTIFICATIONS',
      ],
      // Photo/video gallery access is not needed: Android Photo Picker + Camera only.
      // Blocking these avoids Play Console "photo and video permissions" declaration errors.
      // Keep ACCESS_BACKGROUND_LOCATION blocked (Play policy); use foreground service for live trip GPS.
      blockedPermissions: [
        'com.google.android.gms.permission.AD_ID',
        'ACCESS_BACKGROUND_LOCATION',
        'READ_MEDIA_IMAGES',
        'READ_MEDIA_VIDEO',
        'READ_MEDIA_VISUAL_USER_SELECTED',
        'READ_EXTERNAL_STORAGE',
        'WRITE_EXTERNAL_STORAGE',
      ],
      adaptiveIcon: {
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundColor: '#061A45',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      // APK + Play Store talk to HTTPS api.gnitafrica.com only
      usesCleartextTraffic: !isStandaloneBuild,
      intentFilters: [
        {
          action: 'VIEW',
          category: ['BROWSABLE', 'DEFAULT'],
          data: [
            {
              scheme: 'genda',
            },
          ],
        },
      ],
    },
    web: {
      favicon: './assets/favicon.png',
      bundler: 'metro',
      name: 'GENDA',
      shortName: 'GENDA',
      lang: 'en',
      themeColor: '#0A2A6B',
      backgroundColor: '#F5F7FB',
      description:
        'GENDA — Safe. Fast. Nearby. Book verified moto rides across Rwanda with live GPS tracking.',
    },
    plugins: [
      [
        'expo-location',
        {
          locationAlwaysAndWhenInUsePermission:
            'GENDA uses your phone GPS so passengers can track your moto live on the map while you are On duty or on a trip.',
          locationWhenInUsePermission:
            'GENDA needs your phone GPS to find nearby moto riders and show your live location on the map.',
          isAndroidBackgroundLocationEnabled: false,
          isIosBackgroundLocationEnabled: false,
          isAndroidForegroundServiceEnabled: true,
          foregroundService: {
            notificationTitle: 'GENDA',
            notificationBody: 'Live GPS on — passengers can track your moto.',
            notificationColor: '#0A2A6B',
          },
        },
      ],
      [
        'expo-image-picker',
        {
          // System photo picker does not require broad gallery read permission.
          photosPermission: false,
          cameraPermission: 'Allow GENDA to take photos of ID documents and payment proof.',
        },
      ],
      [
        'expo-build-properties',
        {
          android: {
            // Expo SDK 58 modules + androidx require compileSdk >= 37
            compileSdkVersion: 37,
            targetSdkVersion: 36,
            minSdkVersion: 24,
            newArchEnabled: false,
            enableMinifyInReleaseBuilds: false,
            enableShrinkResourcesInReleaseBuilds: false,
            manifestQueries: {
              package: [
                'com.whatsapp',
                'com.instagram.android',
                'com.google.android.gm',
                'com.twitter.android',
              ],
              intent: [
                {
                  action: 'android.intent.action.VIEW',
                  data: { scheme: 'geo' },
                },
                {
                  action: 'android.intent.action.VIEW',
                  data: { scheme: 'https', host: 'www.openstreetmap.org' },
                },
                {
                  action: 'android.intent.action.VIEW',
                  data: { scheme: 'https', host: 'wa.me' },
                },
                {
                  action: 'android.intent.action.VIEW',
                  data: { scheme: 'tel' },
                },
                {
                  action: 'android.intent.action.VIEW',
                  data: { scheme: 'mailto' },
                },
              ],
            },
          },
        },
      ],
      'expo-task-manager',
      'expo-asset',
      'expo-font',
      'expo-document-picker',
    ],
    extra: {
      apiUrl,
      socketUrl,
      // In-app maps: OpenStreetMap + device GPS + Socket.IO — no Google Maps API key
      privacyUrl: 'https://api.gnitafrica.com/privacy',
      termsUrl: 'https://api.gnitafrica.com/terms',
      eas: {
        projectId: process.env.EAS_PROJECT_ID || '56e5aa21-2139-4777-bc4d-9046be27d590',
      },
    },
    updates: {
      fallbackToCacheTimeout: 0,
    },
    runtimeVersion: '1.2.3',
  },
};

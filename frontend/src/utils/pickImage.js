import * as ImagePicker from 'expo-image-picker';
import { Platform, Alert } from 'react-native';

/** Prefer new MediaType API; avoid deprecated MediaTypeOptions. */
export function imagePickerMediaTypes() {
  try {
    if (ImagePicker.MediaType?.image) return [ImagePicker.MediaType.image];
  } catch {
    /* ignore */
  }
  return 'images';
}

/**
 * Open the system photo picker (Android 13+) / limited library access.
 * Does not request broad READ_MEDIA_* gallery permission — Play Store safe.
 */
export async function launchImageLibrary(options = {}) {
  const mediaTypes = imagePickerMediaTypes();
  return ImagePicker.launchImageLibraryAsync({
    quality: 0.8,
    allowsEditing: false,
    mediaTypes,
    ...options,
  });
}

/** Take a photo with the camera (CAMERA permission only). */
export async function launchCamera(options = {}) {
  const cam = await ImagePicker.requestCameraPermissionsAsync();
  if (!cam.granted) {
    Alert.alert(
      'Camera needed',
      'Allow camera access so you can photograph ID documents or payment proof.'
    );
    return { canceled: true, assets: null };
  }
  const mediaTypes = imagePickerMediaTypes();
  return ImagePicker.launchCameraAsync({
    quality: 0.8,
    allowsEditing: false,
    mediaTypes,
    ...options,
  });
}

export async function pickImageOrCamera() {
  // Prefer photo picker (no gallery permission). Camera is optional fallback.
  try {
    const picked = await launchImageLibrary();
    if (!picked.canceled && picked.assets?.length) return picked;
  } catch {
    /* fall through to camera on older devices */
  }
  if (Platform.OS === 'android' || Platform.OS === 'ios') {
    return launchCamera();
  }
  return { canceled: true, assets: null };
}

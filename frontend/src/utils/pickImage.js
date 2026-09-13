import * as ImagePicker from 'expo-image-picker';

/** Prefer new MediaType API; avoid touching deprecated MediaTypeOptions. */
export function imagePickerMediaTypes() {
  try {
    if (ImagePicker.MediaType?.image) return [ImagePicker.MediaType.image];
  } catch {
    /* ignore */
  }
  // Older Expo: string form does not trigger MediaTypeOptions deprecation warnings.
  return 'images';
}

export async function launchImageLibrary(options = {}) {
  const mediaTypes = imagePickerMediaTypes();
  return ImagePicker.launchImageLibraryAsync({
    quality: 0.8,
    allowsEditing: false,
    mediaTypes,
    ...options,
  });
}

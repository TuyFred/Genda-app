import { Alert } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { launchImageLibrary } from './pickImage';

async function pickImage() {
  try {
    // System photo picker — no broad READ_MEDIA_* permission required.
    const result = await launchImageLibrary({ quality: 0.8, allowsEditing: false });
    if (result.canceled || !result.assets?.[0]) return null;
    const asset = result.assets[0];
    return {
      uri: asset.uri,
      fileName: asset.fileName || asset.uri.split('/').pop() || `photo_${Date.now()}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
    };
  } catch {
    return { error: 'picker' };
  }
}

async function pickDocument() {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'image/*',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  return {
    uri: asset.uri,
    fileName: asset.name || asset.uri.split('/').pop() || `document_${Date.now()}.pdf`,
    mimeType: asset.mimeType || 'application/octet-stream',
  };
}

/** Lets the user pick a photo or a PDF/file. Returns an upload asset or null. */
export function pickImageOrDocument(t) {
  return new Promise((resolve) => {
    Alert.alert(t('uploadFile'), t('chooseFileType'), [
      {
        text: t('photo'),
        onPress: async () => {
          const picked = await pickImage();
          if (picked?.error === 'picker') {
            Alert.alert(t('permission'), t('photoPermissionNeeded'));
            resolve(null);
            return;
          }
          resolve(picked);
        },
      },
      {
        text: t('documentPdf'),
        onPress: async () => resolve(await pickDocument()),
      },
      { text: t('close'), style: 'cancel', onPress: () => resolve(null) },
    ]);
  });
}

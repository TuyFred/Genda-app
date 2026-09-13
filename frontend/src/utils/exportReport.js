import { Platform, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../constants/theme';

export async function downloadNamedReport({ path, format = 'csv', filename = 'genda-report' }) {
  const token = await AsyncStorage.getItem('token');
  const joiner = path.includes('?') ? '&' : '?';
  const url = `${API_URL}/api${path}${joiner}format=${format === 'pdf' ? 'html' : format}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const text = await res.text();
  if (!res.ok) {
    let message = 'Could not generate the report';
    try {
      const json = JSON.parse(text);
      if (json?.message) message = json.message;
    } catch {
      if (res.status === 404) {
        message = 'Report API is not on the live server yet. Upload the latest API zip, then try again.';
      }
    }
    throw new Error(message);
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const base = `${filename}-${stamp}`;

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    if (format === 'pdf' || format === 'html') {
      const w = window.open('', '_blank');
      if (w) {
        w.document.write(text);
        w.document.close();
        if (format === 'pdf') setTimeout(() => w.print(), 350);
      }
      return;
    }
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${base}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    return;
  }

  const FileSystem = require('expo-file-system/legacy');
  const Sharing = require('expo-sharing');
  const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (format === 'pdf') {
    try {
      const Print = require('expo-print');
      const { uri } = await Print.printToFileAsync({
        html: text,
        base64: false,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          UTI: 'com.adobe.pdf',
          dialogTitle: base,
        });
        return;
      }
    } catch (err) {
      throw new Error(err?.message || 'Could not create the PDF');
    }
  }
  const ext = format === 'csv' ? 'csv' : 'html';
  const file = `${dir}${base}.${ext}`;
  await FileSystem.writeAsStringAsync(file, text, {
    encoding: FileSystem.EncodingType?.UTF8 || 'utf8',
  });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file, {
      mimeType: format === 'csv' ? 'text/csv' : 'text/html',
      dialogTitle: base,
    });
  } else {
    Alert.alert(base, 'Sharing is not available on this device.');
  }
}

import React from 'react';
import {
  Modal,
  View,
  Image,
  StyleSheet,
  Text,
  StatusBar,
  Linking,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { Colors } from '../constants/brand';
import { useLanguage } from '../context/LanguageContext';
import { isImageUri, formatLabel, fileNameFromUri } from '../utils/fileType';

export default function PhotoViewer({ visible, uri, title, onClose }) {
  const { t } = useLanguage();
  if (!uri) return null;

  const image = isImageUri(uri);
  const kind = formatLabel(uri);

  const openExternal = async () => {
    try {
      await Linking.openURL(uri);
    } catch {
      /* ignore */
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <StatusBar barStyle="light-content" />
      <View style={styles.backdrop}>
        <View style={styles.topBar}>
          <Text style={styles.title} numberOfLines={1}>
            {title || t('viewDocument')}
          </Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>{t('close')}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.frame}>
          {image ? (
            <ScrollView
              maximumZoomScale={4}
              minimumZoomScale={1}
              contentContainerStyle={styles.fill}
            >
              <Image source={{ uri }} style={styles.image} resizeMode="contain" />
            </ScrollView>
          ) : (
            <View style={styles.fallback}>
              <Text style={styles.kind}>{kind}</Text>
              <Text style={styles.fileName}>{fileNameFromUri(uri)}</Text>
              <Text style={styles.hint}>{t('openDocumentHint')}</Text>
            </View>
          )}
        </View>

        <TouchableOpacity style={styles.openBtn} onPress={openExternal}>
          <Text style={styles.openText}>{t('openDocument')}</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,12,18,0.96)',
    paddingTop: 48,
    paddingBottom: 24,
    paddingHorizontal: 12,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 12,
  },
  title: { flex: 1, color: '#fff', fontWeight: '800', fontSize: 16 },
  closeBtn: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  closeText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  frame: { flex: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: '#111' },
  fill: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: 520 },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  kind: { color: Colors.primary, fontWeight: '800', fontSize: 22 },
  fileName: { color: '#fff', marginTop: 10, textAlign: 'center' },
  hint: { color: 'rgba(255,255,255,0.7)', marginTop: 12, textAlign: 'center' },
  openBtn: {
    marginTop: 12,
    backgroundColor: Colors.primary,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openText: { color: '#fff', fontWeight: '800' },
});

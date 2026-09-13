import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { downloadNamedReport } from '../utils/exportReport';
import { useLanguage } from '../context/LanguageContext';

export default function ReportExportBar({ path, filename, kinds }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(null);

  const run = async (kind, format) => {
    const key = `${kind}-${format}`;
    setBusy(key);
    try {
      const q = kind ? `${path}${path.includes('?') ? '&' : '?'}kind=${kind}` : path;
      await downloadNamedReport({
        path: q,
        format,
        filename: `${filename || 'genda'}-${kind || 'trips'}`,
      });
    } catch (err) {
      Alert.alert(t('reports'), err.message || t('reportFailed'));
    } finally {
      setBusy(null);
    }
  };

  const items = kinds || [{ key: '', label: t('myTrips') }];

  return (
    <View style={styles.wrap}>
      {items.map((item) => (
        <View key={item.key || 'me'} style={styles.block}>
          <Text style={styles.label}>{item.label}</Text>
          <View style={styles.row}>
            <TouchableOpacity
              style={styles.btn}
              onPress={() => run(item.key, 'csv')}
              disabled={!!busy}
            >
              {busy === `${item.key}-csv` ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <FontAwesome5 name="file-excel" size={13} color="#fff" />
                  <Text style={styles.btnText}>{t('downloadExcel')}</Text>
                </>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, styles.pdf]}
              onPress={() => run(item.key, 'pdf')}
              disabled={!!busy}
            >
              {busy === `${item.key}-pdf` ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <FontAwesome5 name="file-pdf" size={13} color="#fff" />
                  <Text style={styles.btnText}>{t('downloadPdf')}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginVertical: 10, gap: 12 },
  block: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
  },
  label: { fontWeight: '800', color: Colors.onSurface, marginBottom: 8 },
  row: { flexDirection: 'row', gap: 8 },
  btn: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#0F9D58',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdf: { backgroundColor: '#D93025' },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});

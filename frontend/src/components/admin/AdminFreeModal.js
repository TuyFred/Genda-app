import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { Colors } from '../../constants/brand';
import { adminApi } from '../../services/api';
import { localizedError } from '../../utils/errors';

const UNITS = [
  { key: 'days', labelKey: 'days' },
  { key: 'weeks', labelKey: 'weeks' },
  { key: 'months', labelKey: 'months' },
];

export default function AdminFreeModal({ visible, target, t, onClose, onSaved }) {
  const [amount, setAmount] = useState('1');
  const [unit, setUnit] = useState('months');
  const [saving, setSaving] = useState(false);
  if (!target) return null;

  const save = async () => {
    const n = parseInt(amount, 10);
    if (!n || n < 1) {
      Alert.alert(t('error'), t('freeDurationHint'));
      return;
    }
    setSaving(true);
    try {
      const { data } = await adminApi.setFreeAccess(target.id, true, {
        amount: n,
        unit,
        user_id: target.user_id || target.id,
        rider_id: target.rider_id,
      });
      Alert.alert(t('success'), data.message || t('freeAccessGranted'));
      onSaved();
      onClose();
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.card}>
          <Text style={styles.title}>{t('giveFree')}</Text>
          <Text style={styles.sub}>
            {target.full_name} · {target.role}
          </Text>
          <Text style={styles.hint}>{t('freeDurationHint')}</Text>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            value={amount}
            onChangeText={setAmount}
            placeholder="1"
            placeholderTextColor={Colors.muted}
          />
          <View style={styles.chips}>
            {UNITS.map((u) => (
              <TouchableOpacity
                key={u.key}
                style={[styles.chip, unit === u.key && styles.chipOn]}
                onPress={() => setUnit(u.key)}
              >
                <Text style={[styles.chipText, unit === u.key && styles.chipTextOn]}>{t(u.labelKey)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity style={styles.save} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{t('giveFree')}</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancel} onPress={onClose}>
            <Text style={styles.cancelText}>{t('close')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', padding: 22 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(10,12,18,0.55)' },
  card: {
    backgroundColor: Colors.background,
    borderRadius: 20,
    padding: 18,
    zIndex: 2,
  },
  title: { fontWeight: '800', fontSize: 18, color: Colors.onSurface },
  sub: { color: Colors.muted, marginTop: 4, fontWeight: '600' },
  hint: { color: Colors.muted, marginTop: 12, marginBottom: 8, fontSize: 12, lineHeight: 18 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: Colors.surface,
    color: Colors.onSurface,
    fontSize: 18,
    fontWeight: '800',
  },
  chips: { flexDirection: 'row', gap: 8, marginTop: 12 },
  chip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontWeight: '800', color: Colors.muted, fontSize: 12, textTransform: 'capitalize' },
  chipTextOn: { color: '#fff' },
  save: {
    marginTop: 18,
    backgroundColor: Colors.primary,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: { color: '#fff', fontWeight: '800' },
  cancel: { marginTop: 10, alignItems: 'center' },
  cancelText: { color: Colors.muted, fontWeight: '700' },
});

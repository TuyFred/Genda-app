import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  ScrollView,
  Image,
  TextInput,
  RefreshControl,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from '@react-navigation/native';
import AppHeader from '../components/AppHeader';
import { Colors } from '../constants/brand';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { launchImageLibrary } from '../utils/pickImage';
import { riderApi } from '../services/api';
import { mediaUrl } from '../utils/media';

export default function RiderSubscribeScreen({ navigation }) {
  const { t } = useLanguage();
  const { rider, refreshMe } = useAuth();
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [info, setInfo] = useState(null);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState(null);

  const load = async () => {
    setRefreshing(true);
    try {
      const { data } = await riderApi.subscriptionStatus();
      setInfo(data.data);
      await refreshMe?.();
    } catch (err) {
      console.log('sub status', err?.message);
    } finally {
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [])
  );

  const expires = rider?.subscription_expires_at
    ? new Date(rider.subscription_expires_at)
    : info?.rider?.subscription_expires_at
      ? new Date(info.rider.subscription_expires_at)
      : null;
  const active = expires && expires.getTime() > Date.now();
  const pending = info?.latest_payment?.status === 'pending';
  const amount = info?.amount || 2000;
  const pay = info?.payment_instructions || {};

  const pickProof = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t('permission'), t('photoPermissionNeeded'));
      return;
    }
    const result = await launchImageLibrary({
      allowsEditing: true,
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.[0]) return;
    setPreview(result.assets[0]);
  };

  const onSubmitProof = async () => {
    if (!preview) {
      Alert.alert(t('checkFields'), t('uploadPaymentProofFirst'));
      return;
    }
    setLoading(true);
    try {
      const { data } = await riderApi.subscribeWithProof(preview, note.trim() || undefined);
      setPreview(null);
      setNote('');
      await load();
      Alert.alert(t('success'), data.message || t('paymentProofWaiting'));
    } catch (err) {
      Alert.alert(t('error'), err?.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <AppHeader navigation={navigation} title={t('riderSubscription')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        <View style={styles.card}>
          <Text style={styles.title}>{t('riderSubscription')}</Text>
          <Text style={styles.body}>{t('subscriptionProofExplain')}</Text>
          <Text style={styles.price}>
            {amount} RWF / {t('month')}
          </Text>
          <Text style={[styles.status, active ? styles.ok : styles.bad]}>
            {active
              ? t('subscriptionActiveUntil').replace('{{date}}', expires.toLocaleDateString())
              : t('subscriptionExpired')}
          </Text>
          {pending && (
            <Text style={styles.pending}>{t('paymentProofWaiting')}</Text>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('howToPay')}</Text>
          <Text style={styles.body}>{pay.instructions || t('subscriptionProofExplain')}</Text>
          <View style={styles.payRow}>
            <Text style={styles.payLabel}>{t('momoNumber')}</Text>
            <Text style={styles.payValue}>{pay.momoNumber || '—'}</Text>
          </View>
          {pay.momoCode ? (
            <View style={styles.payRow}>
              <Text style={styles.payLabel}>{t('momoCode')}</Text>
              <Text style={styles.payValue}>{pay.momoCode}</Text>
            </View>
          ) : null}
          <View style={styles.payRow}>
            <Text style={styles.payLabel}>{t('momoName')}</Text>
            <Text style={styles.payValue}>{pay.momoName || '—'}</Text>
          </View>
          {pay.bankAccount ? (
            <View style={styles.payRow}>
              <Text style={styles.payLabel}>{t('bankAccount')}</Text>
              <Text style={styles.payValue}>{pay.bankAccount}</Text>
            </View>
          ) : null}
          {pay.bankName ? (
            <View style={styles.payRow}>
              <Text style={styles.payLabel}>{t('bankName')}</Text>
              <Text style={styles.payValue}>{pay.bankName}</Text>
            </View>
          ) : null}
        </View>

        {pending && info?.latest_payment?.proof_url ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('yourUploadedProof')}</Text>
            <Image
              source={{ uri: mediaUrl(info.latest_payment.proof_url) }}
              style={styles.preview}
            />
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('uploadPaymentProof')}</Text>
          <TextInput
            style={styles.input}
            placeholder={t('paymentNoteOptional')}
            placeholderTextColor={Colors.muted}
            value={note}
            onChangeText={setNote}
          />
          <TouchableOpacity style={styles.secondaryBtn} onPress={pickProof}>
            <Text style={styles.secondaryBtnText}>
              {preview ? t('changeProofImage') : t('chooseProofImage')}
            </Text>
          </TouchableOpacity>
          {preview?.uri ? (
            <Image source={{ uri: preview.uri }} style={styles.preview} />
          ) : null}
          <TouchableOpacity
            style={[styles.btn, loading && { opacity: 0.6 }]}
            onPress={onSubmitProof}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.btnText}>{t('submitPaymentProof')}</Text>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.secondary} onPress={() => navigation.navigate('Duty')}>
          <Text style={styles.secondaryText}>{t('backToDuty')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 20, paddingTop: 110, paddingBottom: 40 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 16,
  },
  title: { fontSize: 22, fontWeight: '800', color: Colors.onSurface },
  cardTitle: { fontSize: 16, fontWeight: '800', color: Colors.onSurface, marginBottom: 8 },
  body: { marginTop: 8, color: Colors.muted, lineHeight: 20 },
  meta: { marginTop: 6, fontWeight: '700', color: Colors.onSurface },
  payRow: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  payLabel: { fontSize: 12, fontWeight: '800', color: Colors.muted, textTransform: 'uppercase' },
  payValue: { marginTop: 4, fontSize: 16, fontWeight: '800', color: Colors.onSurface },
  price: { marginTop: 16, fontSize: 28, fontWeight: '800', color: Colors.primary },
  status: { marginTop: 12, fontWeight: '700' },
  pending: { marginTop: 8, color: '#B45309', fontWeight: '700' },
  ok: { color: Colors.success || '#1B8A5A' },
  bad: { color: Colors.danger },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 10,
    color: Colors.onSurface,
  },
  preview: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    marginTop: 10,
    backgroundColor: Colors.border,
  },
  btn: {
    backgroundColor: Colors.primary,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 12,
  },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  secondaryBtn: {
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnText: { color: Colors.primary, fontWeight: '800' },
  secondary: { marginTop: 8, alignItems: 'center', padding: 12 },
  secondaryText: { color: Colors.primary, fontWeight: '700' },
});

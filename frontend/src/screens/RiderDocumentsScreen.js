import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Alert,
  ActivityIndicator,
  ScrollView,
  RefreshControl,
  TextInput,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import AppHeader from '../components/AppHeader';
import { Colors } from '../constants/brand';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { localizedError } from '../utils/errors';
import { riderApi, uploadApi } from '../services/api';
import { mediaUrl } from '../utils/media';
import { pickImageOrDocument } from '../utils/pickFile';
import { isImageUri } from '../utils/fileType';
import PhotoViewer from '../components/PhotoViewer';
import DocumentThumb from '../components/DocumentThumb';

export default function RiderDocumentsScreen({ navigation }) {
  const { t } = useLanguage();
  const { user, rider, refreshMe, setUser } = useAuth();
  const [docs, setDocs] = useState(null);
  const [busy, setBusy] = useState(null);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingKind, setPendingKind] = useState(null);
  const [pendingAsset, setPendingAsset] = useState(null);
  const [viewUri, setViewUri] = useState(null);
  const [form, setForm] = useState({
    national_id: '',
    license_number: '',
    plate_number: '',
    moto_info: '',
    moto_type: 'fuel',
  });

  const liveRider = docs?.rider || rider;
  const canEditSensitive = !liveRider?.is_verified || Number(liveRider?.profile_edit_access) === 1;
  const editRequested = !!(liveRider?.profile_edit_requested_at && !Number(liveRider?.profile_edit_access));

  const load = async () => {
    setRefreshing(true);
    try {
      const { data } = await uploadApi.mine();
      setDocs(data.data);
      const r = data.data?.rider;
      if (r) {
        setForm({
          national_id: r.national_id || '',
          license_number: r.license_number || '',
          plate_number: r.plate_number || '',
          moto_info: r.moto_info || '',
          moto_type: r.moto_type || 'fuel',
        });
      }
      await refreshMe?.();
    } catch (err) {
      console.log('docs load', err?.message);
    } finally {
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [])
  );

  const pickFile = async (kind) => {
    try {
      if (kind === 'national_id' && canEditSensitive) {
        if (String(form.national_id || '').trim().length < 5) {
          Alert.alert(t('checkFields') || t('error'), t('nationalIdBeforeUpload'));
          return;
        }
        await riderApi.updateProfile({
          national_id: form.national_id.trim(),
          license_number: form.license_number.trim() || undefined,
          plate_number: form.plate_number.trim() || undefined,
          moto_info: form.moto_info.trim() || undefined,
          moto_type: form.moto_type,
        });
      }
      const asset = await pickImageOrDocument(t);
      if (!asset) return;
      setPendingKind(kind);
      setPendingAsset(asset);
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    }
  };

  const finishUpload = async () => {
    if (!pendingKind || !pendingAsset) return;
    const kind = pendingKind;
    const asset = pendingAsset;
    try {
      setBusy(kind);
      if (kind === 'avatar') {
        const { data } = await uploadApi.avatar(asset);
        if (data?.data?.user) setUser(data.data.user);
      } else if (kind === 'support') {
        if (user?.role === 'rider') await uploadApi.riderDoc(asset, 'support');
        else await uploadApi.support(asset);
      } else if (kind === 'insurance') {
        try {
          await uploadApi.riderDoc(asset, 'insurance');
        } catch {
          await uploadApi.riderDoc(asset, 'moto');
        }
      } else await uploadApi.riderDoc(asset, kind);
      setPendingKind(null);
      setPendingAsset(null);
      await load();
      Alert.alert(t('success'), t('uploadSuccess'));
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      setBusy(null);
    }
  };

  const saveProfile = async () => {
    if (user?.role !== 'rider') return;
    if (!canEditSensitive) {
      Alert.alert(t('error'), t('askAdminToEditHint'));
      return;
    }
    if (String(form.national_id || '').trim().length < 5) {
      Alert.alert(t('error'), t('nationalIdRequired'));
      return;
    }
    setSaving(true);
    try {
      await riderApi.updateProfile({
        national_id: form.national_id.trim(),
        license_number: form.license_number.trim(),
        plate_number: form.plate_number.trim(),
        moto_info: form.moto_info.trim() || undefined,
        moto_type: form.moto_type,
      });
      await load();
      Alert.alert(t('success'), t('profileSaved'));
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  const submitApproval = async () => {
    setSaving(true);
    try {
      await riderApi.updateProfile({
        national_id: form.national_id.trim(),
        license_number: form.license_number.trim(),
        plate_number: form.plate_number.trim(),
        moto_info: form.moto_info.trim() || undefined,
        moto_type: form.moto_type,
      });
      const { data } = await riderApi.submitVerification();
      await refreshMe?.();
      await load();
      Alert.alert(t('success'), data.message || t('waitingAdminApproval'));
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  const askEditAccess = async () => {
    try {
      const { data } = await riderApi.requestEditAccess();
      await refreshMe?.();
      await load();
      Alert.alert(t('success'), data.message || t('editAccessRequested'));
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    }
  };

  const avatar = mediaUrl(docs?.user?.avatar_url || user?.avatar_url);
  const r = docs?.rider || rider;
  const verified = !!r?.is_verified;
  const note = r?.verification_note || '';
  const trialEnd = r?.subscription_expires_at
    ? new Date(r.subscription_expires_at).toLocaleDateString()
    : '—';
  const trialActive =
    verified &&
    r?.subscription_expires_at &&
    new Date(r.subscription_expires_at).getTime() >= Date.now();
  const needsPay = verified && !trialActive;
  const insuranceUri = mediaUrl(r?.insurance_doc_url || r?.moto_doc_url);

  if (user?.role && user.role !== 'rider') {
    return (
      <View style={styles.root}>
        <AppHeader navigation={navigation} title={t('profilePhoto')} />
        <View style={{ padding: 24, paddingTop: 120 }}>
          <Text style={{ fontWeight: '800', fontSize: 18, color: Colors.onSurface }}>
            {t('ridersOnlyDocs')}
          </Text>
          <Text style={{ marginTop: 8, color: Colors.muted, lineHeight: 20 }}>
            {t('passengerAlwaysFree')}
          </Text>
          <TouchableOpacity
            style={[styles.btn, { marginTop: 20 }]}
            onPress={() => navigation.navigate('Main', { screen: 'Profile' })}
          >
            <Text style={styles.btnText}>{t('uploadProfilePhoto')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <AppHeader navigation={navigation} title={t('riderPortal')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        <View style={[styles.statusCard, verified ? styles.okCard : styles.waitCard]}>
          <Text style={styles.statusTitle}>
            {verified ? t('verified') : t('waitingAdminApproval')}
          </Text>
          <Text style={styles.statusBody}>
            {verified ? t('portalApprovedHint') : t('portalPendingHint')}
          </Text>
          {!!note && <Text style={styles.note}>{note}</Text>}
          {verified ? (
            <Text style={styles.trial}>
              {needsPay ? t('subscriptionExpired') : t('freeWorkUntil', { date: trialEnd })}
            </Text>
          ) : null}
        </View>

        <Text style={styles.hint}>{t('documentsHint')}</Text>

        <DocCard
          title={t('profilePhoto')}
          uri={pendingKind === 'avatar' && pendingAsset ? pendingAsset.uri : avatar}
          busy={busy === 'avatar'}
          pending={pendingKind === 'avatar'}
          onUpload={() => pickFile('avatar')}
          onDone={finishUpload}
          onCancel={() => {
            setPendingKind(null);
            setPendingAsset(null);
          }}
          onView={() => avatar && setViewUri(avatar)}
          round
          t={t}
        />

        {user?.role === 'rider' && (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('requiredRiderInfo')}</Text>
              {!canEditSensitive ? <Text style={styles.lockHint}>{t('askAdminToEditHint')}</Text> : null}
              {Number(liveRider?.profile_edit_access) === 1 ? (
                <Text style={styles.grantHint}>{t('editAccessGranted')}</Text>
              ) : null}
              <Field
                label={t('nationalId')}
                value={form.national_id}
                onChangeText={(v) => setForm((f) => ({ ...f, national_id: v }))}
                editable={canEditSensitive}
              />
              <Field
                label={t('licenseNumber')}
                value={form.license_number}
                onChangeText={(v) => setForm((f) => ({ ...f, license_number: v }))}
                autoCapitalize="characters"
                editable={canEditSensitive}
              />
              <Field
                label={t('plateNumber')}
                value={form.plate_number}
                onChangeText={(v) => setForm((f) => ({ ...f, plate_number: v }))}
                autoCapitalize="characters"
                placeholder="RAD 123 A"
                editable={canEditSensitive}
              />
              <Field
                label={t('motoInfo')}
                value={form.moto_info}
                onChangeText={(v) => setForm((f) => ({ ...f, moto_info: v }))}
                placeholder="TVS / Honda ..."
                editable={canEditSensitive}
              />
              <Text style={styles.label}>{t('motoType')}</Text>
              <View style={styles.roleRow}>
                {[
                  ['fuel', t('motoFuel')],
                  ['electric', t('motoElectric')],
                  ['new', t('motoNew')],
                ].map(([type, label]) => (
                  <TouchableOpacity
                    key={type}
                    style={[styles.chip, form.moto_type === type && styles.chipOn]}
                    onPress={() => canEditSensitive && setForm((f) => ({ ...f, moto_type: type }))}
                  >
                    <Text style={[styles.chipText, form.moto_type === type && styles.chipTextOn]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {canEditSensitive ? (
                <TouchableOpacity style={styles.btn} onPress={saveProfile} disabled={saving}>
                  {saving ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.btnText}>{t('saveDocuments')}</Text>
                  )}
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={[styles.btn, { backgroundColor: '#0F766E' }]} onPress={askEditAccess} disabled={editRequested}>
                  <Text style={styles.btnText}>
                    {editRequested ? t('editAccessRequested') : t('requestEditAccess')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <DocCard
              title={t('nationalIdPhoto')}
              uri={pendingKind === 'national_id' && pendingAsset ? pendingAsset.uri : mediaUrl(r?.national_id_photo_url)}
              busy={busy === 'national_id'}
              pending={pendingKind === 'national_id'}
              locked={!canEditSensitive}
              onUpload={() => pickFile('national_id')}
              onDone={finishUpload}
              onCancel={() => {
                setPendingKind(null);
                setPendingAsset(null);
              }}
              onView={() => r?.national_id_photo_url && setViewUri(mediaUrl(r.national_id_photo_url))}
              t={t}
            />
            <DocCard
              title={t('licensePhoto')}
              uri={pendingKind === 'license' && pendingAsset ? pendingAsset.uri : mediaUrl(r?.license_photo_url)}
              busy={busy === 'license'}
              pending={pendingKind === 'license'}
              locked={!canEditSensitive}
              onUpload={() => pickFile('license')}
              onDone={finishUpload}
              onCancel={() => {
                setPendingKind(null);
                setPendingAsset(null);
              }}
              onView={() => r?.license_photo_url && setViewUri(mediaUrl(r.license_photo_url))}
              t={t}
            />
            <DocCard
              title={t('insurancePhoto')}
              uri={pendingKind === 'insurance' && pendingAsset ? pendingAsset.uri : insuranceUri}
              busy={busy === 'insurance'}
              pending={pendingKind === 'insurance'}
              locked={!canEditSensitive}
              onUpload={() => pickFile('insurance')}
              onDone={finishUpload}
              onCancel={() => {
                setPendingKind(null);
                setPendingAsset(null);
              }}
              onView={() => insuranceUri && setViewUri(insuranceUri)}
              t={t}
            />
            <DocCard
              title={`${t('motoPapers')} (${t('optional')})`}
              uri={
                pendingKind === 'moto' && pendingAsset
                  ? pendingAsset.uri
                  : mediaUrl(r?.moto_doc_url && r?.moto_doc_url !== r?.insurance_doc_url ? r.moto_doc_url : null)
              }
              busy={busy === 'moto'}
              pending={pendingKind === 'moto'}
              locked={!canEditSensitive}
              onUpload={() => pickFile('moto')}
              onDone={finishUpload}
              onCancel={() => {
                setPendingKind(null);
                setPendingAsset(null);
              }}
              onView={() =>
                r?.moto_doc_url &&
                r.moto_doc_url !== r.insurance_doc_url &&
                setViewUri(mediaUrl(r.moto_doc_url))
              }
              t={t}
            />

            {!verified && (
              <TouchableOpacity
                style={[styles.btn, styles.submitBtn]}
                onPress={submitApproval}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.btnText}>{t('submitForAdminApproval')}</Text>
                )}
              </TouchableOpacity>
            )}

            {needsPay && (
              <TouchableOpacity
                style={[styles.btn, { backgroundColor: Colors.secondary || '#0B5FFF' }]}
                onPress={() => navigation.navigate('RiderSubscribe')}
              >
                <Text style={styles.btnText}>{t('paySubscription')}</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>
      <PhotoViewer visible={!!viewUri} uri={viewUri} title={t('viewDocument')} onClose={() => setViewUri(null)} />
    </View>
  );
}

function Field({ label, editable = true, ...props }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, !editable && styles.inputLocked]}
        placeholderTextColor={Colors.muted}
        editable={editable}
        {...props}
      />
    </View>
  );
}

function DocCard({ title, uri, busy, onUpload, onView, onDone, onCancel, pending, locked, round, t }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {uri ? (
        <TouchableOpacity onPress={onView} activeOpacity={0.85} accessibilityLabel={t('viewDocument')}>
          {isImageUri(uri) ? (
            <Image
              source={{ uri }}
              style={[styles.preview, round && styles.previewRound]}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.filePreview}>
              <DocumentThumb uri={uri} size={72} />
            </View>
          )}
          <Text style={styles.viewHint}>{pending ? t('fileReadyToUpload') : t('viewDocument')}</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.placeholder}>
          <Text style={styles.placeholderText}>{locked ? t('lockedByAdmin') : t('noFileYet')}</Text>
        </View>
      )}
      {pending ? (
        <View style={styles.uploadRow}>
          <TouchableOpacity style={styles.btn} onPress={onDone} disabled={!!busy}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{t('doneUpload')}</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancelBtn} onPress={onCancel} disabled={!!busy}>
            <Text style={styles.cancelBtnText}>{t('cancelUpload')}</Text>
          </TouchableOpacity>
        </View>
      ) : locked ? (
        <Text style={styles.lockHint}>{t('askAdminToEditHint')}</Text>
      ) : (
        <TouchableOpacity style={styles.btn} onPress={onUpload} disabled={!!busy}>
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.btnText}>{uri ? t('replaceFile') : t('uploadFile')}</Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 20, paddingTop: 110, paddingBottom: 40 },
  statusCard: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
  },
  waitCard: { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' },
  okCard: { backgroundColor: '#DCFCE7', borderColor: '#22C55E' },
  statusTitle: { fontWeight: '800', fontSize: 16 },
  statusBody: { marginTop: 6, lineHeight: 18, fontSize: 13 },
  note: { marginTop: 8, fontStyle: 'italic', fontSize: 12 },
  trial: { marginTop: 8, fontWeight: '700', fontSize: 12 },
  hint: { color: Colors.muted, marginBottom: 16, lineHeight: 20 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardTitle: { fontWeight: '800', fontSize: 16, color: Colors.onSurface, marginBottom: 8 },
  label: { fontSize: 12, fontWeight: '700', color: Colors.muted, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: Colors.onSurface,
    backgroundColor: Colors.background,
  },
  inputLocked: { backgroundColor: '#F3F4F6', color: Colors.muted },
  lockHint: { color: Colors.muted, fontSize: 12, lineHeight: 18, marginBottom: 10, fontWeight: '600' },
  grantHint: { color: '#15803D', fontSize: 12, lineHeight: 18, marginBottom: 10, fontWeight: '700' },
  uploadRow: { gap: 8 },
  cancelBtn: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelBtnText: { color: Colors.onSurface, fontWeight: '800' },
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontWeight: '700', color: Colors.muted, fontSize: 12 },
  chipTextOn: { color: '#fff' },
  preview: {
    width: '100%',
    height: 160,
    borderRadius: 12,
    marginTop: 10,
    backgroundColor: Colors.border,
  },
  previewRound: {
    width: 140,
    height: 140,
    borderRadius: 70,
    alignSelf: 'center',
  },
  filePreview: {
    marginTop: 10,
    alignItems: 'center',
    justifyContent: 'center',
    height: 100,
  },
  viewHint: {
    textAlign: 'center',
    color: Colors.muted,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  placeholder: {
    height: 100,
    borderRadius: 12,
    marginTop: 10,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderStyle: 'dashed',
  },
  placeholderText: { color: Colors.muted },
  btn: {
    marginTop: 12,
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  submitBtn: { marginBottom: 14 },
  btnText: { color: '#fff', fontWeight: '800' },
});

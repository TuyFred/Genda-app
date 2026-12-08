import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  Alert,
  ActivityIndicator,
  TextInput,
  Switch,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { FontAwesome5 } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import AppHeader from '../components/AppHeader';
import { Colors } from '../constants/brand';
import LanguageSwitcher from '../components/LanguageSwitcher';
import PhotoViewer from '../components/PhotoViewer';
import { openWhatsAppSupport } from '../utils/whatsapp';
import { useLanguage } from '../context/LanguageContext';
import { mediaUrl } from '../utils/media';
import { launchImageLibrary } from '../utils/pickImage';
import { authApi, riderApi, uploadApi } from '../services/api';
import { isValidPhone, normalizeE164 } from '../utils/phone';
import PhoneInputField from '../components/PhoneInputField';
import { localizedError } from '../utils/errors';
import WebPageFrame from '../components/web/WebPageFrame';
import { useWebLayout } from '../hooks/useWebLayout';
import { getPhoneGps } from '../utils/gps';
import { getSocket } from '../services/socket';
import {
  canRiderGoOnDuty,
  riderDocsReady,
  riderIsOnline,
  riderDutyBlockReason,
} from '../utils/riderDuty';
import { useToast } from '../context/ToastContext';
import { confirmAction } from '../utils/confirm';

export default function ProfileScreen({ navigation }) {
  const { user, rider, logout, setUser, setRider, refreshMe } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const { t } = useLanguage();
  const { showToast } = useToast();
  const { isDesktop } = useWebLayout();
  const [photoOpen, setPhotoOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dutyBusy, setDutyBusy] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState(null);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [email, setEmail] = useState(user?.email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const isRider = user?.role === 'rider';
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';
  const canEditIdentity = !isRider || !rider?.is_verified || Number(rider?.profile_edit_access) === 1;
  const editRequested = !!(isRider && rider?.profile_edit_requested_at && !Number(rider?.profile_edit_access));
  const editGranted = !!(isRider && Number(rider?.profile_edit_access) === 1);
  const remotePhoto = !avatarBroken && user?.avatar_url ? mediaUrl(user.avatar_url) : null;
  const photoUri = pendingPhoto?.uri || remotePhoto;
  const online = riderIsOnline(rider);
  const canGoOnDuty = canRiderGoOnDuty(rider);
  const roleLabel = isRider
    ? t('motoRider')
    : user?.role === 'admin'
      ? t('superAdmin')
      : user?.role === 'manager'
        ? t('manager')
        : t('passenger');

  useFocusEffect(
    React.useCallback(() => {
      refreshMe?.().catch(() => {});
      setAvatarBroken(false);
    }, [refreshMe])
  );

  useEffect(() => {
    setFullName(user?.full_name || '');
    setPhone(user?.phone || '');
    setEmail(user?.email || '');
    setAvatarBroken(false);
  }, [user?.id, user?.full_name, user?.phone, user?.email, user?.avatar_url]);

  const pickPhoto = async () => {
    try {
      // System photo picker — no broad gallery permission (Play Store safe).
      const result = await launchImageLibrary({
        quality: 0.75,
        allowsEditing: true,
        aspect: [1, 1],
      });
      if (result.canceled || !result.assets?.[0]) return;
      setPendingPhoto(result.assets[0]);
      setAvatarBroken(false);
    } catch (err) {
      Alert.alert(t('error'), err.message || t('photoPermissionNeeded'));
    }
  };

  const finishPhotoUpload = async () => {
    if (!pendingPhoto) {
      Alert.alert(t('error'), t('choosePhotoFirst'));
      return;
    }
    setUploading(true);
    try {
      const { data } = await uploadApi.avatar(pendingPhoto);
      if (data?.data?.user) setUser(data.data.user);
      await refreshMe?.();
      setPendingPhoto(null);
      setAvatarBroken(false);
      Alert.alert(t('success'), t('uploadSuccess'));
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      setUploading(false);
    }
  };

  const saveProfile = async () => {
    if (!fullName.trim()) {
      Alert.alert(t('error'), t('namePhoneEmailPassword'));
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      Alert.alert(t('error'), t('passwordsDoNotMatch'));
      return;
    }
    if (newPassword && !currentPassword) {
      Alert.alert(t('error'), t('currentPasswordRequired'));
      return;
    }
    if (!isValidPhone(phone)) {
      Alert.alert(t('error'), t('phoneFormatHint'));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        phone: normalizeE164(phone) || phone.trim(),
        email: email.trim(),
      };
      if (canEditIdentity) payload.full_name = fullName.trim();
      if (newPassword) {
        payload.current_password = currentPassword;
        payload.new_password = newPassword;
      }
      const { data } = await authApi.updateMe(payload);
      if (data?.data?.user) setUser(data.data.user);
      if (data?.data?.rider) setRider(data.data.rider);
      else await refreshMe?.();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      Alert.alert(t('success'), t('profileUpdated'));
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
      Alert.alert(t('success'), data.message || t('editAccessRequested'));
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    }
  };

  const toggleDuty = async (value) => {
    if (dutyBusy) return;
    if (value && !canGoOnDuty) {
      const reason = riderDutyBlockReason(rider, t);
      if (!rider?.is_verified || !riderDocsReady(rider)) {
        Alert.alert(t('pendingVerification'), reason || t('onlineHintDocs'), [
          { text: t('uploadDocuments'), onPress: () => navigation.navigate('RiderDocuments') },
          { text: 'OK', style: 'cancel' },
        ]);
      } else {
        Alert.alert(t('subscriptionExpired'), reason || t('onlineHintExpired'), [
          { text: t('renewNow'), onPress: () => navigation.navigate('RiderSubscribe') },
          { text: 'OK', style: 'cancel' },
        ]);
      }
      return;
    }
    setDutyBusy(true);
    try {
      const gps = await getPhoneGps();
      let lat = gps.ok ? gps.coords.latitude : null;
      let lng = gps.ok ? gps.coords.longitude : null;
      if (value && (lat == null || lng == null)) {
        const storedLat = Number(rider?.current_lat);
        const storedLng = Number(rider?.current_lng);
        if (Number.isFinite(storedLat) && Number.isFinite(storedLng)) {
          lat = storedLat;
          lng = storedLng;
        } else {
          Alert.alert(t('permission'), t('locationNeededOnline'));
          return;
        }
      }
      const { data } = await riderApi.setOnline({ is_online: value, lat, lng });
      getSocket().emit('join:rider', rider?.id);
      getSocket().emit('rider:setOnlineRoom', value);
      if (value && lat != null && lng != null) {
        riderApi.updateLocation({ lat, lng }).catch(() => {});
      }
      const updated = data?.data?.rider;
      setRider?.((r) =>
        updated
          ? {
              ...r,
              ...updated,
              is_online: value ? 1 : 0,
              current_lat: lat != null ? lat : updated.current_lat ?? r?.current_lat,
              current_lng: lng != null ? lng : updated.current_lng ?? r?.current_lng,
              last_location_at:
                value && lat != null ? new Date().toISOString() : updated.last_location_at,
            }
          : r
            ? {
                ...r,
                is_online: value ? 1 : 0,
                current_lat: lat != null ? lat : r.current_lat,
                current_lng: lng != null ? lng : r.current_lng,
                last_location_at: value && lat != null ? new Date().toISOString() : r.last_location_at,
              }
            : r
      );
      if (value && data?.data?.needs_gps) {
        Alert.alert(t('permission'), t('onlineHintNoGps'));
      } else {
        showToast?.(value ? data?.message || t('youOnline') : data?.message || t('youOffline'), 'success');
      }
      await refreshMe?.().catch(() => {});
    } catch (err) {
      if (err?.response?.status === 401) {
        Alert.alert(t('sessionExpiredTitle'), t('sessionExpiredBody'));
        return;
      }
      Alert.alert(t('error'), err?.response?.data?.message || err.message);
    } finally {
      setDutyBusy(false);
    }
  };

  const deleteAccount = async () => {
    if (deletingAccount) return;
    const ok = await confirmAction({
      title: t('deleteMyAccount'),
      message: t('deleteMyAccountConfirm'),
      confirmLabel: t('delete'),
      cancelLabel: t('close'),
      destructive: true,
    });
    if (!ok) return;
    setDeletingAccount(true);
    try {
      await authApi.deleteMe();
      showToast?.(t('accountDeleted'), 'success');
      await logout();
    } catch (err) {
      const msg = localizedError(t, err?.response?.data?.message || err.message);
      showToast?.(msg, 'error');
      Alert.alert(t('error'), msg);
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <View style={styles.root}>
      <AppHeader navigation={navigation} title={t('profile')} />
      <WebPageFrame maxWidth={720}>
        <ScrollView
          contentContainerStyle={[styles.content, isDesktop && styles.contentDesktop]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.hero}>
            <TouchableOpacity
              style={styles.photoWrap}
              onPress={() => (photoUri && !pendingPhoto ? setPhotoOpen(true) : pickPhoto())}
              accessibilityLabel={t('profilePhoto')}
            >
              {photoUri ? (
                <Image
                  source={{ uri: photoUri }}
                  style={styles.photo}
                  onError={() => setAvatarBroken(true)}
                />
              ) : (
                <View style={styles.photoPlaceholder}>
                  <Text style={styles.photoInitial}>
                    {(user?.full_name || 'U').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              {uploading ? (
                <View style={styles.photoBusy}>
                  <ActivityIndicator color="#fff" />
                </View>
              ) : (
                <View style={styles.cameraBadge}>
                  <FontAwesome5 name="camera" size={12} color="#fff" />
                </View>
              )}
            </TouchableOpacity>

            <Text style={styles.displayName}>{user?.full_name || '—'}</Text>
            <View style={styles.rolePill}>
              <Text style={styles.rolePillText}>{roleLabel}</Text>
            </View>
            {user?.phone ? <Text style={styles.contactLine}>{user.phone}</Text> : null}
            {user?.email ? <Text style={styles.contactLine}>{user.email}</Text> : null}

            {pendingPhoto ? (
              <View style={styles.uploadBox}>
                <Text style={styles.uploadHint}>{t('photoReadyToUpload')}</Text>
                <View style={styles.uploadRow}>
                  <TouchableOpacity style={styles.doneBtn} onPress={finishPhotoUpload} disabled={uploading}>
                    {uploading ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.doneBtnText}>{t('doneUpload')}</Text>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.cancelBtn} onPress={() => setPendingPhoto(null)}>
                    <Text style={styles.cancelBtnText}>{t('cancelUpload')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity style={styles.photoBtn} onPress={pickPhoto} disabled={uploading}>
                <Text style={styles.photoBtnText}>
                  {user?.avatar_url && !avatarBroken ? t('changeProfilePhoto') : t('uploadProfilePhoto')}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {isRider ? (
            <View style={styles.card}>
              <View style={styles.dutyHead}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.section}>{t('riderDuty')}</Text>
                  <Text style={styles.dutyStatus}>
                    {online ? t('youOnline') : t('youOffline')}
                    {' · '}
                    {rider?.is_verified ? t('verified') : t('pendingVerification')}
                  </Text>
                  {rider?.plate_number ? (
                    <Text style={styles.meta}>
                      {t('plateNumber')}: {rider.plate_number}
                      {rider.moto_type ? ` · ${rider.moto_type}` : ''}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.dutySwitchCol}>
                  {dutyBusy ? (
                    <ActivityIndicator color={Colors.primary} />
                  ) : (
                    <Switch
                      value={online}
                      onValueChange={toggleDuty}
                      disabled={!canGoOnDuty && !online}
                      trackColor={{ true: '#16A34A', false: '#D1D5DB' }}
                      thumbColor="#fff"
                    />
                  )}
                  <Text style={styles.dutySwitchSub}>{online ? t('goOffline') : t('goOnline')}</Text>
                </View>
              </View>
              {!canGoOnDuty && !online ? (
                <Text style={styles.dutyHint}>{riderDutyBlockReason(rider, t)}</Text>
              ) : null}
              <TouchableOpacity
                style={styles.secondaryLink}
                onPress={() => navigation.navigate('Main', { screen: 'Duty' })}
              >
                <Text style={styles.secondaryLinkText}>{t('openDutyDashboard')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.section}>{t('editProfile')}</Text>
            {isRider && !canEditIdentity ? (
              <Text style={styles.lockHint}>{t('askAdminToEditHint')}</Text>
            ) : null}
            {editGranted ? <Text style={styles.grantHint}>{t('editAccessGranted')}</Text> : null}
            {editRequested ? <Text style={styles.waitHint}>{t('editAccessRequested')}</Text> : null}

            <Field
              label={t('fullName')}
              value={fullName}
              onChangeText={setFullName}
              editable={canEditIdentity}
              locked={!canEditIdentity}
              lockedLabel={t('locked')}
            />
            <PhoneInputField
              label={t('phone')}
              value={phone}
              onChangeE164={setPhone}
              hint={t('phoneFormatHint')}
              t={t}
            />
            <Field
              label={t('email')}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <Text style={styles.passwordTitle}>{t('changePassword')}</Text>
            <Text style={styles.leaveBlank}>{t('leavePasswordBlank')}</Text>
            <Field
              label={t('currentPassword')}
              value={currentPassword}
              onChangeText={setCurrentPassword}
              secureTextEntry
            />
            <Field
              label={t('newPassword')}
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
            />
            <Field
              label={t('confirmNewPassword')}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
            />

            <TouchableOpacity style={styles.btn} onPress={saveProfile} disabled={saving}>
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnText}>{t('saveProfile')}</Text>
              )}
            </TouchableOpacity>

            {isRider && !canEditIdentity ? (
              <TouchableOpacity
                style={[styles.btn, styles.askBtn]}
                onPress={askEditAccess}
                disabled={editRequested}
              >
                <Text style={styles.btnText}>
                  {editRequested ? t('editAccessRequested') : t('requestEditAccess')}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {!isRider && !isAdmin ? (
            <View style={styles.freeCard}>
              <Text style={styles.freeTitle}>{t('passengerAlwaysFreeTitle')}</Text>
              <Text style={styles.freeBody}>{t('passengerAlwaysFree')}</Text>
            </View>
          ) : null}

          <View style={styles.langCard}>
            <LanguageSwitcher />
          </View>

          {isRider ? (
            <>
              <TouchableOpacity style={styles.link} onPress={() => navigation.navigate('RiderDocuments')}>
                <Text style={styles.linkText}>{t('documentsAndPhoto')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.link} onPress={() => navigation.navigate('RiderSubscribe')}>
                <Text style={styles.linkText}>{t('paySubscription')}</Text>
              </TouchableOpacity>
            </>
          ) : null}

          {isAdmin ? (
            <TouchableOpacity style={styles.link} onPress={() => navigation.navigate('AdminDashboard')}>
              <Text style={styles.linkText}>{t('adminDashboard')}</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={styles.link}
            onPress={() => navigation.navigate('Main', { screen: 'History' })}
          >
            <Text style={styles.linkText}>{t('myTrips')}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.wa} onPress={() => openWhatsAppSupport()}>
            <Text style={styles.waText}>{t('whatsappSupport')}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.support} onPress={() => navigation.navigate('Support')}>
            <Text style={styles.supportText}>{t('contactSupport')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.logout, signingOut && { opacity: 0.6 }]}
            disabled={signingOut}
            onPress={async () => {
              if (signingOut) return;
              setSigningOut(true);
              try {
                await logout();
              } finally {
                setSigningOut(false);
              }
            }}
          >
            <Text style={styles.logoutText}>
              {signingOut ? '…' : t('signOut')}
            </Text>
          </TouchableOpacity>

          {!isAdmin ? (
            <View style={styles.dangerZone}>
              <Text style={styles.dangerTitle}>{t('deleteMyAccount')}</Text>
              <Text style={styles.dangerHint}>{t('deleteMyAccountConfirm')}</Text>
              <TouchableOpacity
                style={[styles.deleteBtn, deletingAccount && { opacity: 0.6 }]}
                onPress={deleteAccount}
                disabled={deletingAccount}
                accessibilityRole="button"
                accessibilityLabel={t('deleteMyAccount')}
              >
                {deletingAccount ? (
                  <ActivityIndicator color={Colors.danger || '#DC2626'} />
                ) : (
                  <Text style={styles.deleteBtnText}>{t('deleteMyAccount')}</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}
        </ScrollView>
      </WebPageFrame>
      <PhotoViewer visible={photoOpen} uri={remotePhoto} onClose={() => setPhotoOpen(false)} />
    </View>
  );
}

function Field({ label, locked, lockedLabel, editable = true, ...props }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={styles.label}>
        {label}
        {locked ? ` · ${lockedLabel || 'Locked'}` : ''}
      </Text>
      <TextInput
        style={[styles.input, (!editable || locked) && styles.inputLocked]}
        placeholderTextColor={Colors.muted}
        editable={editable && !locked}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 20, paddingTop: 110, paddingBottom: 40 },
  contentDesktop: { paddingHorizontal: 28, paddingTop: 100, paddingBottom: 56 },
  hero: {
    backgroundColor: Colors.surface,
    borderRadius: 24,
    padding: 24,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 22,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  langCard: {
    backgroundColor: Colors.surface,
    borderRadius: 22,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  freeCard: {
    backgroundColor: '#DCFCE7',
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#22C55E',
  },
  freeTitle: { fontWeight: '800', fontSize: 16, color: Colors.onSurface },
  freeBody: { marginTop: 6, color: Colors.muted, lineHeight: 20, fontSize: 13 },
  photoWrap: { alignSelf: 'center' },
  photo: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: Colors.border,
  },
  photoPlaceholder: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoInitial: { fontSize: 44, fontWeight: '800', color: Colors.primary },
  photoBusy: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  displayName: {
    marginTop: 14,
    fontSize: 24,
    fontWeight: '800',
    color: Colors.onSurface,
    textAlign: 'center',
  },
  rolePill: {
    marginTop: 8,
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  rolePillText: {
    color: Colors.primary,
    fontWeight: '800',
    textTransform: 'uppercase',
    fontSize: 11,
    letterSpacing: 0.4,
  },
  contactLine: { marginTop: 6, color: Colors.muted, fontWeight: '600', fontSize: 13 },
  photoBtn: {
    marginTop: 14,
    alignSelf: 'center',
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
  },
  photoBtnText: { color: Colors.primary, fontWeight: '800', fontSize: 12 },
  uploadBox: { marginTop: 14, alignItems: 'center', width: '100%' },
  uploadHint: { color: Colors.onSurface, fontWeight: '700', fontSize: 12, textAlign: 'center' },
  uploadRow: { flexDirection: 'row', gap: 8, marginTop: 10, width: '100%' },
  doneBtn: {
    flex: 1,
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  doneBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  cancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelBtnText: { color: Colors.onSurface, fontWeight: '800', fontSize: 13 },
  meta: { color: Colors.muted, marginTop: 4, fontSize: 13 },
  section: { fontSize: 16, fontWeight: '800', marginBottom: 8, color: Colors.onSurface },
  dutyHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  dutyStatus: { color: Colors.onSurface, fontWeight: '700', fontSize: 13 },
  dutySwitchCol: { alignItems: 'center', minWidth: 72 },
  dutySwitchSub: { marginTop: 4, fontSize: 11, fontWeight: '700', color: Colors.muted },
  dutyHint: { marginTop: 10, color: '#B45309', fontSize: 12, lineHeight: 18, fontWeight: '600' },
  secondaryLink: {
    marginTop: 12,
    alignSelf: 'flex-start',
    paddingVertical: 6,
  },
  secondaryLinkText: { color: Colors.primary, fontWeight: '800', fontSize: 13 },
  lockHint: { color: Colors.muted, fontSize: 12, lineHeight: 18, marginBottom: 10, fontWeight: '600' },
  grantHint: { color: '#15803D', fontSize: 12, lineHeight: 18, marginBottom: 10, fontWeight: '700' },
  waitHint: { color: '#B45309', fontSize: 12, lineHeight: 18, marginBottom: 10, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '700', color: Colors.muted, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: Colors.onSurface,
    backgroundColor: Colors.background,
  },
  inputLocked: { backgroundColor: '#F3F4F6', color: Colors.muted },
  passwordTitle: { fontWeight: '800', marginTop: 6, marginBottom: 4, color: Colors.onSurface },
  leaveBlank: { color: Colors.muted, fontSize: 12, marginBottom: 8 },
  btn: {
    marginTop: 8,
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  askBtn: { backgroundColor: '#0F766E' },
  btnText: { color: '#fff', fontWeight: '800' },
  link: {
    backgroundColor: Colors.primarySoft,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  linkText: { color: Colors.primary, fontWeight: '800' },
  wa: {
    backgroundColor: Colors.whatsapp,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  waText: { color: '#fff', fontWeight: '800' },
  support: {
    borderWidth: 2,
    borderColor: Colors.primary,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  supportText: { color: Colors.primary, fontWeight: '800' },
  logout: {
    marginTop: 8,
    borderWidth: 2,
    borderColor: Colors.danger,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutText: { color: Colors.danger, fontWeight: '700' },
  dangerZone: {
    marginTop: 18,
    marginBottom: 24,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  dangerTitle: {
    color: Colors.danger || '#DC2626',
    fontWeight: '800',
    fontSize: 15,
    marginBottom: 6,
  },
  dangerHint: {
    color: Colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  deleteBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: Colors.danger || '#DC2626',
  },
  deleteBtnText: {
    color: Colors.danger || '#DC2626',
    fontWeight: '800',
    fontSize: 14,
  },
});

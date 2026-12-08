import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from 'react-native';
import { Colors } from '../../constants/brand';
import { adminApi } from '../../services/api';
import { mediaUrl } from '../../utils/media';
import { pickImageOrDocument } from '../../utils/pickFile';
import { fileNameFromUri } from '../../utils/fileType';
import { isValidPhone, normalizeE164, displayInternationalPhone } from '../../utils/phone';
import PhoneInputField from '../PhoneInputField';
import { openWhatsAppToNumber, shareText } from '../../utils/whatsapp';
import DocumentThumb from '../DocumentThumb';

const ROLES = ['passenger', 'rider', 'manager', 'admin'];

const EMPTY = {
  full_name: '',
  phone: '',
  email: '',
  password: '',
  role: 'passenger',
  national_id: '',
  license_number: '',
  plate_number: '',
  moto_type: 'fuel',
  brand: '',
  model: '',
  color: '',
  moto_info: '',
  subscription_status: 'active',
  subscription_expires_at: '',
  admin_free_access: false,
  plan_id: '',
};

function toDateInput(value) {
  if (!value) return '';
  try {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
    return d.toISOString().slice(0, 10);
  } catch {
    return String(value).slice(0, 10);
  }
}

const RIDER_DOC_KINDS = [
  { kind: 'avatar', labelKey: 'profilePhoto' },
  { kind: 'national_id', labelKey: 'nationalIdPhoto' },
  { kind: 'license', labelKey: 'licensePhoto' },
  { kind: 'insurance', labelKey: 'insurancePhoto' },
  { kind: 'moto', labelKey: 'motoPapers', optional: true },
];

function docsFromUser(u = {}) {
  return {
    avatar: u.avatar_url || '',
    national_id: u.national_id_photo_url || '',
    license: u.license_photo_url || '',
    insurance: u.insurance_doc_url || '',
    moto: u.moto_doc_url || '',
    support: u.rider_support_doc_url || u.support_doc_url || '',
  };
}

export default function AdminUserForm({ visible, user, actorRole, t, onClose, onSaved, onViewDoc }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [busyKind, setBusyKind] = useState(null);
  const [pending, setPending] = useState({});
  const [savedDocs, setSavedDocs] = useState({});
  const [plans, setPlans] = useState([]);
  const [assigningPlan, setAssigningPlan] = useState(false);
  const isEdit = !!user?.id;

  useEffect(() => {
    if (!visible) return;
    setPending({});
    adminApi
      .plans({ limit: 50 })
      .then(({ data }) => setPlans(data?.data?.plans || data?.data || []))
      .catch(() => setPlans([]));
    if (user) {
      setForm({
        ...EMPTY,
        full_name: user.full_name || '',
        phone: user.phone || '',
        email: user.email || '',
        password: '',
        role: user.role || 'passenger',
        national_id: user.national_id || '',
        license_number: user.license_number || '',
        plate_number: user.plate_number || '',
        moto_type: user.moto_type || 'fuel',
        brand: user.brand || '',
        model: user.model || '',
        color: user.color || '',
        moto_info: user.moto_info || '',
        subscription_status: user.subscription_status || 'active',
        subscription_expires_at: toDateInput(user.rider_expires_at || user.subscription_expires_at),
        admin_free_access: !!(user.rider_free || user.admin_free_access),
        plan_id: '',
      });
      setSavedDocs(docsFromUser(user));
      adminApi
        .getUser(user.id)
        .then(({ data }) => {
          const u = data?.data?.user;
          if (!u) return;
          setForm((f) => ({
            ...f,
            full_name: u.full_name || f.full_name,
            phone: u.phone || f.phone,
            email: u.email || f.email,
            role: u.role || f.role,
            national_id: u.national_id || f.national_id,
            license_number: u.license_number || f.license_number,
            plate_number: u.plate_number || f.plate_number,
            moto_type: u.moto_type || f.moto_type,
            brand: u.brand || f.brand,
            model: u.model || f.model,
            color: u.color || f.color,
            moto_info: u.moto_info || f.moto_info,
            subscription_status: u.subscription_status || f.subscription_status || 'active',
            subscription_expires_at: toDateInput(u.rider_expires_at || u.subscription_expires_at),
            admin_free_access: !!(u.rider_free || u.admin_free_access),
          }));
          setSavedDocs(docsFromUser(u));
        })
        .catch(() => {});
    } else {
      setForm(EMPTY);
      setSavedDocs({});
    }
  }, [visible, user]);

  const allowedRoles = useMemo(() => {
    if (actorRole === 'admin') return ROLES;
    return ['passenger', 'rider'];
  }, [actorRole]);

  const roleChanged = isEdit && user?.role && form.role !== user.role;
  const canChangeRole = actorRole === 'admin' || !isEdit;

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const roleLabel = (r) => {
    if (r === 'rider') return t('motoRider') || t('rider') || r;
    if (r === 'passenger') return t('passenger') || r;
    if (r === 'manager') return t('manager') || r;
    if (r === 'admin') return t('admin') || r;
    return r;
  };

  const requiredHint = () => {
    if (form.role === 'rider') return t('requiredRiderAdmin');
    if (form.role === 'manager' || form.role === 'admin') return t('requiredStaffAdmin');
    return t('requiredPassengerAdmin');
  };

  const requiredList = () => {
    if (form.role === 'rider') {
      return [
        t('fullName'),
        t('phone'),
        t('email'),
        t('nationalId'),
        t('licenseNumber'),
        t('plateNumber'),
        !isEdit ? t('password') : null,
      ].filter(Boolean);
    }
    if (form.role === 'manager' || form.role === 'admin') {
      return [t('fullName'), t('phone'), t('email'), !isEdit ? t('password') : null].filter(Boolean);
    }
    return [t('fullName'), t('phone'), t('email'), !isEdit ? t('password') : null].filter(Boolean);
  };

  const uploadAsset = async (userId, kind, asset) => {
    await adminApi.uploadUserDocument(userId, asset, kind);
  };

  const pickDoc = async (kind) => {
    const asset = await pickImageOrDocument(t);
    if (!asset) return;
    if (isEdit) {
      setBusyKind(kind);
      try {
        const { data } = await adminApi.uploadUserDocument(user.id, asset, kind);
        const url = data?.data?.url;
        if (url) setSavedDocs((d) => ({ ...d, [kind]: url }));
        Alert.alert(t('success'), t('uploadSuccess'));
      } catch (err) {
        Alert.alert(t('error'), err?.response?.data?.message || err.message);
      } finally {
        setBusyKind(null);
      }
      return;
    }
    setPending((p) => ({ ...p, [kind]: asset }));
  };

  const showNewPassword = (password, sentEmail, phone, email) => {
    const body = t('newPasswordCopy', {
      password,
      email: email || t('email'),
      phone: displayInternationalPhone(phone) || phone || '',
      sent: sentEmail ? t('passwordEmailed') : t('passwordNotEmailed'),
    });
    Alert.alert(t('newPasswordSent'), body, [
      {
        text: t('sendWhatsApp'),
        onPress: () =>
          openWhatsAppToNumber(
            phone,
            t('passwordWhatsApp', { name: form.full_name || user?.full_name || '', password })
          ),
      },
      { text: t('sharePassword'), onPress: () => shareText(body) },
      { text: t('close') },
    ]);
  };

  const resetPassword = () => {
    if (!isEdit) return;
    Alert.alert(t('resetPasswordTitle'), t('resetPasswordConfirm', { name: form.full_name }), [
      { text: t('close'), style: 'cancel' },
      {
        text: t('resetAndSend'),
        onPress: async () => {
          setSaving(true);
          try {
            const { data } = await adminApi.resetUserPassword(user.id);
            const pw = data?.data?.temporary_password;
            showNewPassword(pw, data?.data?.sent_email, data?.data?.phone || form.phone, data?.data?.email || form.email);
          } catch (err) {
            Alert.alert(t('error'), err?.response?.data?.message || err.message);
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  };

  const save = async () => {
    if (!String(form.full_name).trim() || !String(form.phone).trim() || !String(form.email).trim()) {
      Alert.alert(t('error'), requiredHint());
      return;
    }
    const phone = normalizeE164(form.phone);
    if (!isValidPhone(phone)) {
      Alert.alert(t('error'), t('phoneFormatHint'));
      return;
    }
    if (!isEdit && !String(form.password).trim()) {
      Alert.alert(t('error'), requiredHint());
      return;
    }
    if (
      form.role === 'rider' &&
      (!form.national_id || !form.license_number || !form.plate_number)
    ) {
      Alert.alert(t('error'), t('requiredRiderAdmin'));
      return;
    }
    if (roleChanged && actorRole !== 'admin') {
      Alert.alert(t('error'), t('onlyAdminChangeRole'));
      return;
    }

    const doSave = async () => {
      setSaving(true);
      try {
        const payload = {
          ...form,
          phone,
          admin_free_access: !!form.admin_free_access,
          subscription_expires_at: form.subscription_expires_at || null,
          subscription_status: form.subscription_status || 'active',
        };
        delete payload.plan_id;
        if (isEdit && !payload.password) delete payload.password;
        let userId = user?.id;
        let resultMsg = t('userSaved');
        if (isEdit) {
          const { data } = await adminApi.updateUser(user.id, payload);
          if (data?.message) resultMsg = data.message;
          if (roleChanged) resultMsg = t('roleChangedTo', { role: roleLabel(form.role) });
          if (form.plan_id && user?.id) {
            await adminApi.assignPlan(user.id, Number(form.plan_id), !!form.admin_free_access);
            resultMsg = t('subscriptionSaved') || 'Subscription saved';
          }
        } else {
          const { data } = await adminApi.createUser(payload);
          userId = data?.data?.id;
          resultMsg = t('userCreatedWithRole', { role: roleLabel(form.role) });
          if (userId && form.plan_id) {
            await adminApi.assignPlan(userId, Number(form.plan_id), !!form.admin_free_access);
          }
        }
        if (userId) {
          const kinds = Object.keys(pending);
          for (const kind of kinds) {
            await uploadAsset(userId, kind, pending[kind]);
          }
        }
        if (payload.password) {
          showNewPassword(payload.password, true, phone, form.email);
        } else {
          Alert.alert(t('saved'), resultMsg);
        }
        onSaved();
        if (!payload.password) onClose();
      } catch (err) {
        Alert.alert(t('error'), err?.response?.data?.message || err.message);
      } finally {
        setSaving(false);
      }
    };

    if (roleChanged) {
      Alert.alert(
        t('changeRoleTitle'),
        t('changeRoleConfirm', {
          name: form.full_name || user?.full_name || '',
          from: roleLabel(user.role),
          to: roleLabel(form.role),
        }),
        [
          { text: t('close'), style: 'cancel' },
          { text: t('changeRole'), onPress: doSave },
        ]
      );
      return;
    }
    await doSave();
  };

  const assignSelectedPlan = async () => {
    if (!isEdit || !user?.id || !form.plan_id) {
      Alert.alert(t('error'), t('selectPlanFirst') || 'Select a plan first');
      return;
    }
    setAssigningPlan(true);
    try {
      const { data } = await adminApi.assignPlan(
        user.id,
        Number(form.plan_id),
        !!form.admin_free_access
      );
      const ends = data?.data?.ends_at ? toDateInput(data.data.ends_at) : form.subscription_expires_at;
      setForm((f) => ({
        ...f,
        subscription_status: 'active',
        subscription_expires_at: ends,
      }));
      Alert.alert(t('saved'), data?.message || t('subscriptionSaved') || 'Plan assigned');
      onSaved?.();
    } catch (err) {
      Alert.alert(t('error'), err?.response?.data?.message || err.message);
    } finally {
      setAssigningPlan(false);
    }
  };

  const previewUri = (kind) => {
    if (pending[kind]?.uri) return pending[kind].uri;
    return mediaUrl(savedDocs[kind]);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.head}>
            <Text style={styles.title}>{isEdit ? t('editUser') : t('createUser')}</Text>
            <TouchableOpacity onPress={onClose} style={styles.xBtn}>
              <Text style={styles.xText}>{t('close')}</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.hint}>{requiredHint()}</Text>
          <ScrollView contentContainerStyle={{ paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>{t('assignRole')}</Text>
            {isEdit ? (
              <Text style={styles.currentRole}>
                {t('currentRole')}: <Text style={styles.currentRoleVal}>{roleLabel(user?.role)}</Text>
              </Text>
            ) : null}
            <View style={styles.chips}>
              {allowedRoles.map((r) => {
                const locked = isEdit && !canChangeRole && r !== form.role;
                return (
                  <TouchableOpacity
                    key={r}
                    style={[
                      styles.chip,
                      form.role === r && styles.chipOn,
                      locked && styles.chipLocked,
                    ]}
                    disabled={locked}
                    onPress={() => set('role', r)}
                  >
                    <Text style={[styles.chipText, form.role === r && styles.chipTextOn]}>
                      {roleLabel(r)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {roleChanged ? (
              <View style={styles.roleWarn}>
                <Text style={styles.roleWarnText}>
                  {t('roleWillChange', {
                    from: roleLabel(user.role),
                    to: roleLabel(form.role),
                  })}
                </Text>
              </View>
            ) : null}
            {!canChangeRole && isEdit ? (
              <Text style={styles.hint}>{t('onlyAdminChangeRole')}</Text>
            ) : null}

            <Text style={styles.section}>{t('requiredInfoForRole')}</Text>
            <View style={styles.reqBox}>
              {requiredList().map((item) => (
                <Text key={item} style={styles.reqItem}>
                  • {item}
                </Text>
              ))}
            </View>
            <Text style={styles.hint}>{requiredHint()}</Text>

            <Field label={`${t('fullName')} *`} value={form.full_name} onChange={(v) => set('full_name', v)} />
            <PhoneInputField
              label={`${t('phone')} *`}
              value={form.phone}
              onChangeE164={(v) => set('phone', v)}
              hint={t('phoneFormatHint')}
              t={t}
            />
            <Field label={`${t('email')} *`} value={form.email} onChange={(v) => set('email', v)} keyboard="email-address" />
            {!isEdit ? <Text style={styles.hint}>{t('adminCreatedVerified')}</Text> : null}
            <Field
              label={isEdit ? `${t('newPassword')} (${t('optional')})` : `${t('password')} *`}
              value={form.password}
              onChange={(v) => set('password', v)}
              secure
            />
            <Text style={styles.hint}>{isEdit ? t('adminPasswordHint') : t('adminCreatePasswordHint')}</Text>
            {isEdit ? (
              <TouchableOpacity style={styles.resetBtn} onPress={resetPassword} disabled={saving}>
                <Text style={styles.resetBtnText}>{t('resetAndSend')}</Text>
              </TouchableOpacity>
            ) : null}

            <Text style={styles.section}>{t('profilePhoto')}</Text>
            {(() => {
              const uri = previewUri('avatar');
              return (
                <View style={styles.docCard}>
                  <DocumentThumb uri={uri} size={56} round />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.docLabel}>{t('profilePhoto')}</Text>
                    <View style={styles.docBtns}>
                      <TouchableOpacity style={styles.docBtn} onPress={() => pickDoc('avatar')} disabled={busyKind === 'avatar'}>
                        {busyKind === 'avatar' ? (
                          <ActivityIndicator color={Colors.primary} />
                        ) : (
                          <Text style={styles.docBtnText}>{uri ? t('replaceFile') : t('uploadFile')}</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })()}

            {form.role === 'rider' ? (
              <>
                <Text style={styles.section}>{t('riderSubscription') || 'Rider subscription'}</Text>
                <Text style={styles.hint}>
                  {t('adminSubscriptionHint') ||
                    'Edit status and expiry, then Save. Or pick a plan and Assign.'}
                </Text>
                <Text style={styles.label}>{t('subscriptionStatus') || 'Status'}</Text>
                <View style={styles.chips}>
                  {['active', 'trial', 'expired', 'blocked'].map((st) => (
                    <TouchableOpacity
                      key={st}
                      style={[styles.chip, form.subscription_status === st && styles.chipOn]}
                      onPress={() => set('subscription_status', st)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          form.subscription_status === st && styles.chipTextOn,
                        ]}
                      >
                        {st}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Field
                  label={t('trialOrSubUntil') || 'Active until (YYYY-MM-DD)'}
                  value={form.subscription_expires_at}
                  onChange={(v) => set('subscription_expires_at', v)}
                />
                <TouchableOpacity
                  style={[styles.chip, form.admin_free_access && styles.chipOn, { marginBottom: 10 }]}
                  onPress={() => set('admin_free_access', !form.admin_free_access)}
                >
                  <Text
                    style={[styles.chipText, form.admin_free_access && styles.chipTextOn]}
                  >
                    {form.admin_free_access
                      ? t('freeAccessGranted') || 'Free access ON'
                      : t('freeAccess') || 'Free access OFF'}
                  </Text>
                </TouchableOpacity>
                {isEdit && plans.length ? (
                  <>
                    <Text style={styles.label}>{t('assignPlan') || 'Assign plan'}</Text>
                    <View style={styles.chips}>
                      {plans
                        .filter((p) => p.is_active !== 0 && p.is_active !== false)
                        .map((p) => (
                          <TouchableOpacity
                            key={p.id}
                            style={[
                              styles.chip,
                              String(form.plan_id) === String(p.id) && styles.chipOn,
                            ]}
                            onPress={() => set('plan_id', String(p.id))}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                String(form.plan_id) === String(p.id) && styles.chipTextOn,
                              ]}
                            >
                              {p.name} · {p.amount} RWF / {p.duration_days}d
                            </Text>
                          </TouchableOpacity>
                        ))}
                    </View>
                    <TouchableOpacity
                      style={[styles.resetBtn, { marginBottom: 12 }]}
                      onPress={assignSelectedPlan}
                      disabled={assigningPlan || !form.plan_id}
                    >
                      {assigningPlan ? (
                        <ActivityIndicator color={Colors.primary} />
                      ) : (
                        <Text style={styles.resetBtnText}>
                          {t('assignPlanNow') || 'Assign selected plan'}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </>
                ) : null}

                <Field label={`${t('nationalId')} *`} value={form.national_id} onChange={(v) => set('national_id', v)} />
                <Field
                  label={`${t('licenseNumber')} *`}
                  value={form.license_number}
                  onChange={(v) => set('license_number', v)}
                />
                <Field
                  label={`${t('plateNumber')} *`}
                  value={form.plate_number}
                  onChange={(v) => set('plate_number', v)}
                />
                <Field label={t('motoInfo')} value={form.moto_info} onChange={(v) => set('moto_info', v)} />
                <Text style={styles.label}>{t('motoType')}</Text>
                <View style={styles.chips}>
                  {['fuel', 'electric', 'new'].map((m) => (
                    <TouchableOpacity
                      key={m}
                      style={[styles.chip, form.moto_type === m && styles.chipOn]}
                      onPress={() => set('moto_type', m)}
                    >
                      <Text style={[styles.chipText, form.moto_type === m && styles.chipTextOn]}>{m}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Field label={t('brand') || 'Brand'} value={form.brand} onChange={(v) => set('brand', v)} />
                <Field label="Model" value={form.model} onChange={(v) => set('model', v)} />
                <Field label="Color" value={form.color} onChange={(v) => set('color', v)} />

                <Text style={styles.section}>{t('uploadRiderDocs')}</Text>
                <Text style={styles.hint}>{t('adminDocsHint')}</Text>
                {RIDER_DOC_KINDS.filter((item) => item.kind !== 'avatar').map((item) => {
                  const uri = previewUri(item.kind);
                  const pendingName = pending[item.kind]?.fileName || fileNameFromUri(pending[item.kind]?.uri);
                  return (
                    <View key={item.kind} style={styles.docCard}>
                      <DocumentThumb uri={uri} size={56} round={item.kind === 'avatar'} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.docLabel}>
                          {t(item.labelKey)}
                          {item.optional ? ` (${t('optional')})` : ''}
                        </Text>
                        <Text style={styles.docMeta}>
                          {pendingName || (uri ? t('documentReady') : t('noFileYet'))}
                        </Text>
                        <View style={styles.docBtns}>
                          <TouchableOpacity
                            style={styles.docBtn}
                            onPress={() => pickDoc(item.kind)}
                            disabled={busyKind === item.kind}
                          >
                            {busyKind === item.kind ? (
                              <ActivityIndicator color={Colors.primary} />
                            ) : (
                              <Text style={styles.docBtnText}>{uri ? t('replaceFile') : t('uploadFile')}</Text>
                            )}
                          </TouchableOpacity>
                          {uri ? (
                            <TouchableOpacity
                              style={[styles.docBtn, styles.docBtnOn]}
                              onPress={() => onViewDoc?.(uri, t(item.labelKey))}
                            >
                              <Text style={[styles.docBtnText, { color: '#fff' }]}>{t('viewDocument')}</Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      </View>
                    </View>
                  );
                })}
              </>
            ) : null}

            <TouchableOpacity style={styles.save} onPress={save} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{t('save')}</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancel} onPress={onClose}>
              <Text style={styles.cancelText}>{t('close')}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Field({ label, value, onChange, keyboard, secure }) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard || 'default'}
        secureTextEntry={!!secure}
        autoCapitalize="none"
      />
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(10,12,18,0.55)' },
  sheet: {
    maxHeight: '92%',
    backgroundColor: Colors.background,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 16,
    zIndex: 2,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 20, fontWeight: '800', color: Colors.onSurface, flex: 1 },
  xBtn: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  xText: { fontWeight: '700', color: Colors.muted, fontSize: 12 },
  hint: { color: Colors.muted, marginTop: 6, marginBottom: 10, fontSize: 12, lineHeight: 18 },
  section: { fontWeight: '800', color: Colors.onSurface, marginTop: 16, fontSize: 15 },
  label: { fontWeight: '700', color: Colors.onSurface, marginTop: 10, marginBottom: 6, fontSize: 12 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: Colors.surface,
    color: Colors.onSurface,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontWeight: '700', color: Colors.muted, fontSize: 12, textTransform: 'capitalize' },
  chipTextOn: { color: '#fff' },
  chipLocked: { opacity: 0.45 },
  currentRole: { color: Colors.muted, fontSize: 12, marginBottom: 8 },
  currentRoleVal: { fontWeight: '800', color: Colors.primary },
  roleWarn: {
    marginTop: 8,
    marginBottom: 4,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
  },
  roleWarnText: { color: '#B45309', fontWeight: '700', fontSize: 12, lineHeight: 17 },
  reqBox: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
    marginTop: 4,
  },
  reqItem: { color: Colors.onSurface, fontSize: 12, fontWeight: '600', marginBottom: 4 },
  docCard: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    marginTop: 10,
  },
  docLabel: { fontWeight: '800', color: Colors.onSurface, fontSize: 13 },
  docMeta: { color: Colors.muted, fontSize: 11, marginTop: 2 },
  docBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  docBtn: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: Colors.background,
  },
  docBtnOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  docBtnText: { fontWeight: '800', color: Colors.primary, fontSize: 11 },
  save: {
    marginTop: 22,
    backgroundColor: Colors.primary,
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: { color: '#fff', fontWeight: '800' },
  resetBtn: {
    marginTop: 10,
    backgroundColor: '#0F766E',
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtnText: { color: '#fff', fontWeight: '800' },
  cancel: { marginTop: 10, height: 44, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: Colors.muted, fontWeight: '700' },
});

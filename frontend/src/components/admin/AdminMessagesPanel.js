import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Colors } from '../../constants/brand';
import { adminApi } from '../../services/api';

export default function AdminMessagesPanel({ t, onSaved }) {
  const [audience, setAudience] = useState('riders');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sendInapp, setSendInapp] = useState(true);
  const [sendEmail, setSendEmail] = useState(false);
  const [userQuery, setUserQuery] = useState('');
  const [picked, setPicked] = useState(null);
  const [matches, setMatches] = useState([]);
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [thread, setThread] = useState(null);
  const [reply, setReply] = useState('');

  const load = async () => {
    try {
      const { data } = await adminApi.messages();
      setMessages(data.data.messages || []);
    } catch {
      setMessages([]);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const searchPeople = async (q) => {
    setUserQuery(q);
    if (q.trim().length < 2) {
      setMatches([]);
      return;
    }
    try {
      const { data } = await adminApi.users({
        q: q.trim(),
        role: audience === 'passengers' ? 'passenger' : audience === 'riders' ? 'rider' : 'all',
        limit: 8,
      });
      setMatches(data.data.users || []);
    } catch {
      setMatches([]);
    }
  };

  const send = async () => {
    if (!title.trim() || !body.trim()) {
      Alert.alert(t('error'), t('messageRequired'));
      return;
    }
    if (audience === 'user' && !picked) {
      Alert.alert(t('error'), t('pickOnePerson'));
      return;
    }
    if (!sendInapp && !sendEmail) {
      Alert.alert(t('error'), t('chooseChannel'));
      return;
    }
    setSending(true);
    try {
      const { data } = await adminApi.sendMessage({
        audience,
        user_id: picked?.id,
        title: title.trim(),
        body: body.trim(),
        send_inapp: sendInapp,
        send_email: sendEmail,
      });
      Alert.alert(t('success'), data.message);
      setTitle('');
      setBody('');
      setPicked(null);
      await load();
      onSaved?.();
    } catch (err) {
      Alert.alert(t('error'), err?.response?.data?.message || err.message);
    } finally {
      setSending(false);
    }
  };

  const openThread = async (id) => {
    const next = openId === id ? null : id;
    setOpenId(next);
    setThread(null);
    if (!next) return;
    try {
      const { data } = await adminApi.messageThread(next);
      setThread(data.data);
    } catch {
      setThread(null);
    }
  };

  const sendStaffReply = async (userId) => {
    if (!reply.trim() || !openId) return;
    try {
      await adminApi.replyMessage(openId, { user_id: userId, body: reply.trim() });
      setReply('');
      const { data } = await adminApi.messageThread(openId);
      setThread(data.data);
      Alert.alert(t('success'), t('replySent'));
    } catch (err) {
      Alert.alert(t('error'), err?.response?.data?.message || err.message);
    }
  };

  return (
    <View>
      <Text style={styles.sectionHint}>{t('messagesHint')}</Text>
      <View style={styles.card}>
        <Text style={styles.label}>{t('sendTo')}</Text>
        <View style={styles.chips}>
          {[
            ['riders', t('allRiders')],
            ['passengers', t('allPassengers')],
            ['user', t('onePerson')],
          ].map(([key, label]) => (
            <TouchableOpacity
              key={key}
              style={[styles.chip, audience === key && styles.chipOn]}
              onPress={() => {
                setAudience(key);
                setPicked(null);
                setMatches([]);
              }}
            >
              <Text style={[styles.chipText, audience === key && styles.chipTextOn]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {audience === 'user' ? (
          <>
            <TextInput
              style={styles.input}
              value={userQuery}
              onChangeText={searchPeople}
              placeholder={t('searchPeople')}
              placeholderTextColor={Colors.muted}
            />
            {picked ? (
              <Text style={styles.picked}>
                {picked.full_name} · {picked.role} · {picked.phone}
              </Text>
            ) : null}
            {matches.map((u) => (
              <TouchableOpacity key={u.id} style={styles.match} onPress={() => { setPicked(u); setMatches([]); setUserQuery(u.full_name); }}>
                <Text style={styles.matchText}>
                  {u.full_name} · {u.role} · {u.phone}
                </Text>
              </TouchableOpacity>
            ))}
          </>
        ) : null}

        <Text style={styles.note}>
          {audience === 'passengers' || (audience === 'user' && picked?.role === 'passenger')
            ? t('passengerNoReply')
            : t('riderCanReply')}
        </Text>

        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder={t('messageTitle')}
          placeholderTextColor={Colors.muted}
        />
        <TextInput
          style={[styles.input, styles.area]}
          value={body}
          onChangeText={setBody}
          placeholder={t('messageBody')}
          placeholderTextColor={Colors.muted}
          multiline
        />
        <View style={styles.chips}>
          <TouchableOpacity
            style={[styles.chip, sendInapp && styles.chipOn]}
            onPress={() => setSendInapp((v) => !v)}
          >
            <Text style={[styles.chipText, sendInapp && styles.chipTextOn]}>{t('inAppMessage')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, sendEmail && styles.chipOn]}
            onPress={() => setSendEmail((v) => !v)}
          >
            <Text style={[styles.chipText, sendEmail && styles.chipTextOn]}>{t('emailBroadcast')}</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity style={styles.send} onPress={send} disabled={sending}>
          {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>{t('sendMessage')}</Text>}
        </TouchableOpacity>
      </View>

      {messages.map((m) => (
        <View key={m.id} style={styles.card}>
          <TouchableOpacity onPress={() => openThread(m.id)}>
            <Text style={styles.cardTitle}>{m.title}</Text>
            <Text style={styles.meta}>
              {m.audience} · {m.from_name} · {Number(m.reply_count) || 0} {t('replies')}
            </Text>
            <Text style={styles.bodyPreview} numberOfLines={3}>
              {m.body}
            </Text>
          </TouchableOpacity>
          {openId === m.id && thread ? (
            <View style={{ marginTop: 10 }}>
              {(thread.replies || []).map((r) => (
                <View key={r.id} style={styles.reply}>
                  <Text style={styles.replyName}>
                    {r.from_staff ? t('admin') : r.full_name} · {new Date(r.created_at).toLocaleString()}
                  </Text>
                  <Text style={styles.replyBody}>{r.body}</Text>
                  {!r.from_staff ? (
                    <Text style={styles.meta}>{r.phone}</Text>
                  ) : null}
                </View>
              ))}
              {m.allow_reply ? (
                <>
                  <TextInput
                    style={styles.input}
                    value={reply}
                    onChangeText={setReply}
                    placeholder={t('writeReply')}
                    placeholderTextColor={Colors.muted}
                  />
                  <TouchableOpacity
                    style={styles.send}
                    onPress={() => {
                      const lastRider = [...(thread.replies || [])].reverse().find((x) => !x.from_staff);
                      sendStaffReply(lastRider?.user_id || thread.message?.target_user_id);
                    }}
                  >
                    <Text style={styles.sendText}>{t('reply')}</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <Text style={styles.meta}>{t('passengerNoReply')}</Text>
              )}
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHint: { fontWeight: '700', color: Colors.onSurface, marginBottom: 10 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  label: { fontWeight: '700', color: Colors.onSurface, marginBottom: 8, fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontWeight: '700', color: Colors.muted, fontSize: 12 },
  chipTextOn: { color: '#fff' },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: Colors.background,
    color: Colors.onSurface,
    marginBottom: 8,
  },
  area: { minHeight: 90, textAlignVertical: 'top' },
  note: { color: Colors.muted, fontSize: 12, marginBottom: 8, lineHeight: 18 },
  picked: { color: Colors.primary, fontWeight: '700', marginBottom: 8 },
  match: { paddingVertical: 8 },
  matchText: { color: Colors.onSurface, fontWeight: '600', fontSize: 13 },
  send: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  sendText: { color: '#fff', fontWeight: '800' },
  cardTitle: { fontWeight: '800', color: Colors.onSurface },
  meta: { color: Colors.muted, fontSize: 12, marginTop: 3 },
  bodyPreview: { color: Colors.onSurface, marginTop: 6, fontSize: 13 },
  reply: {
    backgroundColor: Colors.background,
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  replyName: { fontWeight: '700', fontSize: 11, color: Colors.muted },
  replyBody: { marginTop: 4, color: Colors.onSurface },
  link: { color: Colors.primary, fontWeight: '800', marginTop: 6, fontSize: 12 },
});

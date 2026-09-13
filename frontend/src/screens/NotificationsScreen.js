import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  Alert,
} from 'react-native';
import AppHeader from '../components/AppHeader';
import { notificationApi } from '../services/api';
import { Colors } from '../constants/brand';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { localizeNotification } from '../utils/localizeNotification';

export default function NotificationsScreen({ navigation }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    if (!user) {
      setItems([]);
      return;
    }
    setRefreshing(true);
    try {
      const { data } = await notificationApi.list();
      setItems(data.data.notifications || []);
    } catch {
      setItems([]);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const unsub = navigation.addListener('focus', load);
    return unsub;
  }, [navigation, user]);

  return (
    <View style={styles.root}>
      <AppHeader navigation={navigation} title={t('notifications')} />
      <FlatList
        data={items}
        keyExtractor={(i) => String(i.id)}
        contentContainerStyle={{ paddingTop: 110, paddingHorizontal: 18, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        ListHeaderComponent={
          user ? (
            <TouchableOpacity
              style={styles.readAll}
              onPress={async () => {
                try {
                  await notificationApi.readAll();
                  load();
                } catch {
                  /* ignore when logged out / unauthorized */
                }
              }}
            >
              <Text style={styles.readAllText}>{t('markAllRead')}</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.empty}>{t('signIn')}</Text>
          )
        }
        ListEmptyComponent={<Text style={styles.empty}>{t('noNotifications')}</Text>}
        renderItem={({ item }) => {
          let extra = {};
          try {
            extra = typeof item.data_json === 'string' ? JSON.parse(item.data_json || '{}') : item.data_json || {};
          } catch {
            extra = {};
          }
          const shown = localizeNotification(item, t, user?.role);
          const canReply = item.type === 'admin_message' && extra.allow_reply && user?.role === 'rider';
          return (
          <View style={[styles.card, !item.is_read && styles.unread]}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{shown.title}</Text>
                <Text style={styles.body}>{shown.body}</Text>
                <Text style={styles.time}>{new Date(item.created_at).toLocaleString()}</Text>
                {canReply ? (
                  <ReplyBox broadcastId={extra.broadcast_id} t={t} onSent={load} />
                ) : null}
              </View>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={async () => {
                  try {
                    await notificationApi.remove(item.id);
                    load();
                  } catch {
                    /* ignore */
                  }
                }}
              >
                <Text style={styles.deleteText}>{t('delete')}</Text>
              </TouchableOpacity>
            </View>
          </View>
          );
        }}
      />
    </View>
  );
}

function ReplyBox({ broadcastId, t, onSent }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await notificationApi.reply({ broadcast_id: broadcastId, body: text.trim() });
      setText('');
      Alert.alert(t('success'), t('replySent'));
      onSent?.();
    } catch (err) {
      Alert.alert(t('error'), err?.response?.data?.message || err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ marginTop: 10 }}>
      <TextInput
        style={styles.replyInput}
        value={text}
        onChangeText={setText}
        placeholder={t('writeReply')}
        placeholderTextColor={Colors.muted}
      />
      <TouchableOpacity style={styles.replyBtn} onPress={send} disabled={busy}>
        <Text style={styles.replyBtnText}>{t('reply')}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  readAll: { alignSelf: 'flex-end', marginBottom: 12 },
  readAllText: { color: Colors.primary, fontWeight: '700' },
  empty: { color: Colors.muted, textAlign: 'center', marginTop: 40 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  unread: { borderColor: Colors.primary, backgroundColor: Colors.primarySoft || '#E8F5EF' },
  row: { flexDirection: 'row', gap: 10 },
  title: { fontWeight: '800', color: Colors.onSurface },
  body: { color: Colors.muted, marginTop: 4, fontSize: 13 },
  time: { color: Colors.muted, marginTop: 8, fontSize: 11 },
  deleteBtn: { paddingHorizontal: 8, justifyContent: 'center' },
  deleteText: { color: Colors.danger, fontWeight: '700', fontSize: 12 },
  replyInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: Colors.onSurface,
    backgroundColor: Colors.background,
  },
  replyBtn: {
    marginTop: 8,
    alignSelf: 'flex-start',
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  replyBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});

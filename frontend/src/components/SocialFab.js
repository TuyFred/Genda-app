import React, { useState, useRef } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Pressable,
  Platform,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/brand';
import {
  openWhatsAppSupport,
  openInstagram,
  openX,
  openSupportGmail,
} from '../utils/openLinks';
import { elevation } from '../utils/platformStyles';

const ICONS = [
  { key: 'wa', icon: 'whatsapp', color: '#25D366', brand: true, onPress: () => openWhatsAppSupport() },
  { key: 'ig', icon: 'instagram', color: '#E1306C', brand: true, onPress: () => openInstagram() },
  { key: 'mail', icon: 'envelope', color: '#EA4335', onPress: () => openSupportGmail() },
  { key: 'x', icon: 'twitter', color: '#111111', brand: true, onPress: () => openX() },
];

export default function SocialFab() {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    Animated.spring(anim, {
      toValue: next ? 1 : 0,
      friction: 7,
      tension: 80,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };

  return (
    <View
      style={[
        styles.wrap,
        { bottom: Math.max(insets.bottom, 12) + 72, pointerEvents: 'box-none' },
      ]}
    >
      {open && <Pressable style={styles.dismiss} onPress={toggle} />}

      {ICONS.map((item, i) => {
        const translateY = anim.interpolate({
          inputRange: [0, 1],
          outputRange: [0, -(i + 1) * 58],
        });
        const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] });

        return (
          <Animated.View
            key={item.key}
            style={[
              styles.iconWrap,
              {
                opacity: anim,
                transform: [{ translateY }, { scale }],
                pointerEvents: open ? 'auto' : 'none',
              },
            ]}
          >
            <TouchableOpacity
              style={[styles.iconBtn, { backgroundColor: item.color }]}
              onPress={() => {
                item.onPress();
                toggle();
              }}
              activeOpacity={0.85}
            >
              <FontAwesome5 name={item.icon} size={18} color="#fff" {...(item.brand ? { brand: true } : {})} />
            </TouchableOpacity>
          </Animated.View>
        );
      })}

      <TouchableOpacity
        style={[styles.fab, open && styles.fabOpen]}
        onPress={toggle}
        activeOpacity={0.9}
      >
        <FontAwesome5 name={open ? 'times' : 'share-alt'} size={18} color="#fff" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', right: 18, alignItems: 'center', zIndex: 50 },
  dismiss: { position: 'absolute', width: 140, height: 420, bottom: 0, right: -30 },
  iconWrap: { position: 'absolute', bottom: 0, right: 4 },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation(6),
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation(8),
  },
  fabOpen: { backgroundColor: Colors.primaryDeep },
});

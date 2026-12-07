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

/** Side social FAB — brand icons customers recognize. */
const ACTIONS = [
  {
    key: 'wa',
    icon: 'whatsapp',
    brand: true,
    color: '#25D366',
    label: 'WhatsApp',
    onPress: () => openWhatsAppSupport(),
  },
  {
    key: 'ig',
    icon: 'instagram',
    brand: true,
    color: '#E1306C',
    label: 'Instagram',
    onPress: () => openInstagram(),
  },
  {
    key: 'x',
    icon: 'twitter',
    brand: true,
    color: '#1DA1F2',
    label: 'X / Twitter',
    onPress: () => openX(),
  },
  {
    key: 'mail',
    icon: 'envelope',
    brand: false,
    color: '#EA4335',
    label: 'Email',
    onPress: () => openSupportGmail(),
  },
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
        { bottom: Math.max(insets.bottom, 10) + 58, pointerEvents: 'box-none' },
      ]}
    >
      {open ? <Pressable style={styles.dismiss} onPress={toggle} /> : null}

      {ACTIONS.map((item, i) => {
        const translateY = anim.interpolate({
          inputRange: [0, 1],
          outputRange: [0, -(i + 1) * 58],
        });
        const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });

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
              accessibilityLabel={item.label}
            >
              <FontAwesome5
                name={item.icon}
                size={20}
                color="#fff"
                {...(item.brand ? { brand: true } : { solid: true })}
              />
            </TouchableOpacity>
          </Animated.View>
        );
      })}

      <TouchableOpacity
        style={[styles.fab, open && styles.fabOpen]}
        onPress={toggle}
        activeOpacity={0.9}
        accessibilityLabel="Social media"
      >
        <FontAwesome5
          name={open ? 'times' : 'share-alt'}
          size={open ? 18 : 22}
          color="#fff"
          solid
        />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', right: 16, alignItems: 'center', zIndex: 60 },
  dismiss: { position: 'absolute', width: 120, height: 360, bottom: 0, right: -36 },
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
    backgroundColor: Colors.cta,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation(8),
  },
  fabOpen: { backgroundColor: Colors.primaryDeep },
});

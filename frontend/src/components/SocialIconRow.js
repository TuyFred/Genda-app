import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import {
  openWhatsAppSupport,
  openSupportCall,
  openInstagram,
  openX,
  openSupportGmail,
} from '../utils/openLinks';

const ICONS = [
  { key: 'wa', icon: 'whatsapp', color: '#25D366', brand: true, onPress: () => openWhatsAppSupport() },
  { key: 'call', icon: 'phone-alt', color: Colors.primary, onPress: () => openSupportCall() },
  { key: 'ig', icon: 'instagram', color: '#E1306C', brand: true, onPress: () => openInstagram() },
  { key: 'mail', icon: 'envelope', color: '#EA4335', onPress: () => openSupportGmail() },
  { key: 'x', icon: 'twitter', color: '#111111', brand: true, onPress: () => openX() },
];

export default function SocialIconRow({ size = 42 }) {
  return (
    <View style={styles.row}>
      {ICONS.map((item) => (
        <TouchableOpacity
          key={item.key}
          accessibilityRole="button"
          accessibilityLabel={item.key}
          style={[
            styles.btn,
            { width: size, height: size, borderRadius: size / 2, backgroundColor: item.color },
          ]}
          onPress={item.onPress}
          activeOpacity={0.85}
        >
          <FontAwesome5 name={item.icon} size={size * 0.38} color="#fff" {...(item.brand ? { brand: true } : {})} />
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

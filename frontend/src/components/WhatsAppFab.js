import React from 'react';
import { TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/brand';
import { openWhatsAppSupport } from '../utils/openLinks';
import { elevation } from '../utils/platformStyles';

/** Always-visible WhatsApp on the right — support details live on Support screen. */
export default function WhatsAppFab() {
  const insets = useSafeAreaInsets();
  return (
    <TouchableOpacity
      style={[
        styles.fab,
        { bottom: Math.max(insets.bottom, 10) + (Platform.OS === 'web' ? 78 : 70) },
      ]}
      onPress={() => openWhatsAppSupport()}
      activeOpacity={0.9}
      accessibilityRole="button"
      accessibilityLabel="WhatsApp"
    >
      <FontAwesome5 name="whatsapp" brand size={26} color="#fff" />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.whatsapp,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 60,
    ...elevation(8),
  },
});

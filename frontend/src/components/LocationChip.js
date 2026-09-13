import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors } from '../constants/brand';
import { formatAreaLine } from '../utils/placeAddress';

export default function LocationChip({ place, onClose }) {
  if (!place) return null;
  const line = formatAreaLine(place);
  if (!line && !place.name) return null;

  return (
    <View style={styles.chip}>
      <View style={{ flex: 1 }}>
        {place.name ? (
          <Text style={styles.name} numberOfLines={1}>
            {place.name}
          </Text>
        ) : null}
        {line ? (
          <Text style={styles.area} numberOfLines={1}>
            {line}
          </Text>
        ) : null}
      </View>
      {onClose ? (
        <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.close}>×</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'center',
    maxWidth: '92%',
    backgroundColor: 'rgba(26,29,38,0.78)',
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  name: { color: '#fff', fontWeight: '800', fontSize: 11 },
  area: { color: 'rgba(255,255,255,0.82)', fontWeight: '600', fontSize: 10, marginTop: 1 },
  close: { color: 'rgba(255,255,255,0.7)', fontWeight: '800', fontSize: 16, paddingLeft: 4 },
});

import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { isImageUri, formatLabel } from '../utils/fileType';

export default function DocumentThumb({ uri, size = 64, round }) {
  if (!uri) {
    return (
      <View style={[styles.box, { width: size, height: size }, round && { borderRadius: size / 2 }]}>
        <FontAwesome5 name="file" size={16} color={Colors.muted} />
      </View>
    );
  }
  if (isImageUri(uri)) {
    return (
      <Image
        source={{ uri }}
        style={[styles.image, { width: size, height: size }, round && { borderRadius: size / 2 }]}
      />
    );
  }
  const label = formatLabel(uri);
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <FontAwesome5 name={label === 'PDF' ? 'file-pdf' : 'file-alt'} size={18} color={Colors.primary} />
      <Text style={styles.ext}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: { borderRadius: 10, backgroundColor: Colors.border },
  box: {
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
  },
  ext: { fontSize: 9, fontWeight: '800', color: Colors.primary },
});

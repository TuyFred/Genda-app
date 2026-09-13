import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { formatAreaLine } from '../utils/placeAddress';

export default function TripRoutePopup({ t, fromPlace, toPlace, arrived, live = true }) {
  if (!fromPlace && !toPlace) return null;
  const fromArea = formatAreaLine(fromPlace);
  const toArea = formatAreaLine(toPlace);

  return (
    <View style={styles.box}>
      <View style={styles.top}>
        {live ? <Text style={styles.live}>● {t('liveOnline')}</Text> : null}
        {arrived ? <Text style={styles.arrived}>{t('arrivedHereTitle')}</Text> : null}
      </View>
      {fromPlace ? (
        <View style={styles.row}>
          <Text style={styles.k}>{t('tripFrom')}</Text>
          <View style={styles.vals}>
            <Text style={styles.v} numberOfLines={1}>
              {fromPlace.name || fromPlace.label || t('yourLiveLocation')}
            </Text>
            {fromArea ? (
              <Text style={styles.a} numberOfLines={1}>
                {fromArea}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
      {toPlace ? (
        <View style={styles.row}>
          <Text style={styles.k}>{t('tripTo')}</Text>
          <View style={styles.vals}>
            <Text style={styles.v} numberOfLines={1}>
              {toPlace.name || toPlace.label || t('destination')}
            </Text>
            {toArea ? (
              <Text style={styles.a} numberOfLines={1}>
                {toArea}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignSelf: 'center',
    width: '94%',
    maxWidth: 360,
    backgroundColor: 'rgba(26,29,38,0.86)',
    borderRadius: 12,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  live: { color: '#4ADE80', fontSize: 9, fontWeight: '800', letterSpacing: 0.3 },
  arrived: { color: '#FFB800', fontSize: 9, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 8, marginTop: 2 },
  k: { color: 'rgba(255,255,255,0.55)', fontSize: 9, fontWeight: '800', width: 36, marginTop: 1 },
  vals: { flex: 1 },
  v: { color: '#fff', fontSize: 11, fontWeight: '700' },
  a: { color: 'rgba(255,255,255,0.78)', fontSize: 9, fontWeight: '600', marginTop: 1 },
});

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Colors } from '../../constants/brand';
import { useLanguage } from '../../context/LanguageContext';
import { ADMIN_PAGE_SIZE } from '../../constants/admin';

function pageWindow(current, totalPages) {
  const span = 5;
  let start = Math.max(1, current - 2);
  let end = Math.min(totalPages, start + span - 1);
  start = Math.max(1, end - span + 1);
  const out = [];
  for (let i = start; i <= end; i += 1) out.push(i);
  return out;
}

export default function AdminPager({
  page = 1,
  pages = 1,
  total = 0,
  limit = ADMIN_PAGE_SIZE,
  onChange,
  label = '',
}) {
  const { t } = useLanguage();
  const safePages = Math.max(1, Number(pages) || 1);
  const safePage = Math.min(Math.max(1, Number(page) || 1), safePages);
  const start = total ? (safePage - 1) * limit + 1 : 0;
  const end = Math.min(safePage * limit, total);
  const itemLabel = label || t('trips');
  const go = (n) => {
    const next = Math.min(safePages, Math.max(1, n));
    if (next !== safePage) onChange?.(next);
  };

  return (
    <View style={styles.box}>
      <Text style={styles.meta}>
        {total
          ? `${t('pagerOf', { start, end, total, label: itemLabel })} · ${t('pagerPerPage', { n: limit })}`
          : t('pagerEmpty', { label: itemLabel })}
      </Text>
      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.nav, safePage <= 1 && styles.disabled]}
          disabled={safePage <= 1}
          onPress={() => go(1)}
        >
          <Text style={[styles.navText, safePage <= 1 && styles.navTextOff]}>«</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.nav, safePage <= 1 && styles.disabled]}
          disabled={safePage <= 1}
          onPress={() => go(safePage - 1)}
        >
          <Text style={[styles.navText, safePage <= 1 && styles.navTextOff]}>‹</Text>
        </TouchableOpacity>
        {pageWindow(safePage, safePages).map((n) => (
          <TouchableOpacity
            key={n}
            style={[styles.num, n === safePage && styles.numOn]}
            onPress={() => go(n)}
          >
            <Text style={[styles.numText, n === safePage && styles.numTextOn]}>{n}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          style={[styles.nav, safePage >= safePages && styles.disabled]}
          disabled={safePage >= safePages}
          onPress={() => go(safePage + 1)}
        >
          <Text style={[styles.navText, safePage >= safePages && styles.navTextOff]}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.nav, safePage >= safePages && styles.disabled]}
          disabled={safePage >= safePages}
          onPress={() => go(safePages)}
        >
          <Text style={[styles.navText, safePage >= safePages && styles.navTextOff]}>»</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginVertical: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    ...(Platform.OS === 'web' ? { boxShadow: '0 1px 2px rgba(17,24,39,0.04)' } : null),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  nav: {
    minWidth: 34,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.45 },
  navText: { color: Colors.onSurface, fontWeight: '700', fontSize: 14 },
  navTextOff: { color: Colors.muted },
  num: {
    minWidth: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  numOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  numText: { color: Colors.onSurface, fontWeight: '700', fontSize: 13 },
  numTextOn: { color: '#fff' },
  meta: { color: Colors.muted, fontWeight: '600', fontSize: 12, textAlign: 'center' },
});

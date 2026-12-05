import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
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
          <Text style={styles.navText}>«</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.nav, safePage <= 1 && styles.disabled]}
          disabled={safePage <= 1}
          onPress={() => go(safePage - 1)}
        >
          <Text style={styles.navText}>‹</Text>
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
          <Text style={styles.navText}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.nav, safePage >= safePages && styles.disabled]}
          disabled={safePage >= safePages}
          onPress={() => go(safePages)}
        >
          <Text style={styles.navText}>»</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginVertical: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  nav: {
    minWidth: 36,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { backgroundColor: Colors.border },
  navText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  num: {
    minWidth: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  numOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  numText: { color: Colors.onSurface, fontWeight: '800' },
  numTextOn: { color: '#fff' },
  meta: { color: Colors.muted, fontWeight: '700', fontSize: 12, textAlign: 'center' },
});

import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import DatePickerField from './DatePickerField';
import { parseYmd } from '../utils/dates';

const PERIODS = [
  { key: 'all', labelKey: 'filterAll' },
  { key: 'today', labelKey: 'filterToday' },
  { key: 'week', labelKey: 'filterWeek' },
  { key: 'month', labelKey: 'filterMonth' },
  { key: 'year', labelKey: 'filterYear' },
];

/**
 * Compact date filter for Admin / History — laptop-friendly widths.
 */
export default function DateFilterBar({
  t,
  period = 'all',
  onPeriod,
  from = '',
  to = '',
  onFrom,
  onTo,
  lang = 'en',
  compact = true,
}) {
  const { width } = useWindowDimensions();
  const isLaptop = width >= 960;

  const selectPeriod = (key) => {
    onFrom?.('');
    onTo?.('');
    onPeriod?.(key);
  };

  const setFrom = (value) => {
    onPeriod?.('all');
    if (value && to && parseYmd(value) > parseYmd(to)) {
      onTo?.(value);
    }
    onFrom?.(value);
  };

  const setTo = (value) => {
    onPeriod?.('all');
    if (value && from && parseYmd(value) < parseYmd(from)) {
      onFrom?.(value);
    }
    onTo?.(value);
  };

  const hasCustom = !!(from || to);

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact, isLaptop && styles.wrapLaptop]}>
      <View style={[styles.topRow, isLaptop && styles.topRowLaptop]}>
        <View style={styles.headLeft}>
          <FontAwesome5 name="calendar-check" size={11} color={Colors.primary} />
          <Text style={styles.headTitle}>{t('reportRange') || 'Date range'}</Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          style={isLaptop ? styles.chipsScrollLaptop : undefined}
        >
          {PERIODS.map((p) => {
            const on = period === p.key && !from && !to;
            return (
              <TouchableOpacity
                key={p.key}
                style={[styles.chip, on && styles.chipOn]}
                onPress={() => selectPeriod(p.key)}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{t(p.labelKey)}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {hasCustom ? (
          <TouchableOpacity
            style={styles.clearAll}
            onPress={() => {
              onFrom?.('');
              onTo?.('');
              onPeriod?.('all');
            }}
          >
            <Text style={styles.clearAllText}>{t('clear') || 'Clear'}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={[styles.dates, isLaptop && styles.datesLaptop]}>
        <DatePickerField
          label={t('dateFrom')}
          value={from}
          onChange={setFrom}
          placeholder={t('pickDate')}
          maximumDate={to ? parseYmd(to) || new Date() : new Date()}
          lang={lang}
          todayLabel={t('filterToday')}
          clearLabel={t('clear') || 'Clear'}
          doneLabel={t('done')}
          compact={compact}
          fieldMaxWidth={isLaptop ? 180 : undefined}
        />
        <Text style={styles.dashText}>–</Text>
        <DatePickerField
          label={t('dateTo')}
          value={to}
          onChange={setTo}
          placeholder={t('pickDate')}
          minimumDate={from ? parseYmd(from) : undefined}
          maximumDate={new Date()}
          lang={lang}
          todayLabel={t('filterToday')}
          clearLabel={t('clear') || 'Clear'}
          doneLabel={t('done')}
          compact={compact}
          fieldMaxWidth={isLaptop ? 180 : undefined}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 12,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    ...(Platform.OS === 'web' ? { boxShadow: '0 1px 2px rgba(17,24,39,0.04)' } : null),
  },
  wrapCompact: { padding: 10, borderRadius: 10 },
  wrapLaptop: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    maxWidth: 720,
  },
  topRow: {
    marginBottom: 10,
    gap: 8,
  },
  topRowLaptop: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  headLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.muted,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  clearAll: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#F3F4F6',
  },
  clearAllText: { fontSize: 11, fontWeight: '700', color: Colors.muted },
  chips: { alignItems: 'center', paddingRight: 4 },
  chipsScrollLaptop: { flexGrow: 0 },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 6,
    marginRight: 6,
    backgroundColor: '#F9FAFB',
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { color: Colors.onSurface, fontWeight: '700', fontSize: 11 },
  chipTextOn: { color: '#fff' },
  dates: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  datesLaptop: {
    flexWrap: 'nowrap',
    alignSelf: 'flex-start',
    maxWidth: 400,
  },
  dashText: {
    color: Colors.muted,
    fontWeight: '700',
    fontSize: 14,
    paddingTop: 8,
  },
});

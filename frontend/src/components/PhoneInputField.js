import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { DEFAULT_COUNTRY, searchCountries } from '../constants/countries';
import { composeE164, displayInternationalPhone, splitPhone } from '../utils/phone';

/**
 * Country + national number. Uses an inline dropdown (not a nested Modal)
 * so it works inside AuthModal on web.
 */
export default function PhoneInputField({ label, value, onChangeE164, hint, t, onFocus, error }) {
  const { width, height } = useWindowDimensions();
  const parsed = splitPhone(value);
  const [country, setCountry] = useState(parsed.country || DEFAULT_COUNTRY);
  const [national, setNational] = useState(parsed.national);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const stored = String(value || '').replace(/\D/g, '');
    const current = composeE164(country, national);
    if (!stored || stored === current) return;
    const next = splitPhone(value, DEFAULT_COUNTRY);
    setCountry(next.country);
    setNational(next.national);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync from parent only
  }, [value]);

  const matches = useMemo(() => searchCountries(query), [query]);
  const preview = displayInternationalPhone(composeE164(country, national) || value);
  const listMax = Math.min(320, Math.max(180, height * 0.35));
  const compact = width < 420;

  const emit = (nextCountry, nextNational) => {
    onChangeE164?.(composeE164(nextCountry, nextNational), nextCountry);
  };

  const pickCountry = (c) => {
    setCountry(c);
    setQuery('');
    setOpen(false);
    emit(c, national);
  };

  const onNational = (text) => {
    const cleaned = String(text || '').replace(/[^\d+\s-]/g, '');
    setNational(cleaned);
    const digits = cleaned.replace(/\D/g, '');
    if (digits.length >= 8 && !digits.startsWith('0')) {
      const detected = splitPhone(digits, country);
      if (
        detected.country?.iso &&
        detected.country.iso !== country.iso &&
        digits.startsWith(detected.country.dial)
      ) {
        setCountry(detected.country);
        setNational(detected.national);
        emit(detected.country, detected.national);
        return;
      }
    }
    emit(country, cleaned);
  };

  return (
    <View style={[styles.wrap, open && styles.wrapOpen]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}

      <View style={[styles.numberRow, compact && styles.numberRowStack]}>
        <TouchableOpacity
          style={[styles.countryBtn, compact && styles.countryBtnFull, error && styles.fieldError]}
          onPress={() => {
            setOpen((v) => !v);
            setQuery('');
          }}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={t?.('searchCountry') || 'Select country'}
        >
          <Text style={styles.countryDial}>+{country.dial}</Text>
          <Text style={styles.countryName} numberOfLines={1}>
            {country.name}
          </Text>
          <FontAwesome5
            name={open ? 'chevron-up' : 'chevron-down'}
            size={11}
            color={Colors.muted}
          />
        </TouchableOpacity>

        <TextInput
          style={[styles.number, compact && styles.numberFull, error && styles.fieldError]}
          value={national}
          onChangeText={onNational}
          keyboardType="phone-pad"
          placeholder="7xx xxx xxx"
          placeholderTextColor={Colors.muted}
          onFocus={() => {
            setOpen(false);
            onFocus?.();
          }}
        />
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {open ? (
        <View style={[styles.dropdown, { maxHeight: listMax }]}>
          <TextInput
            style={styles.sheetSearch}
            value={query}
            onChangeText={setQuery}
            placeholder={t?.('searchCountry') || 'Type country name'}
            placeholderTextColor={Colors.muted}
            autoFocus={Platform.OS !== 'web'}
            autoCapitalize="words"
          />
          <FlatList
            data={matches}
            keyExtractor={(item) => item.iso}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            style={{ maxHeight: listMax - 56 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.row, item.iso === country.iso && styles.rowOn]}
                onPress={() => pickCountry(item)}
              >
                <Text style={styles.rowName}>{item.name}</Text>
                <Text style={styles.rowDial}>+{item.dial}</Text>
              </TouchableOpacity>
            )}
            ListEmptyComponent={
              <Text style={styles.empty}>{t?.('noCountryMatch') || 'No country found'}</Text>
            }
          />
        </View>
      ) : null}

      {preview ? <Text style={styles.preview}>{preview}</Text> : null}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12, zIndex: 1 },
  wrapOpen: { zIndex: 40 },
  label: { fontSize: 12, fontWeight: '700', color: Colors.muted, marginBottom: 6 },
  numberRow: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  numberRowStack: { flexDirection: 'column' },
  countryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    maxWidth: 168,
    minWidth: 118,
  },
  countryBtnFull: { maxWidth: '100%', width: '100%' },
  countryName: { flex: 1, fontSize: 13, fontWeight: '700', color: Colors.onSurface },
  countryDial: { fontSize: 15, fontWeight: '800', color: Colors.primary },
  fieldError: {
    borderColor: Colors.danger,
    backgroundColor: 'rgba(229,72,77,0.05)',
  },
  errorText: {
    marginTop: 6,
    color: Colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  number: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 17,
    fontWeight: '700',
    color: Colors.onSurface,
    backgroundColor: Colors.surface,
    letterSpacing: 0.4,
    minWidth: 0,
  },
  numberFull: { width: '100%' },
  dropdown: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    overflow: 'hidden',
    ...Platform.select({
      web: { boxShadow: '0 10px 28px rgba(26,29,38,0.14)' },
      default: {
        shadowColor: '#1A1D26',
        shadowOpacity: 0.12,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
        elevation: 6,
      },
    }),
  },
  sheetSearch: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.onSurface,
    backgroundColor: Colors.background,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  rowOn: { backgroundColor: Colors.primarySoft || '#F0ECFF' },
  rowName: { fontWeight: '700', color: Colors.onSurface, flex: 1, marginRight: 8 },
  rowDial: { fontWeight: '800', color: Colors.primary },
  empty: { color: Colors.muted, textAlign: 'center', padding: 16 },
  preview: {
    marginTop: 8,
    fontSize: 15,
    fontWeight: '800',
    color: Colors.onSurface,
    letterSpacing: 0.3,
  },
  hint: { color: Colors.muted, fontSize: 12, marginTop: 6, lineHeight: 16 },
});

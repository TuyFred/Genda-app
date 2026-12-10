import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { DEFAULT_COUNTRY, searchCountries } from '../constants/countries';
import { composeE164, splitPhone } from '../utils/phone';

/**
 * Unified country dial + national number — one clear phone bar.
 */
export default function PhoneInputField({ label, value, onChangeE164, t, onFocus, error }) {
  const { height } = useWindowDimensions();
  const parsed = splitPhone(value);
  const [country, setCountry] = useState(parsed.country || DEFAULT_COUNTRY);
  const [national, setNational] = useState(parsed.national);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const stored = String(value || '').replace(/\D/g, '');
    const current = composeE164(country, national);
    if (!stored || stored === current) return;
    const next = splitPhone(value, DEFAULT_COUNTRY);
    setCountry(next.country);
    setNational(next.national);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const matches = useMemo(() => searchCountries(query), [query]);
  const listMax = Math.min(280, Math.max(160, height * 0.32));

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

      <View
        style={[
          styles.bar,
          focused && styles.barFocused,
          error && styles.barError,
        ]}
      >
        <TouchableOpacity
          style={styles.countryBtn}
          onPress={() => {
            setOpen((v) => !v);
            setQuery('');
          }}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={`Country code +${country.dial}`}
        >
          <Text style={styles.flagHint}>{country.iso || 'RW'}</Text>
          <Text style={styles.countryDial}>+{country.dial}</Text>
          <FontAwesome5
            name={open ? 'chevron-up' : 'chevron-down'}
            size={10}
            color={Colors.primary}
          />
        </TouchableOpacity>

        <View style={styles.sep} />

        <TextInput
          style={styles.number}
          value={national}
          onChangeText={onNational}
          keyboardType="phone-pad"
          placeholder="7xx xxx xxx"
          placeholderTextColor={Colors.muted}
          underlineColorAndroid="transparent"
          textAlignVertical="center"
          selectionColor={Colors.primary}
          textContentType="telephoneNumber"
          autoComplete="tel"
          importantForAutofill="yes"
          onFocus={() => {
            setFocused(true);
            setOpen(false);
            onFocus?.();
          }}
          onBlur={() => setFocused(false)}
        />
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {open ? (
        <View style={[styles.dropdown, { maxHeight: listMax }]}>
          <TextInput
            style={styles.sheetSearch}
            value={query}
            onChangeText={setQuery}
            placeholder={t?.('searchCountry') || 'Search country'}
            placeholderTextColor={Colors.muted}
            autoFocus={Platform.OS !== 'web'}
            autoCapitalize="words"
          />
          <ScrollView
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            style={{ maxHeight: listMax - 52 }}
          >
            {matches.length === 0 ? (
              <Text style={styles.empty}>{t?.('noCountryMatch') || 'No country found'}</Text>
            ) : (
              matches.map((item) => (
                <TouchableOpacity
                  key={item.iso}
                  style={[styles.row, item.iso === country.iso && styles.rowOn]}
                  onPress={() => pickCountry(item)}
                >
                  <Text style={styles.rowIso}>{item.iso}</Text>
                  <Text style={styles.rowName}>{item.name}</Text>
                  <Text style={styles.rowDial}>+{item.dial}</Text>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 6, zIndex: 1 },
  wrapOpen: { zIndex: 40 },
  label: { fontSize: 12, fontWeight: '700', color: Colors.muted, marginBottom: 8 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    ...Platform.select({
      web: { outlineStyle: 'none' },
      default: {},
    }),
  },
  barFocused: {
    borderColor: Colors.primary,
    backgroundColor: '#fff',
    ...Platform.select({
      ios: {
        shadowColor: Colors.primary,
        shadowOpacity: 0.16,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
      },
      android: { elevation: 2 },
      web: { boxShadow: '0 0 0 3px rgba(59,125,216,0.18)' },
      default: {},
    }),
  },
  barError: {
    borderColor: Colors.danger,
    backgroundColor: 'rgba(229,72,77,0.04)',
  },
  countryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 10,
    paddingVertical: 12,
    backgroundColor: Colors.primarySoft,
    alignSelf: 'stretch',
    justifyContent: 'center',
    minWidth: 96,
  },
  flagHint: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.primary,
    letterSpacing: 0.4,
  },
  countryDial: { fontSize: 16, fontWeight: '800', color: Colors.primary },
  sep: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: Colors.border,
  },
  number: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 15 : 13,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.4,
    color: Colors.onSurface,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  errorText: { marginTop: 6, color: Colors.danger, fontSize: 12, fontWeight: '600' },
  dropdown: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    overflow: 'hidden',
    ...Platform.select({
      web: { boxShadow: '0 10px 28px rgba(47,106,184,0.14)' },
      default: {
        shadowColor: '#2F6AB8',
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
    backgroundColor: Colors.primarySoft,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    gap: 8,
  },
  rowOn: { backgroundColor: Colors.primarySoft },
  rowIso: {
    width: 28,
    fontSize: 11,
    fontWeight: '800',
    color: Colors.primary,
  },
  rowName: { fontWeight: '700', color: Colors.onSurface, flex: 1, marginRight: 8 },
  rowDial: { fontWeight: '800', color: Colors.primary, fontSize: 15 },
  empty: { color: Colors.muted, textAlign: 'center', padding: 16 },
});

import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Pressable,
  StyleSheet,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { formatNiceDate, monthTitle, parseYmd, toYmd } from '../utils/dates';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function buildCells(year, month) {
  const first = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < first; i += 1) cells.push(null);
  for (let day = 1; day <= count; day += 1) cells.push(new Date(year, month, day));
  while (cells.length % 7) cells.push(null);
  return cells;
}

/**
 * Compact date field + small calendar popover (phone + laptop).
 */
export default function DatePickerField({
  label,
  value,
  onChange,
  placeholder = 'Select date',
  maximumDate,
  minimumDate,
  lang = 'en',
  todayLabel = 'Today',
  clearLabel = 'Clear',
  doneLabel = 'Done',
  compact = false,
  /** Cap field width on laptop so From/To don't stretch full page */
  fieldMaxWidth,
}) {
  const { width } = useWindowDimensions();
  const isLaptop = width >= 960;
  const selected = parseYmd(value);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('days');
  const [cursor, setCursor] = useState(() => selected || new Date());

  const cells = useMemo(
    () => buildCells(cursor.getFullYear(), cursor.getMonth()),
    [cursor]
  );

  const todayYmd = toYmd(new Date());
  const max = startOfDay(maximumDate || new Date(2100, 11, 31));
  const min = startOfDay(minimumDate || new Date(2020, 0, 1));

  // Fixed small calendar on all screens — readable on laptop, not huge
  const sheetWidth = isLaptop ? 272 : Math.min(256, Math.max(228, width - 48));
  const cellSize = Math.floor((sheetWidth - 24) / 7);

  const openPicker = () => {
    setCursor(selected || new Date());
    setMode('days');
    setOpen(true);
  };

  const pick = (date) => {
    const d = startOfDay(date);
    if (d < min || d > max) return;
    onChange?.(toYmd(d));
    setOpen(false);
  };

  const shiftMonth = (delta) => {
    setCursor((d) => new Date(d.getFullYear(), d.getMonth() + delta, 1));
  };

  const shiftYear = (delta) => {
    setCursor((d) => new Date(d.getFullYear() + delta, d.getMonth(), 1));
  };

  const years = useMemo(() => {
    const center = cursor.getFullYear();
    const list = [];
    for (let y = center - 5; y <= center + 6; y += 1) list.push(y);
    return list;
  }, [cursor]);

  const fieldStyle = [
    styles.field,
    compact && styles.fieldCompact,
    isLaptop && styles.fieldLaptop,
    fieldMaxWidth ? { maxWidth: fieldMaxWidth, flexGrow: 0, flexBasis: fieldMaxWidth } : null,
    isLaptop && !fieldMaxWidth ? { maxWidth: 190, flexGrow: 0, flexBasis: 190 } : null,
  ];

  return (
    <>
      <TouchableOpacity style={fieldStyle} onPress={openPicker} activeOpacity={0.88}>
        <View style={[styles.iconWrap, compact && styles.iconWrapCompact]}>
          <FontAwesome5 name="calendar-alt" size={compact ? 11 : 12} color={Colors.primary} />
        </View>
        <View style={styles.textWrap}>
          {label ? <Text style={styles.label}>{label}</Text> : null}
          <Text
            style={[styles.value, !value && styles.placeholder, compact && styles.valueCompact]}
            numberOfLines={1}
          >
            {value ? formatNiceDate(value, lang) : placeholder}
          </Text>
        </View>
        {value ? (
          <TouchableOpacity
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            onPress={() => onChange?.('')}
          >
            <FontAwesome5 name="times" size={11} color={Colors.muted} />
          </TouchableOpacity>
        ) : (
          <FontAwesome5 name="chevron-down" size={10} color={Colors.muted} />
        )}
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={[styles.backdrop, isLaptop && styles.backdropLaptop]} onPress={() => setOpen(false)}>
          <Pressable
            style={[styles.sheet, { width: sheetWidth }, isLaptop && styles.sheetLaptop]}
            onPress={(e) => e?.stopPropagation?.()}
          >
            <View style={styles.sheetTop}>
              <Text style={styles.sheetTitle} numberOfLines={1}>
                {label || placeholder}
              </Text>
              <TouchableOpacity style={styles.closeX} onPress={() => setOpen(false)}>
                <FontAwesome5 name="times" size={10} color={Colors.muted} />
              </TouchableOpacity>
            </View>

            <View style={styles.sheetHead}>
              <TouchableOpacity
                style={styles.nav}
                onPress={() => (mode === 'years' ? shiftYear(-12) : shiftMonth(-1))}
              >
                <FontAwesome5 name="chevron-left" size={11} color={Colors.onSurface} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.monthBtn}
                onPress={() =>
                  setMode((m) => (m === 'days' ? 'months' : m === 'months' ? 'years' : 'days'))
                }
              >
                <Text style={styles.month} numberOfLines={1}>
                  {mode === 'years'
                    ? `${years[0]}–${years[years.length - 1]}`
                    : mode === 'months'
                      ? String(cursor.getFullYear())
                      : monthTitle(cursor, lang)}
                </Text>
                <FontAwesome5
                  name={mode === 'days' ? 'caret-down' : 'caret-up'}
                  size={9}
                  color={Colors.primary}
                />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.nav}
                onPress={() => (mode === 'years' ? shiftYear(12) : shiftMonth(1))}
              >
                <FontAwesome5 name="chevron-right" size={11} color={Colors.onSurface} />
              </TouchableOpacity>
            </View>

            {mode === 'days' ? (
              <>
                <View style={[styles.weekRow, { width: cellSize * 7 }]}>
                  {WEEKDAYS.map((d) => (
                    <Text key={d} style={[styles.weekday, { width: cellSize }]}>
                      {d}
                    </Text>
                  ))}
                </View>
                <View style={[styles.grid, { width: cellSize * 7 }]}>
                  {cells.map((date, i) => {
                    if (!date) {
                      return (
                        <View
                          key={`e-${i}`}
                          style={[styles.cell, { width: cellSize, height: cellSize - 2 }]}
                        />
                      );
                    }
                    const ymd = toYmd(date);
                    const isSelected = ymd === value;
                    const isToday = ymd === todayYmd;
                    const disabled = startOfDay(date) < min || startOfDay(date) > max;
                    return (
                      <TouchableOpacity
                        key={ymd}
                        style={[
                          styles.cell,
                          { width: cellSize, height: cellSize - 2 },
                          isSelected && styles.cellOn,
                          isToday && !isSelected && styles.cellToday,
                        ]}
                        disabled={disabled}
                        onPress={() => pick(date)}
                      >
                        <Text
                          style={[
                            styles.day,
                            isSelected && styles.dayOn,
                            isToday && !isSelected && styles.dayToday,
                            disabled && styles.dayOff,
                          ]}
                        >
                          {date.getDate()}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            ) : null}

            {mode === 'months' ? (
              <View style={styles.monthGrid}>
                {MONTHS_SHORT.map((m, idx) => {
                  const on = cursor.getMonth() === idx;
                  return (
                    <TouchableOpacity
                      key={m}
                      style={[styles.monthCell, on && styles.monthCellOn]}
                      onPress={() => {
                        setCursor(new Date(cursor.getFullYear(), idx, 1));
                        setMode('days');
                      }}
                    >
                      <Text style={[styles.monthCellText, on && styles.monthCellTextOn]}>{m}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}

            {mode === 'years' ? (
              <View style={styles.monthGrid}>
                {years.map((y) => {
                  const on = cursor.getFullYear() === y;
                  return (
                    <TouchableOpacity
                      key={y}
                      style={[styles.monthCell, on && styles.monthCellOn]}
                      onPress={() => {
                        setCursor(new Date(y, cursor.getMonth(), 1));
                        setMode('months');
                      }}
                    >
                      <Text style={[styles.monthCellText, on && styles.monthCellTextOn]}>{y}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}

            <View style={styles.actions}>
              {value ? (
                <TouchableOpacity
                  style={styles.ghostBtn}
                  onPress={() => {
                    onChange?.('');
                    setOpen(false);
                  }}
                >
                  <Text style={styles.ghostText}>{clearLabel}</Text>
                </TouchableOpacity>
              ) : (
                <View style={{ flex: 1 }} />
              )}
              <TouchableOpacity
                style={styles.todayBtn}
                onPress={() => {
                  const now = startOfDay(new Date());
                  const capped = now > max ? max : now < min ? min : now;
                  pick(capped);
                }}
              >
                <Text style={styles.todayText}>{todayLabel}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.doneBtn} onPress={() => setOpen(false)}>
                <Text style={styles.doneText}>{doneLabel}</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: 40,
  },
  fieldCompact: {
    minHeight: 36,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  fieldLaptop: {
    minHeight: 38,
  },
  iconWrap: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapCompact: { width: 22, height: 22, borderRadius: 6 },
  textWrap: { flex: 1, minWidth: 0 },
  label: {
    fontSize: 9,
    fontWeight: '800',
    color: Colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  value: { fontSize: 12, fontWeight: '700', color: Colors.onSurface },
  valueCompact: { fontSize: 12 },
  placeholder: { color: Colors.muted, fontWeight: '600' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17,24,39,0.35)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  backdropLaptop: {
    backgroundColor: 'rgba(17,24,39,0.28)',
    ...(Platform.OS === 'web' ? { cursor: 'default' } : null),
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 12px 32px rgba(17,24,39,0.18)', border: '1px solid #E8EAF0' }
      : {
          shadowColor: '#111827',
          shadowOpacity: 0.16,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 8 },
          elevation: 10,
        }),
  },
  sheetLaptop: {
    borderRadius: 14,
    padding: 14,
  },
  sheetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    width: '100%',
  },
  sheetTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.muted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    flex: 1,
    paddingRight: 8,
  },
  closeX: {
    width: 26,
    height: 26,
    borderRadius: 7,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    width: '100%',
  },
  nav: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    maxWidth: 160,
  },
  month: { fontSize: 13, fontWeight: '800', color: Colors.onSurface },
  weekRow: { flexDirection: 'row', marginBottom: 2 },
  weekday: {
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '800',
    color: Colors.muted,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellOn: {
    backgroundColor: Colors.primary,
    borderRadius: 7,
  },
  cellToday: {
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: 7,
  },
  day: { fontSize: 12, fontWeight: '700', color: Colors.onSurface },
  dayOn: { color: '#fff' },
  dayToday: { color: Colors.primary },
  dayOff: { color: '#D1D5DB' },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingVertical: 4,
    width: '100%',
  },
  monthCell: {
    width: '30%',
    flexGrow: 1,
    paddingVertical: 9,
    borderRadius: 7,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  monthCellOn: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  monthCellText: { fontWeight: '700', color: Colors.onSurface, fontSize: 12 },
  monthCellTextOn: { color: '#fff' },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    width: '100%',
  },
  ghostBtn: { flex: 1, paddingVertical: 5 },
  ghostText: { color: Colors.muted, fontWeight: '700', fontSize: 11 },
  todayBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 7,
    backgroundColor: Colors.primarySoft,
  },
  todayText: { color: Colors.primary, fontWeight: '800', fontSize: 11 },
  doneBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 7,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  doneText: { color: '#fff', fontWeight: '800', fontSize: 11 },
});

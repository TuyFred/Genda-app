import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import en from '../i18n/en';
import rw from '../i18n/rw';

const LanguageContext = createContext(null);
const STORAGE_KEY = 'kigalimoto_lang';

const DICTS = { en, rw };

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState('en');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
        if (saved === 'en' || saved === 'rw') setLangState(saved);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const setLanguage = useCallback(async (next) => {
    if (next !== 'en' && next !== 'rw') return;
    setLangState(next);
    await AsyncStorage.setItem(STORAGE_KEY, next);
  }, []);

  const t = useMemo(() => {
    const dict = DICTS[lang] || en;
    return (key, vars) => {
      let text = dict[key] ?? en[key] ?? key;
      if (vars && typeof text === 'string') {
        Object.keys(vars).forEach((k) => {
          text = text.replace(new RegExp(`{{${k}}}`, 'g'), String(vars[k]));
        });
      }
      return text;
    };
  }, [lang]);

  const value = useMemo(
    () => ({ lang, setLanguage, t, ready }),
    [lang, setLanguage, t, ready]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}

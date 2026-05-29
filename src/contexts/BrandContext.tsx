import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { settingsApi } from '../api';

interface BrandContextType {
  title: string;
  subtitle: string;
  updateBrand: (title: string, subtitle?: string) => void;
}

const BrandContext = createContext<BrandContextType>({
  title: 'AI智能排班系统',
  subtitle: '',
  updateBrand: () => {},
});

export function BrandProvider({ children }: { children: React.ReactNode }) {
  const [title, setTitle] = useState(() => localStorage.getItem('brand_title') || 'AI智能排班系统');
  const [subtitle, setSubtitle] = useState(() => localStorage.getItem('brand_subtitle') || '');

  useEffect(() => {
    settingsApi.getLoginSettings().then(res => {
      if (res.code === 0 && res.data) {
        if (res.data.login_title) {
          setTitle(res.data.login_title);
          localStorage.setItem('brand_title', res.data.login_title);
        }
        if (res.data.login_subtitle) {
          setSubtitle(res.data.login_subtitle);
          localStorage.setItem('brand_subtitle', res.data.login_subtitle);
        }
      }
    }).catch(() => {});
  }, []);

  const updateBrand = useCallback((newTitle: string, newSubtitle?: string) => {
    setTitle(newTitle);
    localStorage.setItem('brand_title', newTitle);
    if (newSubtitle !== undefined) {
      setSubtitle(newSubtitle);
      localStorage.setItem('brand_subtitle', newSubtitle);
    }
  }, []);

  return (
    <BrandContext.Provider value={{ title, subtitle, updateBrand }}>
      {children}
    </BrandContext.Provider>
  );
}

export function useBrand() {
  return useContext(BrandContext);
}

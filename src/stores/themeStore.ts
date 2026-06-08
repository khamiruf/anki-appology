import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemePreference = 'system' | 'light' | 'dark';

interface ThemeStore {
  preference: ThemePreference;
  loaded: boolean;
  load: () => Promise<void>;
  setPreference: (p: ThemePreference) => void;
}

const STORAGE_KEY = 'theme_preference';

export const useThemeStore = create<ThemeStore>((set) => ({
  preference: 'system',
  loaded: false,
  load: async () => {
    try {
      const val = await AsyncStorage.getItem(STORAGE_KEY);
      if (val === 'light' || val === 'dark' || val === 'system') {
        set({ preference: val, loaded: true });
      } else {
        set({ loaded: true });
      }
    } catch {
      set({ loaded: true });
    }
  },
  setPreference: (p) => {
    set({ preference: p });
    AsyncStorage.setItem(STORAGE_KEY, p).catch(() => {});
  },
}));

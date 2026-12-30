import type { AppLocale } from '../types/book';

export type ResolvedLocale = Exclude<AppLocale, 'auto'>;

export interface LocaleOption {
  id: AppLocale;
  nativeName: string;
  englishName: string;
}

export const SUPPORTED_LOCALES: LocaleOption[] = [
  { id: 'auto', nativeName: '跟随系统 / Auto', englishName: 'System Default' },
  { id: 'zh', nativeName: '简体中文', englishName: 'Simplified Chinese' },
  { id: 'zh-TW', nativeName: '繁體中文', englishName: 'Traditional Chinese' },
  { id: 'en', nativeName: 'English', englishName: 'English' },
  { id: 'ja', nativeName: '日本語', englishName: 'Japanese' },
  { id: 'ko', nativeName: '한국어', englishName: 'Korean' },
  { id: 'es', nativeName: 'Español', englishName: 'Spanish' },
  { id: 'fr', nativeName: 'Français', englishName: 'French' },
  { id: 'de', nativeName: 'Deutsch', englishName: 'German' },
  { id: 'pt', nativeName: 'Português', englishName: 'Portuguese' },
  { id: 'ru', nativeName: 'Русский', englishName: 'Russian' },
  { id: 'ar', nativeName: 'العربية', englishName: 'Arabic' },
  { id: 'it', nativeName: 'Italiano', englishName: 'Italian' },
];

export type PartialLocaleDict = Record<string, string>;

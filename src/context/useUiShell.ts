import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActiveTab, PlayerSettings } from '../types/book';
import type { ToastCenter } from './useToastCenter';
import type { I18nKey, ResolvedLocale } from '../i18n';
import { ensureLocaleLoaded, isLocaleLoaded, resolveLocale, translate } from '../i18n';
import { setRuntimeLocale } from '../i18n/bilingual';
import { isTauriDesktop } from '../utils/nativeFetch';
import { toggleDesktopMiniBar } from '../utils/desktopBridge';
import { syncNativeThemeStyle } from '../utils/nativeBridgeIos';

function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function useUiShell(settings: PlayerSettings, toast: ToastCenter) {
  const { showToast, dismissToast } = toast;
  const [activeTab, setActiveTabState] = useState<ActiveTab>('shelf');
  const previousTabRef = useRef<ActiveTab>('shelf');
  const [isPlayerExpanded, setIsPlayerExpanded] = useState(false);
  const [readerBookId, setReaderBookId] = useState<string | null>(null);
  const [openQuickNoteModal, setOpenQuickNoteModal] = useState(false);
  const [showFloatingMiniBar, setShowFloatingMiniBar] = useState<boolean>(false);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  const setActiveTab = useCallback((tab: ActiveTab) => {
    setActiveTabState((prev) => {
      if (prev !== 'player' && tab === 'player') {
        previousTabRef.current = prev;
      }
      return tab;
    });
  }, []);

  const openImmersivePlayer = useCallback(() => {
    setIsPlayerExpanded(false);
    setActiveTab('player');
  }, [setActiveTab]);

  const closeImmersivePlayer = useCallback(() => {
    setIsPlayerExpanded(false);
    setActiveTabState((cur) => (cur === 'player' ? previousTabRef.current || 'shelf' : cur));
  }, []);

  const openBookReader = useCallback((bookId: string) => {
    setIsPlayerExpanded(false);
    setReaderBookId(bookId);
  }, []);

  const closeBookReader = useCallback(() => {
    setReaderBookId(null);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'paper' | 'sepia' | 'vinyl' =
    settings.theme === 'system' ? (systemPrefersDark ? 'vinyl' : 'paper') : settings.theme;

  const [dictVersion, setDictVersion] = useState(0);
  const resolvedLocale: ResolvedLocale = useMemo(
    () => resolveLocale(settings.locale),
    [settings.locale]
  );

  useEffect(() => {
    if (isLocaleLoaded(resolvedLocale)) return;
    let cancelled = false;
    void ensureLocaleLoaded(resolvedLocale).then((loaded) => {
      if (!cancelled && loaded) {
        setDictVersion((v) => v + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [resolvedLocale]);

  const t = useCallback(
    (key: I18nKey, params?: Record<string, string | number>) => {
      void dictVersion;
      return translate(resolvedLocale, key, params);
    },
    [resolvedLocale, dictVersion]
  );

  useEffect(() => {
    document.documentElement.lang = resolvedLocale === 'en' ? 'en' : 'zh-CN';
    // Keep the non-React `bi()` helper in sync so hook-level toasts follow the UI language.
    setRuntimeLocale(resolvedLocale);
  }, [resolvedLocale]);

  const toggleFloatingMiniBar = useCallback(async () => {
    if (isTauriDesktop()) {
      const next = !showFloatingMiniBar;
      const opened = await toggleDesktopMiniBar(next);
      setShowFloatingMiniBar(opened);
    } else {
      setShowFloatingMiniBar((prev) => !prev);
    }
  }, [showFloatingMiniBar]);

  useEffect(() => {
    const root = document.documentElement;
    const prevTheme = root.getAttribute('data-theme');
    const themeChanged = prevTheme !== resolvedTheme;
    if (themeChanged) {
      root.classList.add('theme-switching');
    }

    root.setAttribute('data-theme', resolvedTheme);
    root.setAttribute('data-accent', settings.accentPreset || 'wave');
    root.style.colorScheme = resolvedTheme === 'vinyl' ? 'dark' : 'light';

    const rgb = settings.customAccentHex ? hexToRgb(settings.customAccentHex) : null;
    if (rgb && settings.customAccentHex) {
      const [r, g, b] = rgb;
      const hoverRgb = [Math.max(0, r - 20), Math.max(0, g - 20), Math.max(0, b - 20)];
      root.style.setProperty('--accent', settings.customAccentHex);
      root.style.setProperty('--accent-hover', `rgb(${hoverRgb[0]}, ${hoverRgb[1]}, ${hoverRgb[2]})`);
      root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.15)`);
      root.style.setProperty('--accent-ring', `rgba(${r}, ${g}, ${b}, 0.32)`);
    } else {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-hover');
      root.style.removeProperty('--accent-soft');
      root.style.removeProperty('--accent-ring');
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        resolvedTheme === 'vinyl' ? '#17191D' : resolvedTheme === 'sepia' ? '#345448' : '#4F46E5'
      );
    }
    syncNativeThemeStyle(resolvedTheme);

    if (themeChanged) {
      void root.offsetHeight;
      const raf = window.requestAnimationFrame(() => {
        root.classList.remove('theme-switching');
      });
      return () => {
        window.cancelAnimationFrame(raf);
        root.classList.remove('theme-switching');
      };
    }
  }, [resolvedTheme, settings.accentPreset, settings.customAccentHex]);

  return {
    activeTab,
    setActiveTab,
    openImmersivePlayer,
    closeImmersivePlayer,
    isPlayerExpanded,
    setIsPlayerExpanded,
    readerBookId,
    openBookReader,
    closeBookReader,
    openQuickNoteModal,
    setOpenQuickNoteModal,
    showFloatingMiniBar,
    toggleFloatingMiniBar,
    resolvedTheme,
    resolvedLocale,
    t,
    showToast,
    dismissToast,
  };
}

export type UiShell = ReturnType<typeof useUiShell>;

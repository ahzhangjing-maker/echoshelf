import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { I18nKey } from '../i18n/index';
import { useModalEscape } from '../hooks/useModalEscape';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { useSwipeDownDismiss } from '../hooks/useSwipeDownDismiss';
import {
  AudioWaveform,
  BarChart3,
  Bookmark,
  BookmarkPlus,
  BookOpen,
  Brain,
  Compass,
  Disc3,
  Drama,
  FolderPlus,
  Gauge,
  HardDrive,
  Headphones,
  Highlighter,
  Info,
  Keyboard,
  Link2,
  ListMusic,
  Maximize2,
  Monitor,
  Moon,
  Music,
  Pause,
  Play,
  RefreshCw,
  Rss,
  ScrollText,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  Timer,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { bi } from '../i18n/bilingual';
import { hasReadableText, loadAllHighlights, setPendingReaderJump } from '../reader/readerPrefs';
import { resolvePlaylistTracks } from '../music/playlistStore';
import type { ActiveTab, AppTheme } from '../types/book';

const PALETTE_RECENT_KEY = 'echoshelf_palette_recent_v1';
const MAX_RECENT_IDS = 8;

function loadRecentPaletteIds(): string[] {
  try {
    const raw = localStorage.getItem(PALETTE_RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function recordRecentPaletteId(id: string): string[] {
  const next = [id, ...loadRecentPaletteIds().filter((x) => x !== id)].slice(0, MAX_RECENT_IDS);
  try {
    localStorage.setItem(PALETTE_RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  onOpenPreferences: () => void;
  onOpenAbout: () => void;
  onOpenUpdate: () => void;
  onOpenShortcuts?: () => void;
  onOpenStorageManager?: () => void;
}

interface PaletteAction {
  id: string;
  group: 'books' | 'music' | 'notes' | 'actions' | 'nav' | 'themes';
  title: string;
  subtitle?: string;
  keywords: string;
  searchText?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  onClose,
  onOpenPreferences,
  onOpenAbout,
  onOpenUpdate,
  onOpenShortcuts,
  onOpenStorageManager,
}) => {
  const {
    books,
    notes,
    activeBook,
    isPlaying,
    t,
    playBook,
    openBookReader,
    jumpToNote,
    togglePlay,
    setActiveTab,
    setSleepTimer,
    setBookPlaybackRate,
    updateSettings,
    setOpenQuickNoteModal,
    showToast,
  } = useEchoShelf();
  const {
    tracks: musicTracks,
    playlists: musicPlaylists,
    currentTrack: currentMusicTrack,
    isPlaying: isMusicPlaying,
    playTrack: playMusicTrack,
    togglePlayPause: toggleMusicPlayPause,
    openImmersive: openMusicImmersive,
    setSleepMinutes: setMusicSleepMinutes,
  } = useMusicPlayer();
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentPaletteIds());
  const inputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIdx(0);
    setRecentIds(loadRecentPaletteIds());
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  const allItems = useMemo<PaletteAction[]>(() => {
    if (!open) return [];
    const closeAnd = (fn: () => void) => () => {
      onClose();
      fn();
    };

    const bookItems: PaletteAction[] = books.flatMap((b) => {
      const listenItem: PaletteAction = {
        id: `book:${b.id}`,
        group: 'books',
        title: b.title,
        subtitle: `${b.author} · ${b.progress.percent}%`,
        keywords: `listen play 听书 播放 ${b.title} ${b.author} ${b.tags.join(' ')} ${(b.collections ?? []).join(' ')}`,
        icon: Play,
        run: closeAnd(() => playBook(b.id, { autoPlay: true, expandPlayer: true })),
      };
      if (!hasReadableText(b)) return [listenItem];
      const readItem: PaletteAction = {
        id: `read:${b.id}`,
        group: 'books',
        title: t('pal.readBook', { p0: b.title }),
        subtitle: `${b.author} · ${b.progress.percent}%`,
        keywords: `read reader ebook 阅读 电子书 看书 ${b.title} ${b.author} ${b.tags.join(' ')}`,
        icon: BookOpen,
        run: closeAnd(() => openBookReader(b.id)),
      };
      return [readItem, listenItem];
    });

    const musicItems: PaletteAction[] = musicTracks.map((tr) => ({
      id: `music:${tr.id}`,
      group: 'music',
      title: tr.title,
      subtitle: `${tr.artist} · ${tr.sourceName}`,
      keywords: `music 音乐 song 歌曲 ${tr.title} ${tr.artist} ${tr.album || ''} ${tr.sourceName}`,
      icon: Music,
      run: closeAnd(() => {
        playMusicTrack(tr, musicTracks);
        setActiveTab('music');
      }),
    }));

    const quickActions: PaletteAction[] = [
      ...(currentMusicTrack
        ? [
            {
              id: 'act:music-toggle-play',
              group: 'actions' as const,
              title: isMusicPlaying
                ? t('pal.pauseMusic', { p0: currentMusicTrack.title })
                : t('pal.resumeMusic', { p0: currentMusicTrack.title }),
              subtitle: currentMusicTrack.artist,
              keywords: 'music play pause 音乐 播放 暂停',
              icon: isMusicPlaying ? Pause : Play,
              run: closeAnd(() => toggleMusicPlayPause()),
            },
            {
              id: 'act:music-immersive',
              group: 'actions' as const,
              title: t('pal.openMusicImmersive'),
              subtitle: currentMusicTrack.title,
              keywords: 'lyrics immersive music 歌词 全屏 沉浸 音乐',
              icon: Maximize2,
              run: closeAnd(() => openMusicImmersive()),
            },
          ]
        : []),
      ...(activeBook
        ? [
            {
              id: 'act:toggle-play',
              group: 'actions' as const,
              title: isPlaying
                ? t('pal.pause', { p0: activeBook.title })
                : t('pal.resume', { p0: activeBook.title }),
              subtitle: 'Space',
              keywords: 'play pause 播放 暂停 续播',
              icon: isPlaying ? Pause : Play,
              run: closeAnd(() => togglePlay()),
            },
            ...(hasReadableText(activeBook)
              ? [
                  {
                    id: 'act:open-reader',
                    group: 'actions' as const,
                    title: t('pal.openReader', { p0: activeBook.title }),
                    subtitle: t('reader.openBtn'),
                    keywords: 'read reader ebook book 阅读 电子书 看书 沉浸阅读',
                    icon: BookOpen,
                    run: closeAnd(() => openBookReader(activeBook.id)),
                  },
                ]
              : []),
            {
              id: 'act:quick-note',
              group: 'actions' as const,
              title: t('pal.addQuickBookmarkNote'),
              subtitle: 'B',
              keywords: 'bookmark note 书签 笔记 记一笔',
              icon: BookmarkPlus,
              run: closeAnd(() => setOpenQuickNoteModal(true)),
            },
          ]
        : []),
      {
        id: 'act:online-music-search-empty',
        group: 'actions',
        title: bi('在线搜歌（跳转音乐发现页）', 'Search Online Music'),
        subtitle: bi('音乐 · 发现与榜单', 'Music · Discover'),
        keywords: 'music search online song 搜歌 在线搜歌 找歌 音乐 发现',
        icon: Search,
        run: closeAnd(() => {
          try {
            sessionStorage.setItem('echoshelf_pending_music_search_v1', '');
          } catch {
            // ignore storage errors
          }
          setActiveTab('music');
          window.setTimeout(() => {
            window.dispatchEvent(new Event('echoshelf:music-search'));
          }, 40);
        }),
      },
      ...([15, 30, 60] as const).map((mins) => ({
        id: `act:sleep-${mins}`,
        group: 'actions' as const,
        title: bi(`睡眠定时：${mins} 分钟后停止`, `Sleep Timer: ${mins} min`),
        subtitle: bi('有声书 / 播客 / 音乐同步生效', 'Applies to books, podcasts & music'),
        keywords: `sleep timer ${mins} 睡眠 定时 倒计时 关闭 暂停 ${mins}分钟`,
        icon: Timer,
        run: closeAnd(() => {
          setSleepTimer({
            type: 'minutes',
            endsAt: Date.now() + mins * 60_000,
            totalMinutes: mins,
          });
          if (currentMusicTrack) {
            setMusicSleepMinutes(mins);
          }
          showToast(bi(`已设置 ${mins} 分钟睡眠定时`, `Sleep timer set for ${mins} min`), 'success');
        }),
      })),
      {
        id: 'act:sleep-off',
        group: 'actions',
        title: bi('关闭睡眠定时', 'Turn Off Sleep Timer'),
        subtitle: bi('取消倒计时自动停止', 'Cancel active sleep countdown'),
        keywords: 'sleep timer off cancel 睡眠 定时 关闭 取消',
        icon: Timer,
        run: closeAnd(() => {
          setSleepTimer({ type: 'off' });
          if (currentMusicTrack) {
            setMusicSleepMinutes(null);
          }
          showToast(bi('已关闭睡眠定时', 'Sleep timer turned off'), 'info');
        }),
      },
      ...([1.0, 1.25, 1.5, 2.0] as const).map((rate) => ({
        id: `act:speed-${rate}`,
        group: 'actions' as const,
        title: bi(`播放倍速设为 ${rate}x`, `Set Playback Speed to ${rate}x`),
        subtitle: activeBook
          ? bi(`应用到当前《${activeBook.title}》与全局`, `Apply to "${activeBook.title}" & default`)
          : bi('应用到全局听书与朗读倍速', 'Apply to default audio & TTS speed'),
        keywords: `speed rate playback ${rate}x 倍速 语速 速度 ${rate}`,
        icon: Gauge,
        run: closeAnd(() => {
          updateSettings({ playbackRate: rate, ttsRate: rate });
          if (activeBook) {
            setBookPlaybackRate(activeBook.id, { playbackRate: rate, ttsRate: rate });
          }
          showToast(bi(`播放倍速已设为 ${rate}x`, `Playback speed set to ${rate}x`), 'success');
        }),
      })),
      ...(onOpenStorageManager
        ? [
            {
              id: 'act:storage-manager',
              group: 'actions' as const,
              title: bi('离线缓存与存储管理', 'Offline Cache & Storage Manager'),
              subtitle: bi('查看空间占用并一键清理已播缓存', 'Inspect usage & clean played cache'),
              keywords: 'storage cache clean offline 缓存 存储 清理 空间 离线',
              icon: HardDrive,
              run: closeAnd(() => onOpenStorageManager()),
            },
          ]
        : []),
      {
        id: 'act:web-quick-listen',
        group: 'actions',
        title: t('pal.quickListenWebUrlOr'),
        subtitle: t('pal.import'),
        keywords: 'url web article paste text 网页 文章 剪贴板 速听',
        icon: Link2,
        run: closeAnd(() => setActiveTab('import')),
      },
      ...(onOpenShortcuts
        ? [
            {
              id: 'act:shortcuts',
              group: 'actions' as const,
              title: t('pal.openShortcuts'),
              subtitle: '?',
              keywords: 'keyboard shortcuts hotkeys keymap 快捷键 键位 帮助',
              icon: Keyboard,
              run: closeAnd(() => onOpenShortcuts()),
            },
          ]
        : []),
      {
        id: 'act:prefs',
        group: 'actions',
        title: t('pal.openPreferencesShortcuts'),
        keywords: 'settings preferences shortcuts language 设置 偏好 快捷键',
        icon: SlidersHorizontal,
        run: closeAnd(() => setActiveTab('settings')),
      },
      {
        id: 'act:update',
        group: 'actions',
        title: t('pal.checkForAppUpdates'),
        keywords: 'update upgrade version 更新 检查新版',
        icon: RefreshCw,
        run: closeAnd(onOpenUpdate),
      },
      {
        id: 'act:about',
        group: 'actions',
        title: t('about.aboutEchoshelf'),
        keywords: 'about version license 关于 品牌',
        icon: Info,
        run: closeAnd(onOpenAbout),
      },
    ];

    const navDefs: {
      id: ActiveTab;
      titleKey: I18nKey;
      kw: string;
      icon: React.ComponentType<{ className?: string }>;
    }[] = [
      { id: 'shelf', titleKey: 'pal.navShelf', kw: 'reading shelf book bookshelf 阅读 书架 书源 首页', icon: BookOpen },
      { id: 'audiobooks', titleKey: 'pal.navAudiobooks', kw: 'audiobooks listen m4b mp3 audio library 听书 有声书 音频', icon: Headphones },
      { id: 'podcasts', titleKey: 'pal.navPodcasts', kw: 'podcasts rss feed 播客 订阅 节目 xml', icon: Rss },
      { id: 'music', titleKey: 'pal.navMusic', kw: 'music navidrome subsonic m3u lrc lx 音乐 音源 插件 歌词 电台', icon: Music },
      { id: 'settings', titleKey: 'pal.navSettings', kw: 'settings preferences theme shortcut 设置 偏好 主题 快捷键', icon: Settings },
      { id: 'player', titleKey: 'pal.navPlayer', kw: 'player immersive 沉浸 播放', icon: Disc3 },
      { id: 'import', titleKey: 'pal.navImport', kw: 'import nas audiobookshelf opds legado 导入 书源', icon: FolderPlus },
      { id: 'rankings', titleKey: 'pal.navRankings', kw: 'rankings charts top popular 榜单 排行 热门', icon: Trophy },
      { id: 'discover', titleKey: 'pal.navDiscover', kw: 'discover public domain catalog 公版 书库 古籍 librivox', icon: Compass },
      { id: 'voices', titleKey: 'pal.navVoices', kw: 'voice tts pronunciation lexicon 音色 发音 词典 多音字', icon: AudioWaveform },
      { id: 'studio', titleKey: 'pal.navStudio', kw: 'studio mp3 m4b export audiobook 工坊 合成 导出', icon: Wrench },
      { id: 'drama', titleKey: 'pal.navDrama', kw: 'drama radio 广播剧 角色', icon: Drama },
      { id: 'companion', titleKey: 'pal.navCompanion', kw: 'companion ai summary qa 伴读 总结 问答', icon: Brain },
      { id: 'notes', titleKey: 'pal.navNotes', kw: 'notes bookmark quote poster 书签 笔记 海报 金句', icon: Bookmark },
      { id: 'stats', titleKey: 'pal.navStats', kw: 'stats backup webdav sync 统计 备份 同步', icon: BarChart3 },
    ];

    const navItems: PaletteAction[] = navDefs.map((n) => {
      const title = t(n.titleKey);
      return {
        id: `nav:${n.id}`,
        group: 'nav',
        title,
        keywords: `${title} ${n.kw}`,
        icon: n.icon,
        run: closeAnd(() => setActiveTab(n.id)),
      };
    });

    const themeDefs: {
      id: AppTheme;
      titleKey: I18nKey;
      kw: string;
      icon: React.ComponentType<{ className?: string }>;
    }[] = [
      { id: 'paper', titleKey: 'pal.themePaper', kw: 'paper light 纸墨 浅色', icon: Sun },
      { id: 'sepia', titleKey: 'pal.themeSepia', kw: 'sepia forest eye-care 护眼 森林绿', icon: ScrollText },
      { id: 'vinyl', titleKey: 'pal.themeVinyl', kw: 'vinyl midnight night dark 深夜 黑夜 暗色', icon: Moon },
      { id: 'system', titleKey: 'pal.themeSystem', kw: 'system follow 跟随 系统', icon: Monitor },
    ];

    const themeItems: PaletteAction[] = themeDefs.map((th) => {
      const title = t(th.titleKey);
      return {
        id: `theme:${th.id}`,
        group: 'themes',
        title,
        keywords: `theme 主题 ${title} ${th.kw}`,
        icon: th.icon,
        run: closeAnd(() => updateSettings({ theme: th.id })),
      };
    });

    const noteItems: PaletteAction[] = notes.slice(0, 200).map((n) => {
      const display = (n.note || n.excerpt || n.chapterTitle).trim();
      return {
        id: `note:${n.id}`,
        group: 'notes',
        title: display.length > 52 ? `${display.slice(0, 51)}…` : display,
        subtitle: `${n.bookTitle} · ${n.chapterTitle}${n.tag ? ` · #${n.tag}` : ''}`,
        keywords: `note bookmark 笔记 书签 ${n.bookTitle} ${n.chapterTitle} ${n.tag ?? ''} ${n.excerpt} ${n.note}`,
        icon: Bookmark,
        run: closeAnd(() => jumpToNote(n)),
      };
    });

    const podcastEpisodeItems: PaletteAction[] = books
      .filter((b) => b.sourceKind === 'rss')
      .flatMap((show) =>
        show.chapters.slice(0, 60).map((ch, idx) => ({
          id: `pod-ep:${show.id}:${ch.id}`,
          group: 'books' as const,
          title: ch.title,
          subtitle: `${t('pal.groupPodcasts')} · ${show.title}`,
          keywords: `podcast episode 播客 单集 ${show.title} ${show.author} ${ch.title}`,
          icon: Rss,
          run: closeAnd(() => {
            setActiveTab('podcasts');
            playBook(show.id, { chapterIndex: idx, autoPlay: true, expandPlayer: true });
          }),
        }))
      );

    const playlistItems: PaletteAction[] = musicPlaylists.map((pl) => ({
      id: `music-pl:${pl.id}`,
      group: 'music' as const,
      title: pl.name,
      subtitle: `${t('pal.groupPlaylists')} · ${pl.trackIds.length}`,
      keywords: `playlist 歌单 music 音乐 ${pl.name}`,
      icon: ListMusic,
      run: closeAnd(() => {
        const plTracks = resolvePlaylistTracks(pl, musicTracks);
        setActiveTab('music');
        if (plTracks.length > 0) {
          playMusicTrack(plTracks[0], plTracks);
        }
      }),
    }));

    const highlightItems: PaletteAction[] = loadAllHighlights()
      .slice(0, 120)
      .map((hl) => {
        const book = books.find((b) => b.id === hl.bookId);
        const text = (hl.note || hl.text).trim();
        return {
          id: `hl:${hl.id}`,
          group: 'notes' as const,
          title: text.length > 52 ? `${text.slice(0, 51)}…` : text,
          subtitle: `${t('pal.groupHighlights')} · ${book?.title || hl.bookId}`,
          keywords: `highlight 划线 标注 笔记 ${book?.title ?? ''} ${hl.text} ${hl.note ?? ''}`,
          icon: Highlighter,
          run: closeAnd(() => {
            setPendingReaderJump({
              bookId: hl.bookId,
              chapterIndex: hl.chapterIndex,
              paragraphIndex: hl.paragraphIndex,
            });
            openBookReader(hl.bookId);
          }),
        };
      });

    return [
      ...quickActions,
      ...bookItems,
      ...podcastEpisodeItems,
      ...playlistItems,
      ...musicItems,
      ...noteItems,
      ...highlightItems,
      ...navItems,
      ...themeItems,
    ].map((item) => {
      const origRun = item.run;
      return {
        ...item,
        run: () => {
          setRecentIds(recordRecentPaletteId(item.id));
          origRun();
        },
        searchText: `${item.title} ${item.subtitle ?? ''} ${item.keywords}`.toLowerCase(),
      };
    });
  }, [
    activeBook,
    books,
    currentMusicTrack,
    isMusicPlaying,
    isPlaying,
    jumpToNote,
    musicPlaylists,
    musicTracks,
    notes,
    onClose,
    onOpenAbout,
    onOpenPreferences,
    onOpenShortcuts,
    onOpenStorageManager,
    onOpenUpdate,
    open,
    openBookReader,
    openMusicImmersive,
    playBook,
    playMusicTrack,
    setActiveTab,
    setBookPlaybackRate,
    setMusicSleepMinutes,
    setOpenQuickNoteModal,
    setSleepTimer,
    showToast,
    t,
    toggleMusicPlayPause,
    togglePlay,
    updateSettings,
  ]);

  const filtered = useMemo(() => {
    const rawTrimmed = query.trim();
    const q = rawTrimmed.toLowerCase();
    if (!q) {
      if (recentIds.length === 0) return allItems.slice(0, 14);
      const byId = new Map(allItems.map((it) => [it.id, it]));
      const recentItems: PaletteAction[] = [];
      const seen = new Set<string>();
      for (const id of recentIds) {
        const hit = byId.get(id);
        if (hit && !seen.has(id)) {
          seen.add(id);
          recentItems.push({
            ...hit,
            subtitle: hit.subtitle ? `${bi('最近使用', 'Recent')} · ${hit.subtitle}` : bi('最近使用', 'Recent'),
          });
        }
      }
      const rest = allItems.filter((it) => !seen.has(it.id));
      return [...recentItems, ...rest].slice(0, 16);
    }
    const matches: PaletteAction[] = [];
    const isUrl = /^https?:\/\/\S+$/i.test(rawTrimmed);
    if (isUrl) {
      matches.push({
        id: 'act:pasted-url-listen',
        group: 'actions',
        title: t('pal.openPastedUrl'),
        subtitle: rawTrimmed.length > 56 ? `${rawTrimmed.slice(0, 55)}…` : rawTrimmed,
        keywords: rawTrimmed,
        icon: Link2,
        run: () => {
          try {
            sessionStorage.setItem(
              'echoshelf_pending_share_v1',
              JSON.stringify({ url: rawTrimmed })
            );
          } catch {
            // ignore storage errors
          }
          onClose();
          setActiveTab('import');
          window.setTimeout(() => {
            window.dispatchEvent(new Event('echoshelf:prefill-share'));
          }, 40);
        },
      });
    }
    for (let i = 0; i < allItems.length; i++) {
      const item = allItems[i];
      if (item.searchText?.includes(q)) {
        matches.push(item);
        if (matches.length >= 17) break;
      }
    }
    if (!isUrl && rawTrimmed.length >= 1) {
      matches.push({
        id: 'act:online-music-search-query',
        group: 'music',
        title: bi(`在线搜歌：「${rawTrimmed}」`, `Search online music: "${rawTrimmed}"`),
        subtitle: bi('跳转到音乐发现页并立即搜索', 'Jump to Music Discover and search'),
        keywords: rawTrimmed,
        icon: Music,
        run: () => {
          try {
            sessionStorage.setItem('echoshelf_pending_music_search_v1', rawTrimmed);
          } catch {
            // ignore storage errors
          }
          onClose();
          setActiveTab('music');
          window.setTimeout(() => {
            window.dispatchEvent(new Event('echoshelf:music-search'));
          }, 40);
        },
      });
    }
    return matches;
  }, [allItems, onClose, query, recentIds, setActiveTab, t]);

  const selectedIdxRef = useRef(selectedIdx);
  selectedIdxRef.current = selectedIdx;

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useModalEscape(open, onClose);
  useModalFocusTrap(open, panelRef);
  const swipeDismiss = useSwipeDownDismiss({
    enabled: open,
    thresholdPx: 64,
    onDismiss: onClose,
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) =>
          filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter') {
        const active = filtered[selectedIdxRef.current];
        if (active) {
          e.preventDefault();
          active.run();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filtered, open]);

  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>('[data-selected="true"]');
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [open, selectedIdx]);

  if (!open) return null;

  const activeOptionId =
    filtered.length > 0 && selectedIdx >= 0 && selectedIdx < filtered.length
      ? `pal-opt-${selectedIdx}`
      : undefined;

  const groupLabel: Record<PaletteAction['group'], string> = {
    actions: t('pal.groupActions'),
    books: t('pal.groupBooks'),
    music: t('pal.groupMusic'),
    notes: t('pal.groupNotes'),
    nav: t('pal.groupNav'),
    themes: t('pal.groupThemes'),
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-start justify-center sm:pt-[10vh] p-0 sm:p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={t('pal.commandPalette')}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        style={swipeDismiss.dragStyle}
        className="echo-modal-panel relative w-full max-w-xl max-h-[88dvh] overflow-hidden rounded-t-3xl sm:rounded-2xl pb-safe sm:pb-0 flex flex-col"
      >
        <div
          {...swipeDismiss.handlers}
          className="sm:hidden flex justify-center pt-2.5 pb-1.5 shrink-0 touch-none cursor-grab"
          aria-hidden="true"
        >
          <span
            className="w-10 h-1 rounded-full opacity-35"
            style={{ backgroundColor: 'var(--text-muted)' }}
          />
        </div>
        <div
          className="flex items-center gap-3 px-4 py-3.5 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-text)' }} />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls="command-palette-list"
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('pal.searchBooksViewsThemesOr')}
            aria-label={t('pal.searchBooksViewsThemesOr')}
            className="flex-1 bg-transparent text-sm outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label={t('pal.clearSearch')}
              className="p-1 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd
            className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono border shrink-0"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('chapEd.close')}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          id="command-palette-list"
          ref={listRef}
          role="listbox"
          aria-label={t('pal.commandPalette')}
          className="max-h-[56vh] overflow-y-auto p-2 space-y-0.5"
        >
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs space-y-2.5" style={{ color: 'var(--text-muted)' }}>
              <div>{t('pal.noResultsFor', { p0: query })}</div>
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <X className="w-3 h-3" />
                  <span>{t('pal.clearSearch')}</span>
                </button>
              )}
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIdx;
              const isMusicItem = item.group === 'music';
              const showGroupHeader = idx === 0 || filtered[idx - 1].group !== item.group;
              return (
                <div key={item.id}>
                  {showGroupHeader && (
                    <div
                      className={`px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider ${
                        idx === 0 ? 'pt-1' : 'pt-2.5 mt-1 border-t'
                      }`}
                      style={{
                        color: 'var(--text-muted)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      {groupLabel[item.group]}
                    </div>
                  )}
                  <button
                    id={`pal-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-selected={isSelected ? 'true' : undefined}
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={item.run}
                    className="relative w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer"
                    style={
                      isSelected
                        ? isMusicItem
                          ? {
                              backgroundColor: 'var(--brand-coral-soft)',
                              color: 'var(--brand-coral)',
                            }
                          : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                        : { backgroundColor: 'transparent', color: 'var(--text-primary)' }
                    }
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                        style={{
                          backgroundColor: isMusicItem ? 'var(--brand-coral)' : 'var(--accent)',
                        }}
                      />
                    )}
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{item.title}</div>
                        {item.subtitle && (
                          <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isSelected && (
                        <kbd
                          className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          ↵
                        </kbd>
                      )}
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div
          className="px-4 py-2 border-t flex items-center justify-between text-[11px]"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-app)',
            color: 'var(--text-muted)',
          }}
        >
          <span>{t('pal.navigateEnterExecuteEscClose')}</span>
          <span className="font-mono">Ctrl / ⌘ + K</span>
        </div>
      </div>
    </div>
  );
};

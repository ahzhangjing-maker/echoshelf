import type React from 'react';
import { translate } from '../i18n/index';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useModalEscape } from '../hooks/useModalEscape';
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
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { hasReadableText, loadAllHighlights, setPendingReaderJump } from '../reader/readerPrefs';
import { resolvePlaylistTracks } from '../music/playlistStore';
import type { ActiveTab, AppTheme } from '../types/book';

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  onOpenPreferences: () => void;
  onOpenAbout: () => void;
  onOpenUpdate: () => void;
  onOpenShortcuts?: () => void;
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
}) => {
  const {
    books,
    notes,
    activeBook,
    isPlaying,
    resolvedLocale,
    playBook,
    openBookReader,
    jumpToNote,
    togglePlay,
    setActiveTab,
    updateSettings,
    setOpenQuickNoteModal,
  } = useEchoShelf();
  const {
    tracks: musicTracks,
    playlists: musicPlaylists,
    currentTrack: currentMusicTrack,
    isPlaying: isMusicPlaying,
    playTrack: playMusicTrack,
    togglePlayPause: toggleMusicPlayPause,
    openImmersive: openMusicImmersive,
  } = useMusicPlayer();
  const isEn = resolvedLocale === 'en';
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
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
        title: translate(resolvedLocale, 'pal.readBook', { p0: b.title }),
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
                ? translate(resolvedLocale, 'pal.pauseMusic', { p0: currentMusicTrack.title })
                : translate(resolvedLocale, 'pal.resumeMusic', { p0: currentMusicTrack.title }),
              subtitle: currentMusicTrack.artist,
              keywords: 'music play pause 音乐 播放 暂停',
              icon: isMusicPlaying ? Pause : Play,
              run: closeAnd(() => toggleMusicPlayPause()),
            },
            {
              id: 'act:music-immersive',
              group: 'actions' as const,
              title: translate(resolvedLocale, 'pal.openMusicImmersive'),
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
                ? translate(resolvedLocale, 'pal.pause', { p0: activeBook.title })
                : translate(resolvedLocale, 'pal.resume', { p0: activeBook.title }),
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
                    title: translate(resolvedLocale, 'pal.openReader', { p0: activeBook.title }),
                    subtitle: translate(resolvedLocale, 'reader.openBtn'),
                    keywords: 'read reader ebook book 阅读 电子书 看书 沉浸阅读',
                    icon: BookOpen,
                    run: closeAnd(() => openBookReader(activeBook.id)),
                  },
                ]
              : []),
            {
              id: 'act:quick-note',
              group: 'actions' as const,
              title: translate(resolvedLocale, 'pal.addQuickBookmarkNote'),
              subtitle: 'B',
              keywords: 'bookmark note 书签 笔记 记一笔',
              icon: BookmarkPlus,
              run: closeAnd(() => setOpenQuickNoteModal(true)),
            },
          ]
        : []),
      {
        id: 'act:web-quick-listen',
        group: 'actions',
        title: translate(resolvedLocale, 'pal.quickListenWebUrlOr'),
        subtitle: translate(resolvedLocale, 'pal.import'),
        keywords: 'url web article paste text 网页 文章 剪贴板 速听',
        icon: Link2,
        run: closeAnd(() => setActiveTab('import')),
      },
      ...(onOpenShortcuts
        ? [
            {
              id: 'act:shortcuts',
              group: 'actions' as const,
              title: translate(resolvedLocale, 'pal.openShortcuts'),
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
        title: translate(resolvedLocale, 'pal.openPreferencesShortcuts'),
        keywords: 'settings preferences shortcuts language 设置 偏好 快捷键',
        icon: SlidersHorizontal,
        run: closeAnd(onOpenPreferences),
      },
      {
        id: 'act:update',
        group: 'actions',
        title: translate(resolvedLocale, 'pal.checkForAppUpdates'),
        keywords: 'update upgrade version 更新 检查新版',
        icon: RefreshCw,
        run: closeAnd(onOpenUpdate),
      },
      {
        id: 'act:about',
        group: 'actions',
        title: translate(resolvedLocale, 'about.aboutEchoshelf'),
        keywords: 'about version license 关于 品牌',
        icon: Info,
        run: closeAnd(onOpenAbout),
      },
    ];

    const navDefs: {
      id: ActiveTab;
      zh: string;
      en: string;
      kw: string;
      icon: React.ComponentType<{ className?: string }>;
    }[] = [
      { id: 'shelf', zh: '板块 · 阅读（书架 / 书源）', en: 'Pillar · Reading (Bookshelf)', kw: 'reading shelf book 阅读 书架 首页', icon: BookOpen },
      { id: 'audiobooks', zh: '板块 · 听书（有声书库 / 本地音频）', en: 'Pillar · Audiobooks (Audio Library)', kw: 'audiobooks listen m4b mp3 听书 有声书 音频', icon: Headphones },
      { id: 'podcasts', zh: '板块 · 播客（RSS 订阅 / 节目）', en: 'Pillar · Podcasts (RSS Feeds)', kw: 'podcasts rss feed 播客 订阅 节目 xml', icon: Rss },
      { id: 'music', zh: '板块 · 音乐（插件 / 音源 / 歌词）', en: 'Pillar · Music & Sources', kw: 'music navidrome subsonic m3u lrc lx 音乐 音源 歌词 电台', icon: Music },
      { id: 'settings', zh: '板块 · 设置（主题 / 播放 / 快捷键）', en: 'Pillar · Settings & Preferences', kw: 'settings preferences theme shortcut 设置 偏好 主题 快捷键', icon: Settings },
      { id: 'player', zh: '前往：沉浸播放页', en: 'Go to: Immersive Player', kw: 'player 沉浸 播放', icon: Disc3 },
      { id: 'import', zh: '前往：导入书源（本地 / OPDS / Legado / NAS）', en: 'Go to: Import Book Sources', kw: 'import nas audiobookshelf opds legado 导入 书源', icon: FolderPlus },
      { id: 'rankings', zh: '前往：热门榜单', en: 'Go to: Popular Rankings', kw: 'rankings charts top 榜单 排行 热门', icon: Trophy },
      { id: 'discover', zh: '前往：公版发现（中文古籍 / LibriVox）', en: 'Go to: Public Domain Catalog', kw: 'discover public domain 公版 书库 古籍 librivox', icon: Compass },
      { id: 'voices', zh: '前往：AI 音色工坊 & 发音词典', en: 'Go to: AI Voice Workshop & Lexicon', kw: 'voice tts pronunciation 音色 发音 词典 多音字', icon: AudioWaveform },
      { id: 'studio', zh: '前往：有声书制作工坊', en: 'Go to: Audiobook Studio', kw: 'studio mp3 m4b export 工坊 合成 导出', icon: Wrench },
      { id: 'drama', zh: '前往：AI 广播剧演播台', en: 'Go to: AI Radio Drama', kw: 'drama 广播剧 角色', icon: Drama },
      { id: 'companion', zh: '前往：AI 智能伴读', en: 'Go to: AI Reading Companion', kw: 'companion ai summary qa 伴读 总结 问答', icon: Brain },
      { id: 'notes', zh: '前往：书签笔记 & 金句海报', en: 'Go to: Bookmarks & Quote Cards', kw: 'notes bookmark quote poster 书签 笔记 海报', icon: Bookmark },
      { id: 'stats', zh: '前往：听读统计 & 备份同步', en: 'Go to: Stats, Backup & WebDAV', kw: 'stats backup webdav 统计 备份 同步', icon: BarChart3 },
    ];

    const navItems: PaletteAction[] = navDefs.map((n) => ({
      id: `nav:${n.id}`,
      group: 'nav',
      title: isEn ? n.en : n.zh,
      keywords: `${n.zh} ${n.en} ${n.kw}`,
      icon: n.icon,
      run: closeAnd(() => setActiveTab(n.id)),
    }));

    const themeDefs: { id: AppTheme; zh: string; en: string; icon: React.ComponentType<{ className?: string }> }[] = [
      { id: 'paper', zh: '切换主题：纸墨浅色', en: 'Theme: Paper Light', icon: Sun },
      { id: 'sepia', zh: '切换主题：护眼森林绿', en: 'Theme: Forest Eye-Care', icon: ScrollText },
      { id: 'vinyl', zh: '切换主题：深夜黑夜读', en: 'Theme: Midnight Night', icon: Moon },
      { id: 'system', zh: '切换主题：跟随系统', en: 'Theme: Follow System', icon: Monitor },
    ];

    const themeItems: PaletteAction[] = themeDefs.map((th) => ({
      id: `theme:${th.id}`,
      group: 'themes',
      title: isEn ? th.en : th.zh,
      keywords: `theme 主题 ${th.zh} ${th.en}`,
      icon: th.icon,
      run: closeAnd(() => updateSettings({ theme: th.id })),
    }));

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
          subtitle: `${translate(resolvedLocale, 'pal.groupPodcasts')} · ${show.title}`,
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
      subtitle: `${translate(resolvedLocale, 'pal.groupPlaylists')} · ${pl.trackIds.length}`,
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
          subtitle: `${translate(resolvedLocale, 'pal.groupHighlights')} · ${book?.title || hl.bookId}`,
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
    ].map(
      (item) => ({
        ...item,
        searchText: `${item.title} ${item.subtitle ?? ''} ${item.keywords}`.toLowerCase(),
      })
    );
  }, [
    activeBook,
    books,
    currentMusicTrack,
    isEn,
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
    onOpenUpdate,
    open,
    openBookReader,
    openMusicImmersive,
    playBook,
    playMusicTrack,
    resolvedLocale,
    setActiveTab,
    setOpenQuickNoteModal,
    toggleMusicPlayPause,
    togglePlay,
    updateSettings,
  ]);

  const filtered = useMemo(() => {
    const rawTrimmed = query.trim();
    const q = rawTrimmed.toLowerCase();
    if (!q) return allItems.slice(0, 14);
    const matches: PaletteAction[] = [];
    if (/^https?:\/\/\S+$/i.test(rawTrimmed)) {
      matches.push({
        id: 'act:pasted-url-listen',
        group: 'actions',
        title: translate(resolvedLocale, 'pal.openPastedUrl'),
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
        if (matches.length >= 18) break;
      }
    }
    return matches;
  }, [allItems, onClose, query, resolvedLocale, setActiveTab]);

  const selectedIdxRef = useRef(selectedIdx);
  selectedIdxRef.current = selectedIdx;

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useModalEscape(open, onClose);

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
  }, [filtered, onClose, open]);

  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>('[data-selected="true"]');
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [open, selectedIdx]);

  if (!open) return null;

  const groupLabel: Record<PaletteAction['group'], string> = isEn
    ? {
        actions: 'Quick Actions',
        books: 'Library Books',
        music: 'Music',
        nav: 'Navigation',
        notes: 'Notes & Bookmarks',
        themes: 'Themes',
      }
    : {
        actions: '快捷操作',
        books: '我的书架',
        music: '音乐曲目',
        notes: '书签与笔记',
        nav: '功能模块',
        themes: '外观主题',
      };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center pt-[10vh] p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={translate(resolvedLocale, 'pal.commandPalette')}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="echo-modal-panel relative w-full max-w-xl overflow-hidden"
      >
        <div
          className="flex items-center gap-3 px-4 py-3.5 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-text)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={translate(resolvedLocale, 'pal.searchBooksViewsThemesOr')}
            aria-label={translate(resolvedLocale, 'pal.searchBooksViewsThemesOr')}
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
              aria-label={translate(resolvedLocale, 'shelf.cancel')}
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
            aria-label={translate(resolvedLocale, 'chapEd.close')}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          ref={listRef}
          role="listbox"
          aria-label={translate(resolvedLocale, 'pal.commandPalette')}
          className="max-h-[56vh] overflow-y-auto p-2 space-y-0.5"
        >
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs space-y-2.5" style={{ color: 'var(--text-muted)' }}>
              <div>{translate(resolvedLocale, 'pal.noResultsFor', { p0: query })}</div>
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
                  <span>{translate(resolvedLocale, 'pal.clearSearch')}</span>
                </button>
              )}
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIdx;
              const isMusicItem = item.group === 'music';
              return (
                <button
                  key={item.id}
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
                    <span
                      className="text-[10px] px-2 py-0.5 rounded-md"
                      style={
                        isMusicItem
                          ? {
                              backgroundColor: 'var(--brand-coral-soft)',
                              color: 'var(--brand-coral)',
                            }
                          : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }
                      }
                    >
                      {groupLabel[item.group]}
                    </span>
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
          <span>{translate(resolvedLocale, 'pal.navigateEnterExecuteEscClose')}</span>
          <span className="font-mono">Ctrl / ⌘ + K</span>
        </div>
      </div>
    </div>
  );
};

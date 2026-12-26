import type { AppLocale } from '../types/book';

export type ResolvedLocale = 'zh' | 'en';

export const ZH_DICT = {
  // Brand & Navigation
  'app.subtitle': '回声书架 · AI 有声工作台',
  'nav.shelf': '我的书架',
  'nav.shelfShort': '书架',
  'nav.player': '沉浸播放',
  'nav.playerShort': '播放',
  'nav.discover': '公版书库',
  'nav.discoverShort': '公版',
  'nav.import': '导入 / 书源',
  'nav.importShort': '导入',
  'nav.notes': '书签笔记',
  'nav.notesShort': '笔记',
  'nav.stats': '统计与同步',
  'nav.statsShort': '统计',
  'nav.workbench': 'AI 声音工作台',
  'nav.voices': 'AI 音色工坊',
  'nav.voicesShort': '音色',
  'nav.studio': '有声书工坊',
  'nav.studioShort': '工坊',
  'nav.drama': 'AI 广播剧',
  'nav.dramaShort': '广播剧',
  'nav.companion': 'AI 智能伴读',
  'nav.companionShort': '伴读',

  // Themes & Controls
  'theme.heading': '外观主题',
  'theme.prefs': '配色 / 快捷键',
  'theme.system': '系统',
  'theme.paper': '纸墨',
  'theme.sepia': '护眼',
  'theme.vinyl': '夜读',
  'install.cta': '安装应用 / 离线包',
  'install.clients': '客户端与离线安装包',
  'install.short': '下载',
  'update.available': '有新版',
  'update.short': '更新',
  'skip.content': '跳至主要内容',
  'loading.module': '正在载入工作台模块...',

  // Bookshelf
  'shelf.playing': '正在播放',
  'shelf.resume': '继续上次收听',
  'shelf.enterPlayer': '进入沉浸播放',
  'shelf.continueListen': '继续听书',
  'shelf.transcript': '文稿目录',
  'shelf.filterAll': '全部',
  'shelf.filterListening': '最近收听',
  'shelf.filterFavorite': '我的收藏',
  'shelf.filterLocal': '本地导入',
  'shelf.filterPublic': '公版 / 订阅',
  'shelf.searchPlaceholder': '搜索书名、作者、标签或书单...',
  'shelf.collections': '书单：',
  'shelf.newCollection': '新建书单',
  'shelf.sortRecent': '最近收听',
  'shelf.sortAdded': '最新添加',
  'shelf.sortTitle': '书名 A-Z',
  'shelf.sortProgress': '听读进度',
  'shelf.sortDuration': '总时长',
  'shelf.batchManage': '批量管理',
  'shelf.batchExit': '退出多选',
  'shelf.batchSelectAll': '全选当前',
  'shelf.batchSelected': '已选',
  'shelf.batchAddToCol': '加入书单',
  'shelf.batchFav': '批量收藏',
  'shelf.batchDelete': '批量移出',
  'shelf.emptyTitle': '这里还没有匹配的书籍',
  'shelf.emptyHint': '你可以导入本地音频/电子书、连接 NAS（Audiobookshelf / OPDS），或浏览公版书库。',
  'shelf.importLocal': '导入本地书籍',
  'shelf.browsePublic': '浏览公版书库',
  'shelf.restoreDemo': '恢复公版示例书',

  // Player & Mini Bar
  'player.back': '返回书架',
  'player.collapse': '收起播放台',
  'player.modeAudio': '原声音频',
  'player.modeTts': 'TTS 朗读',
  'player.fx': '音效 / 复读',
  'player.abActive': 'A-B 循环中',
  'player.speed': '倍速',
  'player.sleep': '睡眠定时',
  'player.voice': '语音音色',
  'player.note': '记一笔',
  'player.miniBar': '悬浮小窗',
  'player.tabTranscript': '同步文稿',
  'player.tabChapters': '目录',
  'player.tabSearch': '全文搜词',
  'player.tabQueue': '队列',
  'player.tabNotes': '笔记',

  // Import & NAS Sources
  'import.tabLocal': '本地音频与多格式电子书',
  'import.tabAbs': 'Audiobookshelf (NAS)',
  'import.tabOpds': 'OPDS 电子书库',
  'import.tabRss': 'RSS 播客 / 书源',
  'import.tabJson': 'JSON 书源 & 插件',

  // Preferences
  'prefs.title': '外观主题、语言、播放与快捷键',
  'prefs.subtitle': '所有偏好均即时保存在本地设备中',
  'prefs.language': '界面语言 (Language)',
  'prefs.langAuto': '跟随系统',
  'prefs.langZh': '简体中文',
  'prefs.langEn': 'English',
  'prefs.desktopTray': '桌面端系统托盘与后台常驻',
  'prefs.closeToTray': '关闭窗口时最小化到右下角系统托盘',
  'prefs.quitApp': '完全退出 EchoShelf',
  'prefs.replayOnboarding': '重新打开 30 秒新手引导',
} as const;

export type I18nKey = keyof typeof ZH_DICT;

export const EN_DICT: Record<I18nKey, string> = {
  // Brand & Navigation
  'app.subtitle': 'AI Audiobook Workbench',
  'nav.shelf': 'Bookshelf',
  'nav.shelfShort': 'Shelf',
  'nav.player': 'Player',
  'nav.playerShort': 'Player',
  'nav.discover': 'Public Domain',
  'nav.discoverShort': 'Catalog',
  'nav.import': 'Import / NAS',
  'nav.importShort': 'Import',
  'nav.notes': 'Bookmarks',
  'nav.notesShort': 'Notes',
  'nav.stats': 'Stats & Sync',
  'nav.statsShort': 'Stats',
  'nav.workbench': 'AI Audio Workbench',
  'nav.voices': 'Voice Workshop',
  'nav.voicesShort': 'Voices',
  'nav.studio': 'Audiobook Studio',
  'nav.studioShort': 'Studio',
  'nav.drama': 'Radio Drama',
  'nav.dramaShort': 'Drama',
  'nav.companion': 'AI Companion',
  'nav.companionShort': 'AI',

  // Themes & Controls
  'theme.heading': 'Appearance',
  'theme.prefs': 'Theme / Keys',
  'theme.system': 'Auto',
  'theme.paper': 'Paper',
  'theme.sepia': 'Sepia',
  'theme.vinyl': 'Vinyl',
  'install.cta': 'Install App / Offline',
  'install.clients': 'Desktop & Mobile Apps',
  'install.short': 'Apps',
  'update.available': 'Update',
  'update.short': 'Update',
  'skip.content': 'Skip to main content',
  'loading.module': 'Loading workbench module...',

  // Bookshelf
  'shelf.playing': 'Now Playing',
  'shelf.resume': 'Continue Listening',
  'shelf.enterPlayer': 'Open Player',
  'shelf.continueListen': 'Resume',
  'shelf.transcript': 'Transcript',
  'shelf.filterAll': 'All',
  'shelf.filterListening': 'Recent',
  'shelf.filterFavorite': 'Favorites',
  'shelf.filterLocal': 'Local',
  'shelf.filterPublic': 'Catalog / NAS',
  'shelf.searchPlaceholder': 'Search title, author, tag or collection...',
  'shelf.collections': 'Collections:',
  'shelf.newCollection': 'New Collection',
  'shelf.sortRecent': 'Recently Played',
  'shelf.sortAdded': 'Date Added',
  'shelf.sortTitle': 'Title A-Z',
  'shelf.sortProgress': 'Progress',
  'shelf.sortDuration': 'Duration',
  'shelf.batchManage': 'Select',
  'shelf.batchExit': 'Done',
  'shelf.batchSelectAll': 'Select All',
  'shelf.batchSelected': 'Selected',
  'shelf.batchAddToCol': 'Add to Collection',
  'shelf.batchFav': 'Favorite',
  'shelf.batchDelete': 'Remove',
  'shelf.emptyTitle': 'No matching books found',
  'shelf.emptyHint': 'Import local audio/ebooks, connect Audiobookshelf or OPDS, or browse public-domain classics.',
  'shelf.importLocal': 'Import Local Files',
  'shelf.browsePublic': 'Browse Catalog',
  'shelf.restoreDemo': 'Restore Starter Books',

  // Player & Mini Bar
  'player.back': 'Back to Shelf',
  'player.collapse': 'Minimize',
  'player.modeAudio': 'Audio',
  'player.modeTts': 'TTS Read',
  'player.fx': 'Audio FX / A-B',
  'player.abActive': 'A-B Loop',
  'player.speed': 'Speed',
  'player.sleep': 'Sleep Timer',
  'player.voice': 'Voice',
  'player.note': 'Bookmark',
  'player.miniBar': 'Floating Bar',
  'player.tabTranscript': 'Transcript',
  'player.tabChapters': 'Chapters',
  'player.tabSearch': 'Search',
  'player.tabQueue': 'Queue',
  'player.tabNotes': 'Notes',

  // Import & NAS Sources
  'import.tabLocal': 'Local Audio & Ebooks',
  'import.tabAbs': 'Audiobookshelf (NAS)',
  'import.tabOpds': 'OPDS Catalogs',
  'import.tabRss': 'RSS Podcasts',
  'import.tabJson': 'Open JSON & Plugins',

  // Preferences
  'prefs.title': 'Appearance, Language, Playback & Shortcuts',
  'prefs.subtitle': 'All preferences are stored locally on your device',
  'prefs.language': 'Interface Language',
  'prefs.langAuto': 'System Default',
  'prefs.langZh': '简体中文',
  'prefs.langEn': 'English',
  'prefs.desktopTray': 'Desktop System Tray & Background Mode',
  'prefs.closeToTray': 'Minimize to system tray when closing window',
  'prefs.quitApp': 'Quit EchoShelf Completely',
  'prefs.replayOnboarding': 'Replay 30-Second Quick Tour',
};

export function resolveLocale(setting?: AppLocale): ResolvedLocale {
  if (setting === 'zh' || setting === 'en') return setting;
  if (typeof navigator !== 'undefined') {
    const lang = (navigator.language || '').toLowerCase();
    if (lang.startsWith('zh')) return 'zh';
    if (lang) return 'en';
  }
  return 'zh';
}

export function translate(locale: ResolvedLocale, key: I18nKey): string {
  return (locale === 'en' ? EN_DICT[key] : ZH_DICT[key]) ?? ZH_DICT[key];
}

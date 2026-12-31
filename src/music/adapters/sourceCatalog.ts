import type { NativeOpenAdapterId } from '../../types/music';

export type SourcePlazaCategory = 'all' | 'domestic' | 'overseas' | 'open' | 'self-hosted';

export interface SourcePlazaCatalogItem {
  id: string;
  name: string;
  nameEn: string;
  category: Exclude<SourcePlazaCategory, 'all'>;
  typeLabel: string;
  typeLabelEn: string;
  version: string;
  description: string;
  descriptionEn: string;
  capabilities: Array<'search' | 'stream' | 'lyrics' | 'playlist'>;
  installKind: 'native-open' | 'import-plugin' | 'import-subsonic' | 'import-m3u' | 'import-json' | 'import-local';
  nativeAdapterId?: NativeOpenAdapterId;
  /** Short badge indicating compliance/integration mode */
  accessNote: string;
  accessNoteEn: string;
}

export const SOURCE_PLAZA_CATALOG: readonly SourcePlazaCatalogItem[] = [
  {
    id: 'native:audius',
    name: 'Audius 开放音乐',
    nameEn: 'Audius Open Music',
    category: 'overseas',
    typeLabel: '官方开放 API',
    typeLabelEn: 'Official Open API',
    version: 'v1',
    description: '去中心化独立音乐与电子音乐平台，官方开放接口直连试听。',
    descriptionEn: 'Official open API for independent & electronic music streaming.',
    capabilities: ['search', 'stream'],
    installKind: 'native-open',
    nativeAdapterId: 'audius',
    accessNote: '一键安装',
    accessNoteEn: '1-click install',
  },
  {
    id: 'native:internet-archive',
    name: 'Internet Archive 音频库',
    nameEn: 'Internet Archive Audio',
    category: 'open',
    typeLabel: '公共领域开放库',
    typeLabelEn: 'Public Domain API',
    version: 'v1',
    description: '互联网档案馆公版古典、现场演出录音与开源音频合集。',
    descriptionEn: 'Public-domain recordings, live concerts, and open audio archives.',
    capabilities: ['search', 'stream'],
    installKind: 'native-open',
    nativeAdapterId: 'internet-archive',
    accessNote: '一键安装',
    accessNoteEn: '1-click install',
  },
  {
    id: 'plaza:navidrome',
    name: 'Navidrome / OpenSubsonic',
    nameEn: 'Navidrome / OpenSubsonic',
    category: 'self-hosted',
    typeLabel: '个人音乐服务器',
    typeLabelEn: 'Self-Hosted Server',
    version: 'OpenSubsonic',
    description: '连接自建 Navidrome、Airsonic 或 Jellyfin Subsonic 个人无损曲库。',
    descriptionEn: 'Connect your personal Navidrome or OpenSubsonic music server.',
    capabilities: ['search', 'stream', 'playlist'],
    installKind: 'import-subsonic',
    accessNote: '服务器配置',
    accessNoteEn: 'Configure server',
  },
  {
    id: 'plaza:local-library',
    name: '本地音乐库',
    nameEn: 'Local Music Library',
    category: 'self-hosted',
    typeLabel: '本地文件',
    typeLabelEn: 'Local Audio',
    version: 'Built-in',
    description: '导入本地 MP3 / FLAC / M4A / WAV 音频与同名 LRC 同步歌词。',
    descriptionEn: 'Import local MP3 / FLAC / M4A / WAV files with paired LRC lyrics.',
    capabilities: ['stream', 'lyrics'],
    installKind: 'import-local',
    accessNote: '本地导入',
    accessNoteEn: 'Import files',
  },
  {
    id: 'plaza:lx-music',
    name: '洛雪音乐 LX 音源',
    nameEn: 'LX Music JS Source',
    category: 'domestic',
    typeLabel: 'LX JS 兼容层',
    typeLabelEn: 'LX JS Adapter',
    version: 'v1 / v2',
    description: '兼容用户自行导入的合法 LX Music 自定义脚本（支持网易云/QQ/酷狗/酷我/咪咕等多平台映射）。',
    descriptionEn: 'Import your own legal LX Music JS scripts with multi-platform support.',
    capabilities: ['search', 'stream', 'lyrics'],
    installKind: 'import-plugin',
    accessNote: '导入本地或在线 JS',
    accessNoteEn: 'Import JS',
  },
  {
    id: 'plaza:musicfree',
    name: 'MusicFree 插件 / 订阅索引',
    nameEn: 'MusicFree Plugin / Index',
    category: 'domestic',
    typeLabel: 'MusicFree 兼容层',
    typeLabelEn: 'MusicFree Adapter',
    version: 'plugins.json',
    description: '支持导入 MusicFree 单插件 .js 或 plugins.json 订阅索引，自动隔离校验与版本追踪。',
    descriptionEn: 'Import MusicFree JS plugins or plugins.json indexes with sandbox verification.',
    capabilities: ['search', 'stream', 'lyrics', 'playlist'],
    installKind: 'import-plugin',
    accessNote: '导入插件或索引',
    accessNoteEn: 'Import index',
  },
  {
    id: 'plaza:m3u-radio',
    name: 'M3U 歌单与网络电台',
    nameEn: 'M3U Playlists & Radio',
    category: 'open',
    typeLabel: 'M3U / M3U8',
    typeLabelEn: 'M3U / M3U8',
    version: 'Standard',
    description: '订阅或粘贴标准 M3U 歌单与合法公共网络电台直播流。',
    descriptionEn: 'Subscribe to standard M3U playlists and open internet radio streams.',
    capabilities: ['stream', 'playlist'],
    installKind: 'import-m3u',
    accessNote: '添加 M3U',
    accessNoteEn: 'Add M3U',
  },
  {
    id: 'plaza:open-json',
    name: '开放 JSON 歌单 / API 清单',
    nameEn: 'Open JSON Feed / Manifest',
    category: 'open',
    typeLabel: 'Open JSON',
    typeLabelEn: 'Open JSON',
    version: 'v1',
    description: '接入自定义 JSON 曲库或开放搜索 API 清单，无需编写 JS 脚本。',
    descriptionEn: 'Connect open JSON track feeds or declarative search API manifests.',
    capabilities: ['search', 'stream', 'lyrics', 'playlist'],
    installKind: 'import-json',
    accessNote: '添加 JSON',
    accessNoteEn: 'Add JSON',
  },
];

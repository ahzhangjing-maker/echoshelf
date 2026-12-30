export interface RssPresetCatalog {
  id: string;
  name: string;
  url: string;
  category: string;
  description: string;
}

/**
 * Public RSS 2.0 podcast / audiobook catalogs verified for `<enclosure>` audio.
 * URLs prefer the canonical CORS-enabled endpoint when the originally published
 * address redirects through a non-CORS 302 (e.g. storyfm.cn -> feeds.storyfm.cn).
 */
export const RSS_PUBLIC_PRESETS: RssPresetCatalog[] = [
  {
    id: 'shengdongjixi',
    name: '声东击西',
    url: 'https://etw.fm/rss',
    category: '社会观察 / 文化讨论',
    description: '从社会现象切入，聊聊文化、商业与生活方式背后的逻辑',
  },
  {
    id: 'chizaogengxin',
    name: '迟早更新',
    url: 'https://podcast.weareones.com/feed.xml',
    category: '科技 / 商业 / 轻松闲聊',
    description: '围绕科技、商业与生活方式的深度对谈',
  },
  {
    id: 'storyfm',
    name: '故事FM',
    url: 'https://feeds.storyfm.cn/storyfm.xml',
    category: '真实故事 / 口述',
    description: '亲历者口述真实故事，用声音记录普通人的命运与瞬间',
  },
  {
    id: 'kernel-panic',
    name: '内核恐慌 Kernel Panic',
    url: 'https://pan.icu/feed',
    category: '科技 / 商业 / 互联网',
    description: '硬核技术、开源文化与程序员聊天',
  },
  {
    id: 'guiguzaozhidao',
    name: "What's Next｜科技早知道",
    url: 'https://feeds.fireside.fm/guiguzaozhidao/rss',
    category: '科技 / 商业 / 互联网',
    description: '科技商业与硅谷动态',
  },
  {
    id: 'stovol',
    name: '随机波动 Stochastic Volatility',
    url: 'https://feeds.fireside.fm/stovol/rss',
    category: '文化 / 历史 / 深度访谈',
    description: '三位媒体人围绕社会、文化、艺术的深度对谈',
  },
  {
    id: 'huzuohuyou',
    name: '忽左忽右',
    url: 'https://justpodmedia.com/rss/left-right.xml',
    category: '文化 / 历史 / 人文',
    description: 'JustPod 出品的精品人文历史播客，深入讲述大时代下的真实细节',
  },
  {
    id: 'shangyejiushizheyang',
    name: '商业就是这样',
    url: 'https://www.ximalaya.com/album/46587439.xml',
    category: '商业 / 财经 / 消费',
    description: '第一财经旗下人气商业播客，拆解身边熟悉的品牌与商业逻辑',
  },
  {
    id: 'zhixingxiaojiuguan',
    name: '知行小酒馆',
    url: 'https://www.ximalaya.com/album/46199233.xml',
    category: '财经 / 个人成长 / 投资',
    description: '有知有行出品，聊聊投资理财、职业选择与长期主义生活',
  },
  {
    id: 'ritangongyuan',
    name: '日谈公园',
    url: 'https://www.ximalaya.com/album/5574153.xml',
    category: '流行文化 / 音乐 / 对谈',
    description: '国内老牌头部泛文化播客，涵盖音乐、电影、旅行与城市生活',
  },
  {
    id: 'librivox-latest',
    name: 'LibriVox 公版有声书 · 最新发布',
    url: 'https://librivox.org/rss/latest_releases',
    category: '公版有声书',
    description: '自动展开最新 3 本公版有声书的真实音频 RSS',
  },
];

/**
 * Known redirects whose intermediate 302/301 response omits
 * `Access-Control-Allow-Origin`, which makes browser `fetch` fail the whole
 * redirect chain. Rewrite to the canonical CORS-enabled feed endpoint.
 */
const CANONICAL_RSS_ALIASES: Record<string, string> = {
  'https://storyfm.cn/feed/episodes': 'https://feeds.storyfm.cn/storyfm.xml',
  'https://podcast.weareones.com/feed': 'https://podcast.weareones.com/feed.xml',
};

export function normalizeRssFeedUrl(rawUrl: string): string {
  return CANONICAL_RSS_ALIASES[rawUrl.trim().replace(/\/$/, '')] ?? rawUrl;
}

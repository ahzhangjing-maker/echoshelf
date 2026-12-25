import type { Book } from '../types/book';
import { estimateTextDurationSec } from '../utils/format';

function buildTextBook(params: {
  id: string;
  title: string;
  author: string;
  narrator: string;
  description: string;
  language: string;
  tags: string[];
  palette: [string, string, string];
  chapters: { id: string; title: string; audioUrl?: string; durationSec?: number; text: string }[];
  sourceUrl?: string;
}): Book {
  const chapters = params.chapters.map((ch, idx) => ({
    id: ch.id,
    index: idx,
    title: ch.title,
    audioUrl: ch.audioUrl,
    durationSec: ch.durationSec ?? estimateTextDurationSec(ch.text, params.language),
    textContent: ch.text,
  }));
  const totalDurationSec = chapters.reduce((acc, c) => acc + (c.durationSec ?? 0), 0);
  const hasAudio = chapters.some((c) => Boolean(c.audioUrl));

  return {
    id: params.id,
    title: params.title,
    author: params.author,
    narrator: params.narrator,
    description: params.description,
    language: params.language,
    tags: params.tags,
    sourceKind: 'builtin-demo',
    sourceId: 'public-domain-starter',
    sourceUrl: params.sourceUrl,
    coverPalette: params.palette,
    chapters,
    totalDurationSec,
    isFavorite: params.id === 'demo-alice-wonderland',
    addedAt: Date.now() - 3600 * 1000,
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: hasAudio ? 'audio' : 'tts',
      completedChapters: [],
      percent: 0,
    },
  };
}

/**
 * 100% public-domain literary excerpts bundled as starter shelves so users can
 * immediately test audio streaming, Web Speech TTS synced highlighting, bookmarks,
 * sleep timers, and dual-mode switching on first launch.
 */
export const SEED_PUBLIC_DOMAIN_BOOKS: Book[] = [
  buildTextBook({
    id: 'demo-liaozhai',
    title: '聊斋志异 · 经典选篇',
    author: '蒲松龄（清 · 公版古籍）',
    narrator: '系统 TTS 语音朗读',
    description:
      '精选《聊斋志异》公版短篇名作《崂山道士》《画皮》节选与白话导读。点击播放即可体验中文语音朗读、逐句同步高亮跟随与随时打书签记笔记。',
    language: 'zh-CN',
    tags: ['公版古籍', '志怪经典', 'TTS 示范'],
    palette: ['#9E3E26', '#5E2012', '#F7E1D7'],
    chapters: [
      {
        id: 'lz-ch1',
        title: '第一篇 · 崂山道士（节选）',
        text: `邑有王生，行七，故家子。少慕道，闻劳山多仙人，负笈往游。登一顶，有观宇，甚幽。一道士坐蒲团上，素发垂领，而神观爽迈。叩而与语，理甚玄妙。请师之。道士曰：“恐娇惰不能作苦。”答言：“能之。”

其门人甚众，薄暮毕集，王俱与稽首，遂留观中。凌晨，道士呼王去，授以斧，使随众采樵。王谨受教。过月余，手足重茧，不堪其苦，阴有归志。

一夕归，见二人与师共酌。日已暮，尚无灯烛。师乃剪纸如镜，黏壁间，俄顷月明辉室，光鉴毫芒。诸门人环听奔走。一客曰：“良宵胜乐，不可不同。”乃于案上取壶酒，分赉诸徒，且嘱尽醉。

王自思：七八人，壶酒何能遍给？遂各觅盎盂，竞饮先釂，惟恐樽尽，而往复挹注，竟不少减。心奇之。俄一客曰：“蒙赐月明之照，乃尔寂饮，何不呼嫦娥来？”乃以箸掷月中。见一美人自光中出，初不盈尺，至地，遂与人等。纤腰秀项，翩翩作霓裳舞。已而歌曰：“仙仙乎，而还乎，而幽我于广寒乎！”其声清越，烈如箫管。歌毕，盘旋而起，跃登几上，惊顾之间，已复为箸。`,
      },
      {
        id: 'lz-ch2',
        title: '第二篇 · 穿墙之术与归途',
        text: `又一月，苦不可忍，而道士并不传教一术。心不能待，辞曰：“弟子数百里受业仙师，纵不能得长生术，或小有传习，亦可慰求教之心。今阅两三月，不过早樵而暮归，弟子在家，未谙此苦。”

道士笑曰：“我固谓不能作苦，今果然。明早当遣汝行。”王曰：“弟子操作多日，师略授小技，此来为不负也。”道士问：“何术之求？”王曰：“每见师行处，墙壁所不能隔，但得此法足矣。”

道士笑而允之。乃传以诀，令自咒，毕，呼曰：“入之！”王面墙不敢入。又曰：“试入之。”王果从容入，及墙而阻。道士曰：“俯首骤入，勿逡巡！”王果去墙数步，奔而入。及墙，虚若无物；回视，果在墙外矣。大喜，入谢。道士曰：“归宜洁持，否则不验。”遂助资斧遣之归。

抵家，自诩遇仙，坚壁所不能阻。妻不信。王效其作为，去墙数尺，奔而入，头触硬壁，蓦然而踣。妻扶视之，额上坟起，如巨卵焉。妻揶揄之。王惭忿，骂老道士之无良而已。`,
      },
      {
        id: 'lz-ch3',
        title: '第三篇 · 异史氏曰（评点与随想）',
        text: `异史氏曰：闻此事，未有不大笑者；而不知世之为王生者，正复不少。今有傖父，喜疢毒而畏药石，遂有吮痈舐痔者，进宣威逞暴之术，以迎其旨，绐之曰：“执此以往，可以横行而无碍。”初试未尝不小效，遂谓天下之大，举可以如是行矣，势不至触硬壁而颠蹶不止也。

在快节奏的现代生活里重听《崂山道士》，你会发现蒲松龄的讽刺既轻盈又犀利。凡事若只贪图穿墙走捷径，却不愿耐住日常采樵的寂寞与功夫，终究难免额头碰壁。这也正是古典短篇百听不厌的回甘所在。`,
      },
    ],
  }),
  buildTextBook({
    id: 'demo-alice-wonderland',
    title: "Alice's Adventures in Wonderland",
    author: 'Lewis Carroll (Public Domain · 1865)',
    narrator: 'LibriVox Volunteers & TTS Dual-Mode',
    description:
      '双模体验示范书：同时包含 LibriVox 免费公版有声书真实音频流与原版英文同步文稿！在播放台可一键切换「原声有声书」和「TTS 文本朗读」，体验倍速、定时关闭与双语精听。',
    language: 'en-US',
    tags: ['Public Domain', 'LibriVox 音频', '双模示范'],
    palette: ['#2F5A6B', '#183340', '#D9EDF5'],
    sourceUrl: 'https://librivox.org/alices-adventures-in-wonderland-by-lewis-carroll-5/',
    chapters: [
      {
        id: 'alice-ch1',
        title: 'Chapter I · Down the Rabbit-Hole',
        audioUrl:
          'https://www.archive.org/download/alices_adventures_1005_librivox/wonderland_01_carroll_64kb.mp3',
        durationSec: 653,
        text: `Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, "and what is the use of a book," thought Alice "without pictures or conversations?"

So she was considering in her own mind (as well as she could, for the hot day made her feel very sleepy and stupid), whether the pleasure of making a daisy-chain would be worth the trouble of getting up and picking the daisies, when suddenly a White Rabbit with pink eyes ran close by her.

There was nothing so very remarkable in that; nor did Alice think it so very much out of the way to hear the Rabbit say to itself, "Oh dear! Oh dear! I shall be late!" But when the Rabbit actually took a watch out of its waistcoat-pocket, and looked at it, and then hurried on, Alice started to her feet, for it flashed across her mind that she had never before seen a rabbit with either a waistcoat-pocket, or a watch to take out of it.

Burning with curiosity, she ran across the field after it, and fortunately was just in time to see it pop down a large rabbit-hole under the hedge. In another moment down went Alice after it, never once considering how in the world she was to get out again.`,
      },
      {
        id: 'alice-ch2',
        title: 'Chapter II · The Pool of Tears',
        audioUrl:
          'https://www.archive.org/download/alices_adventures_1005_librivox/wonderland_02_carroll_64kb.mp3',
        durationSec: 615,
        text: `"Curiouser and curiouser!" cried Alice (she was so much surprised, that for the moment she quite forgot how to speak good English); "now I'm opening out like the largest telescope that ever was! Good-bye, feet!"

"Oh, my poor little feet, I wonder who will put on your shoes and stockings for you now, dears? I'm sure I shan't be able! I shall be a great deal too far off to trouble myself about you: you must manage the best way you can."

Just then her head struck against the roof of the hall: in fact she was now more than nine feet high, and she at once took up the little golden key and hurried off to the garden door. Poor Alice! It was as much as she could do, lying down on one side, to look through into the garden with one eye; but to get through was more hopeless than ever: she sat down and began to cry again.`,
      },
    ],
  }),
  buildTextBook({
    id: 'demo-daodejing',
    title: '道德经 · 睡前声景选读',
    author: '老子（春秋 · 公版经典）',
    narrator: '系统 TTS 语音朗读',
    description:
      '收录《道德经》公版原典精选章节与静心释义。推荐搭配 0.85x 慢速朗读与「15 分钟睡眠定时」，感受深夜静听古籍的从容节奏。',
    language: 'zh-CN',
    tags: ['哲学经典', '睡前助眠', '公版'],
    palette: ['#39594A', '#1F362C', '#DCECE4'],
    chapters: [
      {
        id: 'ddj-ch1',
        title: '第一章 · 道可道，非常道',
        text: `道可道，非常道；名可名，非常名。无名天地之始，有名万物之母。故常无欲，以观其妙；常有欲，以观其徼。此两者，同出而异名，同谓之玄。玄之又玄，众妙之门。

简注：可以用语言完全穷尽的规律，就不是永恒不变的大道。保持内心澄明无执，方能体察万物生发之前的微妙；带着观察与实践进入世界，也能看清事物的边界与运行。`,
      },
      {
        id: 'ddj-ch2',
        title: '第八章 · 上善若水',
        text: `上善若水。水善利万物而不争，处众人之所恶，故几于道。居善地，心善渊，与善仁，言善信，政善治，事善能，动善时。夫唯不争，故无尤。

简注：最高的善意像水一样，滋养万物却从不争功夺利，甘愿停留在低处，因此最接近大道。居住选安宁之地，存心如深渊般沉静，待人真诚友善，做事把握恰当时机，便少有怨咎。`,
      },
      {
        id: 'ddj-ch3',
        title: '第十六章 · 致虚极，守静笃',
        text: `致虚极，守静笃。万物并作，吾以观复。夫物芸芸，各复归其根。归根曰静，静曰复命。复命曰常，知常曰明。

简注：让心灵回归至极的空明，守住深沉笃定的宁静。看世间万物纷繁生长，而我静观它们循环往复的规律。回归本源就是宁静，懂得恒常之道，内心便通透清明。`,
      },
    ],
  }),
];

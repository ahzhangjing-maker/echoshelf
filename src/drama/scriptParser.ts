import { generateId } from '../utils/format';

export interface DramaScriptLine {
  id: string;
  index: number;
  role: string;
  type: 'narrator' | 'dialogue';
  text: string;
  emotion?: string;
}

export interface DramaRoleCast {
  role: string;
  lineCount: number;
  color: string;
  voiceId: string;
  rate: number;
  pitch: number;
  emotion?: string;
}

const ROLE_COLORS = [
  '#C45D35',
  '#345448',
  '#3B5BDB',
  '#8B4367',
  '#B86B1A',
  '#0E7490',
  '#6D28D9',
  '#BE185D',
];

const ZH_SPEECH_VERBS =
  '(?:笑着说|低声说|轻声说|大声说|冷笑道|微笑道|笑曰|大笑道|叹息道|叹道|问道|答道|笑道|怒道|喊道|叫道|说道|嘱咐道|告辞道|回答道|解释道|补充道|说|道|问|答|喊|叹|笑|骂|曰)';

const ZH_TRAILING_ACTIONS =
  /(?:微微颔首|微微一笑|拱手|抱拳|颔首|点头|摇头|起身|转身|抬头|低头|皱眉|挥手|摆手|叹气|叹了口气|笑了笑|微微|轻轻|缓缓|连忙|急忙|沉声|高声|低声|轻声|大声|冷冷|淡然|坦然|急切|惊呼|连忙|笑着|哭着|怒着|一[笑叹愣惊])+$/;

const EN_SPEECH_VERBS =
  '(?:said|asked|replied|whispered|shouted|cried|exclaimed|answered|muttered|laughed|called|added|thought)';

const ROLE_STOPWORDS = new Set([
  '但是', '然而', '于是', '所以', '因为', '如果', '虽然', '接着', '忽然', '突然', '然后',
  '此时', '这时', '当时', '只见', '原来', '其实', '不过', '而且', '并且', '大家', '众人',
  '有人', '他们', '她们', '我们', '你们', '自己', '这里', '那里', '没有', '不是', '什么',
  '怎么', '这个', '那个', '一点', '一下', '一声', '心里', '心中', '听见', '看见', '说道',
  '曰', '呼', '辞', '言', '问', '答', '笑', '叹', '答言', '给之曰', '已而歌', '已而', '乃', '遂',
  'The', 'And', 'But', 'Then', 'When', 'While', 'She', 'He', 'They', 'It', 'This', 'That',
]);

function cleanRoleCandidate(raw: string): string | null {
  const cleaned = raw
    .replace(/^[，。！？、；：,\s“”"'‘’（）()]+/, '')
    .replace(/[，。！？、；：,\s“”"'‘’（）()]+$/, '')
    .replace(/^(?:只见|却见|忽听|只听|这时|此时|忽然|便|又|也|却|遂|乃|于是|接着|俄|已而)/, '')
    .replace(/(?:曰|言|歌|辞|呼)$/, '')
    .trim();

  if (!cleaned || cleaned.length < 1 || cleaned.length > 14) return null;
  if (ROLE_STOPWORDS.has(cleaned)) return null;
  if (/^\d+$/.test(cleaned)) return null;
  return cleaned;
}

const ZH_SPEAKER_BEFORE_RE = new RegExp(`^(.{1,16}?)${ZH_SPEECH_VERBS}[：:,，\\s]*$`);
const EN_SPEAKER_BEFORE_RE = new RegExp(
  `((?:[A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,2}))\\s+(?:[a-z]+ly\\s+)?${EN_SPEECH_VERBS}[,:\\s]*$`
);
const ZH_SPEAKER_AFTER_RE = new RegExp(
  `^[，,\\s]*([\\u4e00-\\u9fff]{1,10}?)${ZH_SPEECH_VERBS}`
);
const EN_SPEAKER_AFTER_1_RE = new RegExp(
  `^[,\\s]*${EN_SPEECH_VERBS}\\s+(?:the\\s+)?([A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,2})`
);
const EN_SPEAKER_AFTER_2_RE = new RegExp(
  `^[,\\s]*([A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,2})\\s+${EN_SPEECH_VERBS}`
);

function detectSpeakerBefore(contextBefore: string): string | null {
  const rawTail = contextBefore.slice(-48).trim();
  if (!rawTail) return null;

  // Focus on the final clause after sentence punctuation
  const clause = rawTail.split(/[。！？；!?;]/).pop()?.trim() || rawTail;

  // Chinese pattern: "...王生拱手笑道：" or "...道士微微颔首道："
  const zhMatch = clause.match(ZH_SPEAKER_BEFORE_RE);
  if (zhMatch) {
    let subject = zhMatch[1].split(/[，,\s]/).pop()?.trim() || zhMatch[1].trim();
    subject = subject.replace(ZH_TRAILING_ACTIONS, '').trim();
    // Handle patterns like "王生对道士" -> take subject before "对/向/朝/跟"
    const preTarget = subject.match(/^([\u4e00-\u9fff]{1,4})[对向朝跟与]/);
    if (preTarget) subject = preTarget[1];
    const role = cleanRoleCandidate(subject);
    if (role) return role;
  }

  // Chinese simple colon attribution: "张三："
  const zhColon = clause.match(/([\u4e00-\u9fff]{2,5})[：:]\s*$/);
  if (zhColon) {
    const role = cleanRoleCandidate(zhColon[1]);
    if (role) return role;
  }

  // English pattern: "Alice said," / "The White Rabbit cried:"
  const enMatch = clause.match(EN_SPEAKER_BEFORE_RE);
  if (enMatch) {
    const role = cleanRoleCandidate(enMatch[1]);
    if (role) return role;
  }

  return null;
}

function detectSpeakerAfter(contextAfter: string): string | null {
  const head = contextAfter.slice(0, 40).trim();
  if (!head) return null;

  // Chinese post-quote: "王生低声答道。" — strip trailing action modifiers from the name
  // (e.g. "王生低声" -> "王生") instead of letting the greedy group swallow them.
  const zhMatch = head.match(ZH_SPEAKER_AFTER_RE);
  if (zhMatch) {
    const subject = zhMatch[1].replace(ZH_TRAILING_ACTIONS, '').trim();
    const role = cleanRoleCandidate(subject);
    if (role) return role;
  }

  // English post-quote: "said Alice" or "Alice replied"
  const enPost1 = head.match(EN_SPEAKER_AFTER_1_RE);
  if (enPost1) {
    const role = cleanRoleCandidate(enPost1[1]);
    if (role) return role;
  }
  const enPost2 = head.match(EN_SPEAKER_AFTER_2_RE);
  if (enPost2) {
    const role = cleanRoleCandidate(enPost2[1]);
    if (role) return role;
  }

  return null;
}

function inferLineEmotion(text: string, context: string): string | undefined {
  if (/[！!]{1,}$/.test(text) || /怒|喊|叫|惊|cried|shouted|exclaimed/i.test(context)) {
    return '激动高昂';
  }
  if (/[？?]$/.test(text) || /问|疑|asked/i.test(context)) {
    return '好奇探询';
  }
  if (/轻声|低声|叹|幽幽|whispered|muttered|sighed/i.test(context)) {
    return '轻柔低沉';
  }
  if (/笑|喜|laughed|smiled/i.test(context)) {
    return '轻快愉悦';
  }
  return undefined;
}

/**
 * Parse novel/story chapter text into structured Radio Drama lines with Narrator + Character attribution.
 * Handles Chinese (“...” / 「...」) and English ("...") quotations + multi-turn speaker alternation.
 */
export function parseNovelToDramaScript(rawText: string): {
  lines: DramaScriptLine[];
  roles: DramaRoleCast[];
} {
  const paragraphs = rawText
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const lines: DramaScriptLine[] = [];
  const recentSpeakers: string[] = [];
  let unknownCounter = 1;

  const rememberSpeaker = (speaker: string) => {
    const filtered = recentSpeakers.filter((s) => s !== speaker);
    filtered.unshift(speaker);
    recentSpeakers.length = 0;
    recentSpeakers.push(...filtered.slice(0, 4));
  };

  // Match Chinese quotes (“...”, 「...」, 『...』) and standard English double quotes ("...")
  // Allow single-character dialogue (e.g. "好！") and long monologues up to 1200 chars.
  const quoteRegex = /(?:“([^”]{1,1200})”|「([^」]{1,1200})」|『([^』]{1,1200})』|"([^"]{1,1200})")/g;

  for (const para of paragraphs) {
    // Check explicit script-style line: "角色名：台词内容"
    const scriptPrefix = para.match(/^([\u4e00-\u9fffA-Za-z]{2,10})[：:]\s*(.+)$/);
    if (
      scriptPrefix &&
      !/^第[零一二三四五六七八九十百千万0-9]+[章节回]/.test(scriptPrefix[1]) &&
      !ROLE_STOPWORDS.has(scriptPrefix[1]) &&
      !quoteRegex.test(para)
    ) {
      const role = cleanRoleCandidate(scriptPrefix[1]) || '旁白';
      const content = scriptPrefix[2].trim();
      if (role !== '旁白') rememberSpeaker(role);
      lines.push({
        id: generateId('dl'),
        index: lines.length,
        role,
        type: role === '旁白' ? 'narrator' : 'dialogue',
        text: content,
        emotion: inferLineEmotion(content, para),
      });
      continue;
    }

    quoteRegex.lastIndex = 0;
    let cursor = 0;
    let match: RegExpExecArray | null;
    let matchedAny = false;

    while ((match = quoteRegex.exec(para)) !== null) {
      matchedAny = true;
      const before = para.slice(cursor, match.index).trim();
      const spoken = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? '').trim();
      const after = para.slice(match.index + match[0].length);

      if (before.length > 0) {
        lines.push({
          id: generateId('dl'),
          index: lines.length,
          role: '旁白',
          type: 'narrator',
          text: before,
        });
      }

      if (spoken.length > 0) {
        const fullBefore = para.slice(0, match.index);
        let speaker = detectSpeakerBefore(fullBefore) || detectSpeakerAfter(after);

        if (!speaker) {
          // If two speakers were recently alternating, switch to the other recent speaker
          if (recentSpeakers.length >= 2) {
            speaker = recentSpeakers[1];
          } else if (recentSpeakers.length === 1) {
            speaker = recentSpeakers[0];
          } else {
            speaker = `角色 ${unknownCounter}`;
            unknownCounter++;
          }
        }

        rememberSpeaker(speaker);
        lines.push({
          id: generateId('dl'),
          index: lines.length,
          role: speaker,
          type: 'dialogue',
          text: spoken,
          emotion: inferLineEmotion(spoken, `${fullBefore.slice(-24)} ${after.slice(0, 24)}`),
        });
      }

      cursor = match.index + match[0].length;
    }

    if (!matchedAny) {
      lines.push({
        id: generateId('dl'),
        index: lines.length,
        role: '旁白',
        type: 'narrator',
        text: para,
      });
    } else {
      const trailing = para.slice(cursor).trim();
      if (trailing.length > 1) {
        lines.push({
          id: generateId('dl'),
          index: lines.length,
          role: '旁白',
          type: 'narrator',
          text: trailing,
        });
      }
    }
  }

  // Build role cast with distinct pitch offsets so multi-voice drama sounds differentiated even on system TTS
  const counts = new Map<string, number>();
  for (const line of lines) {
    counts.set(line.role, (counts.get(line.role) ?? 0) + 1);
  }

  const orderedRoles = Array.from(counts.entries()).sort((a, b) => {
    if (a[0] === '旁白') return -1;
    if (b[0] === '旁白') return 1;
    return b[1] - a[1];
  });

  const PITCH_OFFSETS = [1.0, 1.12, 0.88, 1.2, 0.82, 1.06, 0.94, 1.16];
  const roles: DramaRoleCast[] = orderedRoles.map(([role, lineCount], idx) => ({
    role,
    lineCount,
    color: role === '旁白' ? '#6E665C' : ROLE_COLORS[(idx - 1 + ROLE_COLORS.length) % ROLE_COLORS.length],
    voiceId: '',
    rate: role === '旁白' ? 1.0 : 1.04,
    pitch: role === '旁白' ? 1.0 : PITCH_OFFSETS[idx % PITCH_OFFSETS.length],
    emotion: role === '旁白' ? '沉稳叙事' : '自然对话',
  }));

  return { lines, roles };
}

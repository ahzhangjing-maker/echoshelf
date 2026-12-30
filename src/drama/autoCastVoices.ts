import type { UnifiedVoice } from '../tts/adapters';
import type { DramaRoleCast } from './scriptParser';

const NARRATOR_RE = /^(旁白|narrator|讲述者|解说)$/i;
const FEMALE_ROLE_RE =
  /(姐|妹|娘|婆|女|姑|妻|母|夫人|小姐|公主|王后|皇后|太后|丫鬟|仙子|兰|雪|月|梅|莲|雅|芳|琪|瑶|婷|燕|凤|霞|丽|静|lady|miss|mrs|ms|queen|princess|girl|woman|mother|sister|alice)/i;
const MALE_ROLE_RE =
  /(哥|弟|父|爷|叔|伯|王|帝|将|公|少爷|先生|老|师父|道士|和尚|将军|公子|大夫|博士|sir|mr|king|lord|prince|boy|man|father|brother|doctor|captain|holmes|watson)/i;

const FEMALE_VOICE_RE =
  /(female|woman|xiaoxiao|xiaoyi|xiaomo|xiaoxuan|xiaohan|xiaorui|xiaoshuang|meijia|tingting|ting-ting|sinji|samantha|ava|victoria|karen|moira|aria|jenny|zf_|af_|bf_)/i;
const MALE_VOICE_RE =
  /(male|\bman\b|yunxi|yunjian|yunyang|yunxia|yunye|yunze|daniel|alex|guy|christopher|ryan|zm_|am_|bm_)/i;

export type InferredGender = 'narrator' | 'female' | 'male' | 'neutral';

export function inferRoleGender(roleName: string): InferredGender {
  const name = roleName.trim();
  if (!name || NARRATOR_RE.test(name)) return 'narrator';
  if (FEMALE_ROLE_RE.test(name)) return 'female';
  if (MALE_ROLE_RE.test(name)) return 'male';
  return 'neutral';
}

export function inferVoiceGender(voice: UnifiedVoice): 'female' | 'male' | 'neutral' {
  const haystack = `${voice.id} ${voice.name}`;
  if (FEMALE_VOICE_RE.test(haystack)) return 'female';
  if (MALE_VOICE_RE.test(haystack)) return 'male';
  return 'neutral';
}

/**
 * Director Mode Auto-Casting:
 * Automatically assigns distinct voices, subtle pitch & rate differentiation across narrator
 * and inferred female/male/neutral characters using the user's available unified voices.
 */
export function autoAssignDramaVoices(
  roles: readonly DramaRoleCast[],
  voices: readonly UnifiedVoice[],
  langPrefix = 'zh'
): DramaRoleCast[] {
  const prefix = langPrefix.toLowerCase().slice(0, 2);
  const langMatched = voices.filter((v) => (v.lang || '').toLowerCase().startsWith(prefix));
  const pool = langMatched.length > 0 ? langMatched : [...voices];

  const femalePool = pool.filter((v) => inferVoiceGender(v) === 'female');
  const malePool = pool.filter((v) => inferVoiceGender(v) === 'male');
  const otherPool = pool.filter((v) => inferVoiceGender(v) === 'neutral');

  const usedIds = new Set<string>();
  const pickFrom = (preferred: UnifiedVoice[], fallback: UnifiedVoice[]): UnifiedVoice | undefined => {
    const freshPreferred = preferred.find((v) => !usedIds.has(v.id));
    if (freshPreferred) {
      usedIds.add(freshPreferred.id);
      return freshPreferred;
    }
    const freshFallback = fallback.find((v) => !usedIds.has(v.id));
    if (freshFallback) {
      usedIds.add(freshFallback.id);
      return freshFallback;
    }
    return preferred[0] ?? fallback[0];
  };

  let charIdx = 0;
  return roles.map((role) => {
    const kind = inferRoleGender(role.role);
    if (kind === 'narrator') {
      const narratorVoice = pickFrom([...otherPool, ...malePool, ...femalePool], pool);
      return {
        ...role,
        voiceId: narratorVoice?.id ?? role.voiceId,
        rate: 1.0,
        pitch: 1.0,
      };
    }

    charIdx += 1;
    let chosen: UnifiedVoice | undefined;
    let defaultPitch = 1.0;
    let defaultRate = 1.0;

    if (kind === 'female') {
      chosen = pickFrom(femalePool, pool);
      defaultPitch = Number((1.05 + ((charIdx % 3) - 1) * 0.05).toFixed(2));
      defaultRate = Number((1.02 + (charIdx % 2) * 0.03).toFixed(2));
    } else if (kind === 'male') {
      chosen = pickFrom(malePool, pool);
      defaultPitch = Number((0.92 + ((charIdx % 3) - 1) * 0.04).toFixed(2));
      defaultRate = Number((0.98 + (charIdx % 2) * 0.04).toFixed(2));
    } else {
      const alternating = charIdx % 2 === 1 ? [...femalePool, ...malePool] : [...malePool, ...femalePool];
      chosen = pickFrom(alternating, pool);
      defaultPitch = Number((0.95 + (charIdx % 4) * 0.05).toFixed(2));
      defaultRate = Number((0.97 + (charIdx % 3) * 0.04).toFixed(2));
    }

    return {
      ...role,
      voiceId: chosen?.id ?? role.voiceId,
      rate: Math.max(0.7, Math.min(1.6, defaultRate)),
      pitch: Math.max(0.7, Math.min(1.4, defaultPitch)),
    };
  });
}

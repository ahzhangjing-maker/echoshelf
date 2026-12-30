import { describe, expect, it } from 'vitest';
import type { UnifiedVoice } from '../tts/adapters';
import type { DramaRoleCast } from './scriptParser';
import { autoAssignDramaVoices, inferRoleGender } from './autoCastVoices';

const baseVoice = {
  engineId: 'desktop-neural' as const,
  category: 'neural' as const,
  isLocal: true,
  supportsEmotion: false,
  supportsAudioExport: true,
};

const mockVoices: UnifiedVoice[] = [
  { ...baseVoice, id: 'zh-CN-YunyangNeural', name: '云扬', lang: 'zh-CN' },
  { ...baseVoice, id: 'zh-CN-XiaoxiaoNeural', name: '晓晓', lang: 'zh-CN' },
  { ...baseVoice, id: 'zh-CN-YunxiNeural', name: '云希', lang: 'zh-CN' },
  { ...baseVoice, id: 'zh-CN-XiaoyiNeural', name: '晓伊', lang: 'zh-CN' },
  { ...baseVoice, id: 'en-US-AvaNeural', name: 'Ava', lang: 'en-US' },
];

const mockRoles: DramaRoleCast[] = [
  { role: '旁白', color: '#64748b', voiceId: '', rate: 1, pitch: 1, lineCount: 10 },
  { role: '林小姐', color: '#ec4899', voiceId: '', rate: 1, pitch: 1, lineCount: 5 },
  { role: '王先生', color: '#3b82f6', voiceId: '', rate: 1, pitch: 1, lineCount: 4 },
  { role: '小雪', color: '#10b981', voiceId: '', rate: 1, pitch: 1, lineCount: 3 },
];

describe('autoAssignDramaVoices (Director Mode)', () => {
  it('infers narrator, female, male, and neutral roles accurately', () => {
    expect(inferRoleGender('旁白')).toBe('narrator');
    expect(inferRoleGender('Narrator')).toBe('narrator');
    expect(inferRoleGender('林小姐')).toBe('female');
    expect(inferRoleGender('王先生')).toBe('male');
    expect(inferRoleGender('未知路人')).toBe('neutral');
  });

  it('assigns distinct language-matched gendered voices to each role', () => {
    const assigned = autoAssignDramaVoices(mockRoles, mockVoices, 'zh');
    expect(assigned).toHaveLength(4);
    const ids = assigned.map((r) => r.voiceId);
    // All 4 roles get distinct Chinese voices
    expect(new Set(ids).size).toBe(4);
    expect(ids.every((id) => id.startsWith('zh-CN-'))).toBe(true);
    // Female roles get female voices
    expect(['zh-CN-XiaoxiaoNeural', 'zh-CN-XiaoyiNeural']).toContain(assigned[1].voiceId);
    expect(['zh-CN-XiaoxiaoNeural', 'zh-CN-XiaoyiNeural']).toContain(assigned[3].voiceId);
    // Male role gets male voice
    expect(['zh-CN-YunyangNeural', 'zh-CN-YunxiNeural']).toContain(assigned[2].voiceId);
  });

  it('gracefully differentiates pitch/rate even when voice pool is empty', () => {
    const assigned = autoAssignDramaVoices(mockRoles, [], 'zh');
    expect(assigned[0].pitch).toBe(1.0);
    expect(assigned[1].pitch).not.toBe(assigned[2].pitch);
  });
});

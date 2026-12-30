import { describe, expect, it } from 'vitest';
import { pickBestNaturalSystemVoice, scoreNaturalVoice, type TTSVoiceOption } from './ttsEngine';

describe('ttsEngine voice scoring & selection', () => {
  const voices: TTSVoiceOption[] = [
    { voiceURI: 'compact-zh', name: 'Ting-Ting Compact', lang: 'zh-CN', localService: true },
    { voiceURI: 'siri-zh', name: 'Siri Voice 2 (Enhanced)', lang: 'zh-CN', localService: true },
    {
      voiceURI: 'edge-zh',
      name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)',
      lang: 'zh-CN',
      localService: false,
    },
    { voiceURI: 'novelty-en', name: 'Zarvox Robot', lang: 'en-US', localService: true },
    { voiceURI: 'samantha-en', name: 'Samantha (Enhanced)', lang: 'en-US', localService: true },
  ];

  it('ranks Online Natural voices above Enhanced/Siri and penalizes Compact/Robot voices', () => {
    const naturalScore = scoreNaturalVoice(voices[2], 'zh');
    const enhancedScore = scoreNaturalVoice(voices[1], 'zh');
    const compactScore = scoreNaturalVoice(voices[0], 'zh');
    const robotScore = scoreNaturalVoice(voices[3], 'en');

    expect(naturalScore).toBeGreaterThan(enhancedScore);
    expect(enhancedScore).toBeGreaterThan(compactScore);
    expect(scoreNaturalVoice(voices[4], 'en')).toBeGreaterThan(robotScore);
    expect(robotScore).toBeLessThan(10);
  });

  it('picks the highest-scoring voice matching the target language prefix', () => {
    expect(pickBestNaturalSystemVoice(voices, 'zh')?.voiceURI).toBe('edge-zh');
    expect(pickBestNaturalSystemVoice(voices, 'en')?.voiceURI).toBe('samantha-en');
  });

  it('falls back to the best available voice when target language is absent and handles empty list', () => {
    expect(pickBestNaturalSystemVoice([], 'zh')).toBeNull();
    expect(pickBestNaturalSystemVoice(voices, 'ja')?.voiceURI).toBe('edge-zh');
  });
});

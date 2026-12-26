import React, { useState } from 'react';
import {
  AudioLines,
  ChevronLeft,
  ChevronRight,
  FolderSearch,
  Sparkles,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BrandLogo } from './BrandLogo';

export const ONBOARDING_STORAGE_KEY = 'echoshelf_onboarding_done_v2';

interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS_ZH = [
  {
    badge: '1 / 3 · 本地优先、全局拖放与网页速听',
    title: '把书籍、音频与网页文章变成私人有声书架',
    icon: FolderSearch,
    points: [
      '在任意页面直接拖放 MP3 / M4B（自动拆解内嵌章节与封面）及 TXT / EPUB / PDF / DOCX / 无 DRM MOBI 即可入库。',
      '支持粘贴网页文章链接或 Markdown 笔记一键转有声书，桌面端还能零拷贝直读硬盘文件夹并直连 NAS（Audiobookshelf / OPDS）。',
      '零遥测、不强制登录、默认永不上传你的本地书籍与笔记，按 Ctrl/Cmd + K 可全局瞬搜全库。',
    ],
    ctaLabel: '前往导入 / 网页速听',
    ctaTab: 'import' as const,
  },
  {
    badge: '2 / 3 · 专业听感与精听利器',
    title: '沉浸听书台 + 睡眠淡出 + 久停智能回退',
    icon: AudioLines,
    points: [
      '支持人声增强、智能跳过静音、A-B 区间复读、按书跳过片头/片尾、睡眠定时 15 秒平滑淡出与久停自动回退。',
      '桌面端关闭窗口自动缩进托盘继续听书，支持置顶迷你悬浮字幕窗与 Ctrl+Alt+Space 全局热键。',
      '原声与 TTS 双模逐句高亮，悬停任意一句可一键摘录书签或生成 1080×1350 精美金句海报 PNG。',
    ],
    ctaLabel: '打开沉浸播放台',
    ctaTab: 'player' as const,
  },
  {
    badge: '3 / 3 · 免费开源 AI 声音工作台',
    title: '自然人声、发音词典、广播剧与离线智能伴读',
    icon: Sparkles,
    points: [
      '桌面端免 Docker 内置免费神经真人声，支持「TTS 发音词典 / 多音字纠错」与自动探测本机 Kokoro / Piper / Ollama。',
      '有声书工坊可批量合成带封面标签的 MP3 / M4B 章节包；广播剧台支持小说角色识别与混音 WAV 导出。',
      'AI 智能伴读 100% 离线即可生成章节总结、人物关系图谱与原文溯源问答。',
    ],
    ctaLabel: '逛逛 AI 音色工坊',
    ctaTab: 'voices' as const,
  },
];

const STEPS_EN = [
  {
    badge: '1 / 3 · Local-First, Global Drop & Web Reader',
    title: 'Turn Books, Audio & Web Articles into Your Private Library',
    icon: FolderSearch,
    points: [
      'Drag & drop MP3/M4B (native embedded chapters & covers), TXT, EPUB, PDF, DOCX, or DRM-free MOBI anywhere in the app.',
      'Paste any article URL or Markdown notes for instant listening, stream local folders zero-copy on Desktop, or connect Audiobookshelf & OPDS.',
      'Zero telemetry, no sign-in required, and instant Ctrl/Cmd + K Command Palette across your entire library.',
    ],
    ctaLabel: 'Go to Import / Web Reader',
    ctaTab: 'import' as const,
  },
  {
    badge: '2 / 3 · Studio-Grade Listening Ergonomics',
    title: 'Immersive Player, Sleep Fade-Out & Smart Rewind',
    icon: AudioLines,
    points: [
      'Built-in Voice Boost, Trim Silence, A-B Loop, per-book Skip Intro/Outro, smooth 15s Sleep Timer fade-out, and Smart Rewind after long pauses.',
      'Minimize to system tray on Desktop, pop out an always-on-top mini subtitle bar, and control playback via global media hotkeys.',
      'Hover any synced sentence to bookmark or export a 1080×1350 shareable Quote Card PNG.',
    ],
    ctaLabel: 'Open Immersive Player',
    ctaTab: 'player' as const,
  },
  {
    badge: '3 / 3 · Free Open-Source AI Audio Workbench',
    title: 'Neural Voices, Pronunciation Lexicon, Radio Drama & Offline AI',
    icon: Sparkles,
    points: [
      'Zero-Docker free neural voices on Desktop, custom global/per-book Pronunciation Dictionary, and auto-discovery for Kokoro / Piper / Ollama.',
      'Batch synthesize ID3v2-tagged MP3/M4B chapters in Audiobook Studio, or cast multi-voice Radio Dramas with ambient soundscapes.',
      '100% offline AI Reading Companion with grounded verbatim quotes, character graphs, and chapter summaries.',
    ],
    ctaLabel: 'Explore Voice Workshop',
    ctaTab: 'voices' as const,
  },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ open, onClose }) => {
  const { setActiveTab, resolvedLocale } = useEchoShelf();
  const isEn = resolvedLocale === 'en';
  const [stepIdx, setStepIdx] = useState(0);

  if (!open) return null;

  const steps = isEn ? STEPS_EN : STEPS_ZH;
  const current = steps[stepIdx];
  const Icon = current.icon;

  const finishAndClose = () => {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    } catch {
      // ignore storage quota
    }
    setStepIdx(0);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'EchoShelf Quick Tour' : 'EchoShelf 新手快速引导'}
      onClick={finishAndClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl border p-6 sm:p-7 space-y-5 relative"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BrandLogo size={24} decorative />
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              {current.badge}
            </span>
          </div>
          <button
            type="button"
            onClick={finishAndClose}
            aria-label={isEn ? 'Skip tour' : '跳过引导'}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>{isEn ? 'Skip' : '跳过'}</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-start gap-3.5">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Icon className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-serif-editorial text-xl font-bold leading-snug">
              {current.title}
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {isEn
                ? 'EchoShelf — Every book deserves a voice'
                : 'EchoShelf · 回声 — 让每一本书，都被听见'}
            </p>
          </div>
        </div>

        <ul className="space-y-2.5">
          {current.points.map((pt, i) => (
            <li
              key={i}
              className="p-3 rounded-2xl text-xs sm:text-sm leading-relaxed flex items-start gap-2.5"
              style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }}
            >
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5 text-white font-tabular"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {i + 1}
              </span>
              <span>{pt}</span>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-center gap-1.5 pt-1">
          {steps.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setStepIdx(i)}
              aria-label={`Step ${i + 1}`}
              className="h-1.5 rounded-full transition-all cursor-pointer"
              style={{
                width: i === stepIdx ? '24px' : '8px',
                backgroundColor: i === stepIdx ? 'var(--accent)' : 'var(--border-strong)',
              }}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              finishAndClose();
              setActiveTab(current.ctaTab);
            }}
            className="text-xs font-medium hover:underline cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            {current.ctaLabel} →
          </button>

          <div className="flex items-center gap-2">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{isEn ? 'Back' : '上一步'}</span>
              </button>
            )}
            {stepIdx < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <span>{isEn ? 'Next' : '下一步'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finishAndClose}
                className="inline-flex items-center gap-1 px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <span>{isEn ? 'Start Listening' : '立即开始听书'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

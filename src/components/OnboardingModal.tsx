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

const STEPS = [
  {
    badge: '1 / 3 · 本地优先与零拷贝导入',
    title: '把你的音频与电子书变成私人有声书架',
    icon: FolderSearch,
    points: [
      '支持 MP3 / M4B（自动拆解内嵌原书章节与封面）及 TXT / EPUB / PDF / DOCX / 无 DRM MOBI。',
      '桌面端支持「一键扫描本地文件夹」零拷贝直读，GB 级有声书秒入库、不占双份空间。',
      '零遥测、不强制登录、默认永不上传你的书籍与笔记；可在书架按自定义「书单」自由分组。',
    ],
    ctaLabel: '前往导入 / 书源',
    ctaTab: 'import' as const,
  },
  {
    badge: '2 / 3 · 专业听感与精听利器',
    title: '沉浸听书台 + 系统托盘常驻后台',
    icon: AudioLines,
    points: [
      '支持「人声增强」「智能跳过长静音」「A-B 区间精听复读」与全书跨章节搜词跳读。',
      '桌面端关闭窗口可自动缩进右下角托盘继续听书，支持托盘右键切章与 Ctrl+Alt+Space 全局热键。',
      '原声与 TTS 双模同步逐句高亮，随时按 B 键记书签，一键导出 Markdown 笔记。',
    ],
    ctaLabel: '打开沉浸播放台',
    ctaTab: 'player' as const,
  },
  {
    badge: '3 / 3 · 免费开源 AI 声音工作台',
    title: '自然人声、有声书导出、广播剧与智能伴读',
    icon: Sparkles,
    points: [
      'AI 音色工坊支持「一键优选系统自然人声」与自动探测本机 Kokoro / Piper / Ollama 服务。',
      '有声书工坊可将电子书批量合成为带封面标签的 MP3 / M4B 章节包，广播剧支持混音 WAV 导出。',
      'AI 智能伴读 100% 离线即可生成原文总结、人物关系图谱与溯源问答，也可直连本地 Ollama。',
    ],
    ctaLabel: '逛逛 AI 音色工坊',
    ctaTab: 'voices' as const,
  },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ open, onClose }) => {
  const { setActiveTab } = useEchoShelf();
  const [stepIdx, setStepIdx] = useState(0);

  if (!open) return null;

  const current = STEPS[stepIdx];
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
      aria-label="EchoShelf 新手快速引导"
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
            aria-label="跳过引导"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>跳过</span>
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
              EchoShelf · 回声 — 让每一本书，都被听见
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
                className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5 text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {i + 1}
              </span>
              <span>{pt}</span>
            </li>
          ))}
        </ul>

        {/* Progress dots */}
        <div className="flex items-center justify-center gap-1.5 pt-1">
          {STEPS.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setStepIdx(i)}
              aria-label={`第 ${i + 1} 步`}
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
                <span>上一步</span>
              </button>
            )}
            {stepIdx < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(STEPS.length - 1, i + 1))}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <span>下一步</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finishAndClose}
                className="inline-flex items-center gap-1 px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <span>立即开始听书</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

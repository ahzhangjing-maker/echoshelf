import type React from 'react';
import { useMemo } from 'react';
import {
  Download,
  ExternalLink,
  Laptop,
  Package,
  Share,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';

interface InstallAppModalProps {
  open: boolean;
  onClose: () => void;
  canPromptPwa: boolean;
  onPromptPwa: () => void;
}

const RELEASES_URL = 'https://github.com/ahzhangjing-maker/echoshelf/releases/latest';

function detectPlatform(): 'ios' | 'android' | 'macos' | 'windows' | 'linux' {
  if (typeof navigator === 'undefined') return 'macos';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua) || (ua.includes('mac') && 'ontouchend' in document)) {
    return 'ios';
  }
  if (ua.includes('android')) return 'android';
  if (ua.includes('win')) return 'windows';
  if (ua.includes('mac')) return 'macos';
  return 'linux';
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  onClose,
  canPromptPwa,
  onPromptPwa,
}) => {
  const platform = useMemo(() => detectPlatform(), []);

  if (!open) return null;

  const installers = [
    {
      id: 'windows',
      name: 'Windows 桌面离线安装包',
      formats: '.exe / .msi（Tauri 原生，体积约 6MB）',
      icon: Laptop,
    },
    {
      id: 'macos',
      name: 'macOS 桌面离线安装包',
      formats: '.dmg（Apple Silicon / Intel 原生应用）',
      icon: Laptop,
    },
    {
      id: 'linux',
      name: 'Linux 桌面离线安装包',
      formats: '.AppImage / .deb',
      icon: Laptop,
    },
    {
      id: 'android',
      name: 'Android 手机离线安装包',
      formats: '.apk（可直接下载安装，免应用商店）',
      icon: Smartphone,
    },
    {
      id: 'offline-web',
      name: '通用离线网页版压缩包',
      formats: 'EchoShelf-offline-web.zip（可部署至本地/NAS）',
      icon: Package,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative overflow-hidden w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl border p-5 sm:p-6 space-y-5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1"
          style={{
            background: 'linear-gradient(90deg, var(--brand-indigo-i2, var(--accent)), var(--brand-coral, #FF622E))',
          }}
        />
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-serif-editorial font-bold text-lg">
            <Download className="w-5 h-5 text-[var(--accent)]" />
            <span>安装客户端与下载离线包</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Instant PWA Installation Section */}
        <section
          className="rounded-2xl border p-4 space-y-3"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="w-4 h-4 text-[var(--accent)]" />
            <span>方式一：浏览器秒装 PWA（推荐 · 全端 0 风险警告）</span>
          </div>

          {canPromptPwa ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                当前浏览器支持原生 PWA 一键安装，安装后即可以独立 App 窗口离线使用。
              </p>
              <button
                type="button"
                onClick={onPromptPwa}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                立即安装到本机
              </button>
            </div>
          ) : platform === 'ios' ? (
            <div className="space-y-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              <p className="font-medium" style={{ color: 'var(--text-primary)' }}>
                iPhone / iPad（Safari）3 步安装到主屏幕：
              </p>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  点击 Safari 底部工具栏的 <Share className="inline w-3.5 h-3.5 mx-0.5 text-[var(--accent)]" />「分享」按钮
                </li>
                <li>向上滑动菜单，选择「添加到主屏幕」</li>
                <li>确认图标名称为 EchoShelf，点击右上角「添加」即可像原生 App 一样打开</li>
              </ol>
            </div>
          ) : (
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              在 Chrome / Edge 地址栏右侧点击「安装 EchoShelf」图标（macOS Safari 17+ 可点击顶部菜单「文件 → 添加到程序坞」），即可直接以独立桌面 App 形态运行。
            </p>
          )}
        </section>

        {/* Native Offline Installers via GitHub Releases */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">方式二：下载各平台原生离线安装包</h3>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              GitHub Releases 官方构建
            </span>
          </div>

          <div className="space-y-2">
            {installers.map((item) => {
              const Icon = item.icon;
              const isCurrentPlatform = item.id === platform;
              return (
                <a
                  key={item.id}
                  href={RELEASES_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl border transition-colors hover:border-[var(--accent)]"
                  style={{
                    backgroundColor: isCurrentPlatform ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: isCurrentPlatform ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--accent)',
                      }}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs sm:text-sm font-semibold truncate">
                          {item.name}
                        </span>
                        {isCurrentPlatform && (
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-medium text-white shrink-0"
                            style={{ backgroundColor: 'var(--accent)' }}
                          >
                            当前系统
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {item.formats}
                      </div>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                </a>
              );
            })}
          </div>

          <div
            className="rounded-2xl border p-3.5 text-[11px] leading-relaxed space-y-1.5"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              为什么离线安装包会提示「未知开发者 / 存在风险」？
            </div>
            <p>
              本项目为 MIT 开源软件，所有安装包由 GitHub Actions 云端从公开源码直接构建，附带 <code className="font-mono">SHA256SUMS.txt</code> 校验和；因未购买商业签名证书，首次安装会触发系统默认提醒：
            </p>
            <ul className="list-disc list-inside space-y-0.5">
              <li>
                <strong>Windows</strong>：浏览器选「保留」，SmartScreen 弹窗点「更多信息 → 仍要运行」
              </li>
              <li>
                <strong>macOS</strong>：拖入应用程序后右键选「打开」，或在终端运行{' '}
                <code className="font-mono">xattr -cr /Applications/EchoShelf.app</code>
              </li>
              <li>
                <strong>Android</strong>：点击「仍然下载」并允许安装未知来源应用
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
};

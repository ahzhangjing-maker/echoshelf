import React, { useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Save, X } from 'lucide-react';
import type { Book } from '../types/book';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BookCover } from './BookCover';

interface EditBookModalProps {
  book: Book | null;
  onClose: () => void;
}

async function compressCoverToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxWidth = 360;
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 Canvas 图像处理');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.82);
}

export const EditBookModal: React.FC<EditBookModalProps> = ({ book, onClose }) => {
  const { updateBookMeta, showToast } = useEchoShelf();
  const [title, setTitle] = useState(book?.title ?? '');
  const [author, setAuthor] = useState(book?.author ?? '');
  const [narrator, setNarrator] = useState(book?.narrator ?? '');
  const [tagsText, setTagsText] = useState((book?.tags ?? []).join('，'));
  const [description, setDescription] = useState(book?.description ?? '');
  const [coverUrl, setCoverUrl] = useState(book?.coverUrl ?? '');
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  if (!book) return null;

  const handleCoverUpload = async (file: File) => {
    try {
      const dataUrl = await compressCoverToDataUrl(file);
      setCoverUrl(dataUrl);
      showToast('封面已压缩载入，点击保存即可生效');
    } catch {
      showToast('封面图片解析失败，请换一张 JPG/PNG/WebP 图片');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const tags = tagsText
      .split(/[,，、\s]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 8);

    updateBookMeta(book.id, {
      title: title.trim() || book.title,
      author: author.trim() || book.author,
      narrator: narrator.trim() || undefined,
      description: description.trim(),
      tags,
      coverUrl: coverUrl.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border p-5 sm:p-6 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-serif-editorial text-lg font-bold">编辑书籍信息与封面</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cover Preview + Upload */}
        <div className="flex flex-col sm:flex-row items-center gap-4 p-3.5 rounded-2xl" style={{ backgroundColor: 'var(--bg-app)' }}>
          <div className="w-24 shrink-0">
            <BookCover
              title={title || book.title}
              author={author || book.author}
              coverUrl={coverUrl || undefined}
              palette={book.coverPalette}
            />
          </div>
          <div className="flex-1 w-full space-y-2">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              封面图片链接或本地上传
            </label>
            <input
              type="text"
              value={coverUrl.startsWith('data:') ? '（已选择本地压缩封面图）' : coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              placeholder="https://... 留空则使用默认纸墨排版书封"
              className="w-full px-3 py-2 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleCoverUpload(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>上传本地图片</span>
              </button>
              {coverUrl && (
                <button
                  type="button"
                  onClick={() => setCoverUrl('')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>恢复排版书封</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              书名
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              作者
            </label>
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              播讲者 / 朗读方式
            </label>
            <input
              type="text"
              value={narrator}
              onChange={(e) => setNarrator(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              标签（用逗号或空格分隔）
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="经典，历史，睡前"
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            简介
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none resize-none"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
          >
            取消
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-medium text-white cursor-pointer"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Save className="w-4 h-4" />
            <span>保存修改</span>
          </button>
        </div>
      </form>
    </div>
  );
};

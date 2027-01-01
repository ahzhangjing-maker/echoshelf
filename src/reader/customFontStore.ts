import { deleteAudioBlob, getAudioBlob, saveAudioBlob } from '../storage/mediaDb';

const CUSTOM_FONTS_META_KEY = 'echoshelf_custom_fonts_v1';
const ALLOWED_FONT_EXT_RE = /\.(ttf|otf|woff2|woff)$/i;
export const MAX_CUSTOM_FONT_BYTES = 25 * 1024 * 1024; // 25 MB

export interface CustomFontMeta {
  id: string;
  name: string;
  familyName: string;
  sizeBytes: number;
  addedAt: number;
}

const loadedFontFaces = new Map<string, FontFace>();

export function customFontBlobKey(id: string): string {
  return `font:${id}`;
}

export function deriveFontDisplayName(filename: string): string {
  return (
    filename
      .replace(ALLOWED_FONT_EXT_RE, '')
      .replace(/[_-]+/g, ' ')
      .trim()
      .slice(0, 40) || 'Custom Font'
  );
}

export function validateCustomFontFile(file: { name: string; size: number }): {
  valid: boolean;
  reason?: string;
} {
  if (!ALLOWED_FONT_EXT_RE.test(file.name)) {
    return { valid: false, reason: '不支持该字体格式（仅支持 .ttf / .otf / .woff2 / .woff）' };
  }
  if (file.size <= 0 || file.size > MAX_CUSTOM_FONT_BYTES) {
    return { valid: false, reason: '字体文件大小超出限制（最大 25 MB）' };
  }
  return { valid: true };
}

export function listCustomFonts(): CustomFontMeta[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_FONTS_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomFontMeta =>
        Boolean(item) &&
        typeof (item as CustomFontMeta).id === 'string' &&
        typeof (item as CustomFontMeta).familyName === 'string'
    );
  } catch {
    return [];
  }
}

function saveCustomFontsMeta(list: CustomFontMeta[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_FONTS_META_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

export async function registerCustomFontInDocument(meta: CustomFontMeta): Promise<boolean> {
  if (loadedFontFaces.has(meta.id)) return true;
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return false;
  const blob = await getAudioBlob(customFontBlobKey(meta.id)).catch(() => null);
  if (!blob) return false;
  const buffer = await blob.arrayBuffer();
  const face = new FontFace(meta.familyName, buffer);
  await face.load();
  document.fonts.add(face);
  loadedFontFaces.set(meta.id, face);
  return true;
}

export async function importCustomFontFile(file: File): Promise<CustomFontMeta> {
  const check = validateCustomFontFile(file);
  if (!check.valid) {
    throw new Error(check.reason || '字体文件无效');
  }
  const id = `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const meta: CustomFontMeta = {
    id,
    name: deriveFontDisplayName(file.name),
    familyName: `EchoShelfCustom_${id}`,
    sizeBytes: file.size,
    addedAt: Date.now(),
  };

  await saveAudioBlob(customFontBlobKey(id), file);
  const existing = listCustomFonts();
  saveCustomFontsMeta([meta, ...existing]);
  await registerCustomFontInDocument(meta).catch(() => false);
  return meta;
}

export async function removeCustomFont(id: string): Promise<void> {
  const next = listCustomFonts().filter((f) => f.id !== id);
  saveCustomFontsMeta(next);
  const face = loadedFontFaces.get(id);
  loadedFontFaces.delete(id);
  if (face && typeof document !== 'undefined') {
    document.fonts.delete(face);
  }
  await deleteAudioBlob(customFontBlobKey(id)).catch(() => {});
}

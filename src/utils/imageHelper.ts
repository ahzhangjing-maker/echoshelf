/**
 * Compress an image Blob/File into a lightweight JPEG DataURL suitable for localStorage persistence.
 * Keeps cover thumbnails under ~25 KB so importing multiple high-res EPUBs never exceeds browser quota.
 * Only raster image MIME types are accepted (SVG/HTML/XML payloads from untrusted EPUBs are rejected).
 */

const ALLOWED_RASTER_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
]);
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;
const MAX_FALLBACK_BYTES = 120 * 1024;

function getRasterMime(blob: Blob): string | null {
  const mime = (blob.type || '').split(';')[0].trim().toLowerCase();
  return ALLOWED_RASTER_MIMES.has(mime) ? mime : null;
}

export async function compressImageBlobToDataUrl(
  blob: Blob,
  maxWidth = 360,
  quality = 0.82
): Promise<string> {
  if (!getRasterMime(blob)) {
    throw new Error('封面图片格式不受支持（仅允许 JPEG/PNG/WebP/GIF 等位图）');
  }
  if (blob.size > MAX_IMAGE_BYTES) {
    throw new Error('封面图片过大且当前环境无法压缩');
  }

  if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(blob);
      if (bitmap.width * bitmap.height > MAX_IMAGE_PIXELS) {
        throw new Error('封面图片像素超出安全上限（40MP）');
      }
      const scale = Math.min(1, maxWidth / bitmap.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        return canvas.toDataURL('image/jpeg', quality);
      }
      bitmap.close();
    } catch {
      bitmap?.close();
      // fall through to size-guarded fallback
    }
  }

  // Fallback: only inline raw raster image if reasonably small (< 120 KB)
  if (blob.size <= MAX_FALLBACK_BYTES) {
    const mime = getRasterMime(blob);
    if (!mime) throw new Error('封面图片格式不受支持（仅允许位图）');
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  throw new Error('封面图片过大且当前环境无法压缩');
}

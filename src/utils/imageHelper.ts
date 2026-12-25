/**
 * Compress an image Blob/File into a lightweight JPEG DataURL suitable for localStorage persistence.
 * Keeps cover thumbnails under ~25 KB so importing multiple high-res EPUBs never exceeds browser quota.
 */
export async function compressImageBlobToDataUrl(
  blob: Blob,
  maxWidth = 360,
  quality = 0.82
): Promise<string> {
  if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
    try {
      const bitmap = await createImageBitmap(blob);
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
      // fall through to size-guarded fallback
    }
  }

  // Fallback: only inline raw image if reasonably small (< 120 KB)
  if (blob.size <= 120 * 1024) {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  throw new Error('封面图片过大且当前环境无法压缩');
}

/** Shared helpers for photo-based document scans. */

export const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Flattens a photo into a high-contrast grey "scan" of the page. */
export const scanify = (src: string) =>
  new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(src);
        return;
      }
      ctx.drawImage(img, 0, 0);
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const px = frame.data;
      for (let i = 0; i < px.length; i += 4) {
        const luma = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        /* Stretch the mid tones to paper white and ink black. */
        const value = Math.max(0, Math.min(255, ((luma - 70) / 130) * 255));
        px[i] = value;
        px[i + 1] = value;
        px[i + 2] = value;
      }
      ctx.putImageData(frame, 0, 0);
      resolve(canvas.toDataURL('image/jpeg', 0.92));
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });

const imageSize = (src: string) =>
  new Promise<{ width: number; height: number }>((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth || 800,
        height: img.naturalHeight || 1100,
      });
    img.onerror = () => resolve({ width: 800, height: 1100 });
    img.src = src;
  });

/** Read an image file, scan it and return the scan with its pixel size. */
export async function scanFilePage(file: File) {
  const raw = await readAsDataUrl(file);
  const src = await scanify(raw);
  const size = await imageSize(src);
  return { src, ...size, name: file.name.replace(/\.[^.]+$/, '') };
}

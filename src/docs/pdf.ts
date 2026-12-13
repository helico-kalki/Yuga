export interface PdfPageImage {
  src: string;
  width: number;
  height: number;
}

/**
 * Rasterize every page of a local PDF at twice its display width so the
 * resulting image elements stay crisp when zoomed in.
 */
export async function renderPdfPages(
  file: File,
  displayWidth: number,
): Promise<PdfPageImage[]> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const width = Math.max(160, Math.min(displayWidth, 560));
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  });
  const pdf = await task.promise;
  try {
    const pages: PdfPageImage[] = [];
    for (let index = 1; index <= pdf.numPages; index += 1) {
      const page = await pdf.getPage(index);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (width * 2) / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const context = canvas.getContext('2d');
      if (!context) continue;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, viewport }).promise;
      pages.push({
        src: canvas.toDataURL('image/png'),
        width: Math.round(width),
        height: Math.round(width * (base.height / base.width)),
      });
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

import { choosePageAppearance } from './pdf-settings.mjs?v=14';

export async function compactPageWeight(canvas) {
  const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!jpeg) throw new Error('Could not analyze page complexity.');
  return Math.pow(jpeg.size, 0.75);
}

// Divide consecutive pages by encoded complexity, rather than equal page counts.
export function compactRanges(weights, count) {
  const ranges = [];
  let start = 0;
  for (let remaining = Math.min(count, weights.length); remaining > 0; remaining--) {
    const target = weights.slice(start).reduce((a, b) => a + b, 0) / remaining;
    let end = start, sum = weights[start];
    while (end + 1 <= weights.length - remaining &&
      Math.abs(sum + weights[end + 1] - target) < Math.abs(sum - target)) sum += weights[++end];
    ranges.push([start, end]);
    start = end + 1;
  }
  return ranges;
}

export async function compressCompactDeed({ analyses, settings, mode, signal, renderPage,
  buildPdf, checkResult, onProgress, record }) {
  const worker = new Worker(new URL('./jpx-worker.mjs?v=14', import.meta.url), { type: 'module' });
  const abort = () => worker.terminate();
  signal.addEventListener('abort', abort, { once: true });
  async function encode(canvas, budget, grayscale) {
    signal.throwIfAborted();
    const rgba = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('PDF page compression timed out.')), 120_000);
      const cancel = () => finish(signal.reason || new DOMException('Cancelled', 'AbortError'));
      function finish(error, result) {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        worker.onmessage = worker.onerror = null;
        if (error) reject(error); else resolve(result);
      }
      worker.onmessage = ({ data }) => finish(data.error ? new Error(data.error) : null, data);
      worker.onerror = event => { event.preventDefault(); finish(new Error(event.message || 'PDF encoder unavailable.')); };
      signal.addEventListener('abort', cancel, { once: true });
      worker.postMessage({ width: canvas.width, height: canvas.height, rgba, grayscale, budget }, [rgba.buffer]);
    });
  }
  try {
    const weights = analyses.map(analysis => analysis.compactWeight || 1);
    for (let count = 1; count <= Math.min(2, analyses.length); count++) {
      const ranges = compactRanges(weights, count);
      const parts = [];
      record('compact_attempt', { codec: 'JPEG2000', targetParts: count, dpi: 200, ranges });
      for (const [start, end] of ranges) {
        const placeholders = Array.from({ length: end - start + 1 }, () => ({
          width: 1000, height: 1000, imageWidth: 1000, imageHeight: 1000,
          bytes: new Uint8Array(), jpx: true, grayscale: true,
        }));
        // Reserve extra bytes for real fractional page dimensions and encoder variance.
        const available = settings.byteLimit - buildPdf(placeholders).size - 1500;
        const totalWeight = weights.slice(start, end + 1).reduce((a, b) => a + b, 0);
        const pages = [];
        for (let index = start; index <= end; index++) {
          onProgress('Compressing into ' + count + ' PDF' + (count > 1 ? 's' : '') + ': page ' + (index + 1) + '…');
          const appearance = choosePageAppearance(analyses[index], settings, mode);
          const budget = Math.max(512, available * weights[index] / totalWeight);
          const page = await renderPage(index + 1, async (canvas, dimensions) => {
            const encoded = await encode(canvas, budget, appearance !== 'color');
            record('compact_page_encoded', { page: index + 1, dpi: 200, appearance,
              targetBytes: Math.round(budget), encodedBytes: encoded.bytes.length,
              compressionRatio: Number(encoded.ratio.toFixed(3)) });
            return { ...dimensions, bytes: encoded.bytes, imageWidth: canvas.width,
              imageHeight: canvas.height, jpx: true, grayscale: appearance !== 'color' };
          });
          pages.push(page);
        }
        const blob = buildPdf(pages);
        if (blob.size >= settings.byteLimit) {
          record('compact_rejected', { reason: 'byte_budget', bytes: blob.size, targetParts: count });
          break;
        }
        parts.push({ blob, pageStart: start + 1, pageEnd: end + 1,
          detail: '200 dpi · Compact ' + (pages.every(page => page.grayscale) ? 'grayscale' : 'color') + ' · Preview fine handwriting' });
      }
      if (parts.length !== count) continue;
      try {
        const result = await checkResult(parts);
        record('compact_selected', { partCount: parts.length, sizes: parts.map(part => part.blob.size) });
        return result;
      } catch (error) {
        signal.throwIfAborted();
        if (error.code !== 'PDF_DETAIL_LOSS') throw error;
        record('compact_rejected', { reason: error.message, targetParts: count, page: error.pageNumber });
      }
    }
    return null;
  } finally {
    signal.removeEventListener('abort', abort);
    worker.terminate();
  }
}

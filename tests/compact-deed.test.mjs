import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactRanges, compressCompactDeed } from '../compact-deed.mjs';
import { buildPdf } from '../pdf-output.mjs';

test('compact ranges preserve all pages once in source order', () => {
  for (const weights of [[9], [9, 1], [1, 1, 20, 1, 1], Array(25).fill(1)]) {
    for (const count of [1, 2]) {
      const ranges = compactRanges(weights, count);
      assert.equal(ranges.length, Math.min(count, weights.length));
      assert.deepEqual(ranges.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)),
        weights.map((_, i) => i));
    }
  }
});

test('compact split budgets balance page complexity rather than page count', () => {
  assert.deepEqual(compactRanges([80, 5, 5, 5, 5], 2), [[0, 0], [1, 4]]);
});

test('JPEG 2000 PDFs declare version and image color space correctly', async () => {
  for (const grayscale of [true, false]) {
    const blob = buildPdf([{ width: 595.276, height: 841.89001, imageWidth: 1654, imageHeight: 2339,
      jpx: true, grayscale, bytes: new Uint8Array([255, 79, 255, 81]) }]);
    const text = await blob.text();
    assert.ok(text.startsWith('%PDF-1.5'));
    assert.ok(text.includes('/Filter /JPXDecode'));
    assert.ok(text.includes('/ColorSpace ' + (grayscale ? '/DeviceGray' : '/DeviceRGB')));
    assert.ok(text.includes('/MediaBox [0 0 595.276 841.89001]'));
  }
});

test('a failed one-file detail check tries two checked consecutive parts', async () => {
  const previous = globalThis.Worker;
  let terminated = false, checks = 0;
  globalThis.Worker = class {
    postMessage() { queueMicrotask(() => this.onmessage({ data: { bytes: new Uint8Array([1]), ratio: 5 } })); }
    terminate() { terminated = true; }
  };
  try {
    const result = await compressCompactDeed({
      analyses: Array.from({ length: 5 }, () => ({ compactWeight: 1 })),
      settings: { id: 'deed', byteLimit: 498000 }, mode: 'grayscale',
      signal: new AbortController().signal, onProgress() {}, record() {}, buildPdf,
      renderPage: async (number, consume) => consume({ width: 1, height: 1,
        getContext: () => ({ getImageData: () => ({ data: new Uint8ClampedArray(4) }) }) }, { width: 10, height: 10 }),
      checkResult: async parts => {
        if (++checks === 1) throw Object.assign(new Error('Missing fine detail'), { code: 'PDF_DETAIL_LOSS', pageNumber: 1 });
        assert.deepEqual(parts.map(part => [part.pageStart, part.pageEnd]), [[1, 2], [3, 5]]);
        return { parts };
      },
    });
    assert.equal(result.parts.length, 2);
    assert.equal(checks, 2);
    assert.ok(terminated);
  } finally { globalThis.Worker = previous; }
});

test('cancel during page encoding rejects and terminates the worker', async () => {
  const previous = globalThis.Worker, controller = new AbortController();
  let terminated = false;
  globalThis.Worker = class {
    postMessage() { queueMicrotask(() => controller.abort()); }
    terminate() { terminated = true; }
  };
  try {
    await assert.rejects(compressCompactDeed({ analyses: [{ compactWeight: 1 }],
      settings: { id: 'deed', byteLimit: 498000 }, mode: 'grayscale', signal: controller.signal,
      onProgress() {}, record() {}, buildPdf, checkResult() { assert.fail('Cancelled output must not be checked or published'); },
      renderPage: async (number, consume) => consume({ width: 1, height: 1,
        getContext: () => ({ getImageData: () => ({ data: new Uint8ClampedArray(4) }) }) }, { width: 10, height: 10 }),
    }), { name: 'AbortError' });
    assert.ok(terminated);
  } finally { globalThis.Worker = previous; }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retainedDetail } from '../pdf-check.mjs';
import { buildPdf } from '../pdf-output.mjs';
import { PDFDocument } from '../vendor/pdf-lib-1.17.1/pdf-lib.min.mjs';

function scan(width, height, blank = false) {
  const gray = new Uint8Array(width * height).fill(255);
  if (!blank) for (let y = 4; y < 17; y++) for (const x of [5, 10, 15]) gray[y * width + x] = 0;
  return { width, height, gray };
}

test('detail check tolerates a one-pixel rendered page boundary', () => {
  const source = scan(20, 20);
  assert.equal(retainedDetail(source, scan(20, 20)), 1);
  assert.equal(retainedDetail(source, scan(20, 19)), 1);
  assert.equal(retainedDetail(source, scan(21, 21)), 1);
});

test('one-pixel normalization does not approve missing text or larger geometry changes', () => {
  const source = scan(20, 20);
  assert.equal(retainedDetail(source, scan(20, 19, true)), 0);
  assert.equal(retainedDetail(source, scan(21, 21, true)), 0);
  assert.equal(retainedDetail(source, scan(22, 20)), 0);
});

test('PDF writer preserves original fractional page dimensions', async () => {
  const blob = buildPdf([{ width: 595.276, height: 841.89001,
    imageWidth: 1, imageHeight: 1, bytes: new Uint8Array([0]) }]);
  const pdf = await PDFDocument.load(await blob.arrayBuffer());
  assert.equal(pdf.getPage(0).getWidth(), 595.276);
  assert.equal(pdf.getPage(0).getHeight(), 841.89001);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grayscalePixels } from '../grayscale.mjs';
import { analyzeCanvas } from '../page-analysis.mjs';
import { choosePageAppearance, pageJpegQuality, getPdfSettings } from '../pdf-settings.mjs';

const handwritten = { pageType: 'mixed-or-handwritten', recommendedMode: 'monochrome' };
const deed = getPdfSettings('deed');

test('grayscale preserves every existing gray tone and alpha without thresholding', () => {
  const data = new Uint8ClampedArray(256 * 4);
  for (let gray = 0; gray < 256; gray++) data.set([gray, gray, gray, gray], gray * 4);
  const original = data.slice();
  grayscalePixels(data);
  assert.deepEqual(data, original);
});

test('grayscale keeps faint stroke transitions instead of turning them into black and white', () => {
  const shades = [255, 240, 200, 120, 200, 240, 255];
  const data = new Uint8ClampedArray(shades.flatMap(gray => [gray, gray, gray, 255]));
  grayscalePixels(data);
  assert.deepEqual(Array.from(data).filter((_, i) => i % 4 === 0), shades);
});

test('Automatic deed mode protects unclassified handwriting while preserving explicit appearance choices', () => {
  assert.equal(choosePageAppearance(handwritten, deed), 'grayscale');
  assert.equal(choosePageAppearance({ ...handwritten, recommendedMode: 'color' }, deed), 'color');
  assert.equal(choosePageAppearance({ pageType: 'printed-text', recommendedMode: 'monochrome' }, deed), 'grayscale');
  assert.equal(choosePageAppearance(handwritten, deed, 'monochrome'), 'monochrome');
  assert.equal(choosePageAppearance(handwritten, deed, 'color'), 'color');
  assert.equal(choosePageAppearance(handwritten, getPdfSettings()), 'monochrome');
});

test('deed JPEG encoding starts with high quality instead of a low global profile', () => {
  assert.equal(pageJpegQuality(handwritten, deed, 'grayscale', 0.3), 0.9);
  assert.equal(pageJpegQuality(handwritten, deed, 'grayscale', 0.9), 0.9);
  assert.equal(pageJpegQuality(handwritten, getPdfSettings(), 'color', 0.6), 0.6);
});


test('tiny repeated scan marks are not treated as reliable printed text', () => {
  const width = 1000, height = 300;
  function canvas(lineHeight) {
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let line = 0; line < 10; line++) for (let y = 10 + line * 25; y < 10 + line * 25 + lineHeight; y++) {
      for (let x = 100; x < 300; x++) { const i = (y * width + x) * 4; data[i] = data[i+1] = data[i+2] = 0; }
    }
    return { width, height, getContext: () => ({ getImageData: () => ({ data }) }) };
  }
  assert.equal(analyzeCanvas(canvas(5), 200).pageType, 'mixed-or-handwritten');
  assert.equal(analyzeCanvas(canvas(18), 200).pageType, 'printed-text');
});

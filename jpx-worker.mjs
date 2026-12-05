import createOpenJPEG from './vendor/openjpeg-1.3.6/openjpeg.mjs';

// The encoder runs off the UI thread. No page data leaves the browser.
const codec = fetch(new URL('./vendor/openjpeg-1.3.6/openjpegwasm.wasm', import.meta.url))
  .then(response => {
    if (!response.ok) throw new Error('Could not load the PDF compression library.');
    return response.arrayBuffer();
  }).then(wasmBinary => createOpenJPEG({ wasmBinary }));
// Keep initialization failures attached to a handler until the first request.
codec.catch(() => {});

self.onmessage = async ({ data }) => {
  let encoder;
  try {
    const library = await codec;
    const { width, height, rgba, grayscale, budget } = data;
    const components = grayscale ? 1 : 3;
    const pixels = new Uint8Array(width * height * components);
    for (let i = 0, j = 0; i < rgba.length; i += 4) {
      if (grayscale) pixels[j++] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
      else { pixels[j++] = rgba[i]; pixels[j++] = rgba[i + 1]; pixels[j++] = rgba[i + 2]; }
    }
    encoder = new library.J2KEncoder();
    encoder.getDecodedBuffer({ width, height, bitsPerSample: 8, componentCount: components, isSigned: false }).set(pixels);
    encoder.setDecompositions(Math.min(5, Math.floor(Math.log2(Math.min(width, height)))));
    encoder.setProgressionOrder(0);
    encoder.setQuality(false, 1);
    const ratio = Math.max(1, pixels.length / budget);
    encoder.setCompressionRatio(0, ratio);
    encoder.encode();
    const bytes = encoder.getEncodedBuffer().slice();
    if (!bytes.length) throw new Error('PDF page compression returned no data.');
    self.postMessage({ bytes, ratio }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  } finally {
    encoder?.delete();
  }
};

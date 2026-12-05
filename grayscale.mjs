// Preserve continuous gray tones. No threshold, contrast boost or sharpening.
export function grayscalePixels(rgba) {
  for (let i = 0; i < rgba.length; i += 4) {
    const gray = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    rgba[i] = rgba[i + 1] = rgba[i + 2] = gray;
  }
  return rgba;
}

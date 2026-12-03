export const canvasVideoColorSpace = {
  primaries: "bt709",
  transfer: "iec61966-2-1",
  matrix: "bt709",
  fullRange: false,
} as const;

/** Convert opaque sRGB canvas pixels to video-range BT.709 I420. */
export function writeVideoRangeI420(rgba: Uint8ClampedArray, width: number, height: number, planes: Uint8Array) {
  const redWeight = .2126, greenWeight = .7152, blueWeight = .0722;
  const lumaScale = 219 / 255;
  const blueScale = 224 / (255 * 8 * (1 - blueWeight));
  const redScale = 224 / (255 * 8 * (1 - redWeight));
  let cb = width * height;
  let cr = cb + cb / 4;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const corner = y * width + x;
      let blueDifference = 0, redDifference = 0;
      for (let offset = 0; offset < 4; offset++) {
        const pixel = corner + (offset % 2) + (offset >= 2 ? width : 0);
        const red = rgba[pixel * 4], green = rgba[pixel * 4 + 1], blue = rgba[pixel * 4 + 2];
        const luma = red * redWeight + green * greenWeight + blue * blueWeight;
        planes[pixel] = Math.round(16 + luma * lumaScale);
        blueDifference += blue - luma;
        redDifference += red - luma;
      }
      planes[cb++] = Math.round(128 + blueDifference * blueScale);
      planes[cr++] = Math.round(128 + redDifference * redScale);
    }
  }
}

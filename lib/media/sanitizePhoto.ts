// Re-encodes a photo through a canvas so no EXIF (including GPS) survives, and caps its size.
// Browser only. The tag stores its own point; the photo never carries one.
export async function sanitizePhoto(blob: Blob, maxSide = 1600): Promise<Blob> {
  if (typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    throw new Error('sanitizePhoto needs a browser with createImageBitmap and OffscreenCanvas');
  }
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
}

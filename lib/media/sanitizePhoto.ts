import { DataError } from '@/lib/data/errors';
// Re-encodes a photo through a canvas so no EXIF (including GPS) survives, and caps its size.
// Browser only. The tag stores its own point; the photo never carries one.
export async function sanitizePhoto(blob: Blob, maxSide = 1600): Promise<Blob> {
  if (typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    throw new Error('sanitizePhoto needs a browser with createImageBitmap and OffscreenCanvas');
  }
  // A file that is damaged, or a kind this browser can't read, will fail every time: say so, instead of "try again".
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(() => { throw new DataError('bad_photo', 'This browser could not open the photo'); });
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
  if (await isJpeg(out)) return out;
  // Some browsers ignore the type on an offscreen canvas; a page canvas always honours it.
  const page = document.createElement('canvas');
  page.width = canvas.width; page.height = canvas.height;
  page.getContext('2d')!.drawImage(canvas.transferToImageBitmap(), 0, 0);
  const viaPage = await new Promise<Blob | null>((r) => page.toBlob(r, 'image/jpeg', 0.82));
  if (viaPage && await isJpeg(viaPage)) return viaPage;
  throw new DataError('bad_photo', 'This browser could not prepare the photo');
}

async function isJpeg(b: Blob): Promise<boolean> {
  const head = new Uint8Array(await b.slice(0, 2).arrayBuffer());
  return head[0] === 0xff && head[1] === 0xd8;
}

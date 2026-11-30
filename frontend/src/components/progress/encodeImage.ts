/** Longest side of a stored progress photo; the server re-encodes and strips metadata anyway. */
const MAX_SIDE = 1920;

/** Canvas → file: WebP where the browser can encode it (not Safari), otherwise JPEG. */
async function encode(canvas: HTMLCanvasElement): Promise<File> {
  const toBlob = (type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  const webp = await toBlob('image/webp', 0.84);
  if (webp && webp.type === 'image/webp') return new File([webp], 'forge-progress.webp', { type: 'image/webp' });
  const jpeg = await toBlob('image/jpeg', 0.88);
  if (!jpeg) throw new Error('Das Bild konnte nicht gespeichert werden.');
  return new File([jpeg], 'forge-progress.jpg', { type: 'image/jpeg' });
}

/** Draws a source (camera frame or decoded image) at most MAX_SIDE wide or high, keeping its proportions. */
function drawScaled(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Das Bild konnte nicht vorbereitet werden.');
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The current frame of a playing camera video. */
export function captureFrame(video: HTMLVideoElement): Promise<File> {
  return encode(drawScaled(video, video.videoWidth, video.videoHeight));
}

/** A chosen or natively captured file, scaled down before upload. */
export async function prepareFile(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error('Bitte wähle ein Bild.');
  if (file.size > 25 * 1024 * 1024) throw new Error('Das Bild ist zu groß.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return await encode(drawScaled(image, image.naturalWidth, image.naturalHeight));
  } catch (caught: unknown) {
    throw caught instanceof Error && caught.message.startsWith('Das Bild') ? caught : new Error('Dieses Bildformat kann der Browser nicht öffnen. Bitte wähle ein JPEG, PNG oder WebP.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

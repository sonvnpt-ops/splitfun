const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_DIMENSION = 4096;

export interface ProcessedImage {
  dataUrl: string;
  thumbUrl: string;
  sizeBytes: number;
  mime: string;
  name: string;
}

/**
 * Redraws the image onto an HTML5 canvas to strip EXIF/GPS metadata (R-3.2),
 * preserves orientation via createImageBitmap when supported, caps longest edge at 4096px,
 * and outputs clean JPEG (0.92) for receipts or PNG for QR codes.
 */
export async function processImageFile(
  file: File,
  mode: 'receipt' | 'qr'
): Promise<ProcessedImage> {
  const lowerName = file.name.toLowerCase();
  const isHeic =
    file.type === 'image/heic' ||
    file.type === 'image/heif' ||
    lowerName.endsWith('.heic') ||
    lowerName.endsWith('.heif');

  if (!ALLOWED_TYPES.includes(file.type) && !isHeic) {
    throw new Error('Định dạng ảnh không hợp lệ (chỉ hỗ trợ JPG, PNG, WEBP, HEIC)');
  }
  if (file.size > MAX_BYTES) {
    throw new Error(`${file.name} vượt quá 5 MB`);
  }

  // Load image into bitmap or Image element
  let width = 0;
  let height = 0;
  let drawable: CanvasImageSource;

  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    width = bitmap.width;
    height = bitmap.height;
    drawable = bitmap;
  } catch {
    const dataUri = await readFileAsDataUrl(file);
    const img = await loadImage(dataUri);
    width = img.naturalWidth || img.width;
    height = img.naturalHeight || img.height;
    drawable = img;
  }

  // Scale down only if exceeding 4096px (R-3.2)
  let targetW = width;
  let targetH = height;
  if (Math.max(width, height) > MAX_DIMENSION) {
    const scale = MAX_DIMENSION / Math.max(width, height);
    targetW = Math.round(width * scale);
    targetH = Math.round(height * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể xử lý ảnh trên trình duyệt');
  if (mode === 'receipt') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
  }
  ctx.drawImage(drawable, 0, 0, targetW, targetH);

  const outMime = mode === 'qr' ? 'image/png' : 'image/jpeg';
  const dataUrl =
    mode === 'qr' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.92);

  // Create thumbnail (max 240px)
  const thumbScale = Math.min(1, 240 / Math.max(targetW, targetH));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.max(1, Math.round(targetW * thumbScale));
  thumbCanvas.height = Math.max(1, Math.round(targetH * thumbScale));
  const tctx = thumbCanvas.getContext('2d');
  if (tctx) {
    tctx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
  }
  const thumbUrl = thumbCanvas.toDataURL('image/jpeg', 0.75);

  return {
    dataUrl,
    thumbUrl,
    sizeBytes: Math.round((dataUrl.length * 3) / 4),
    mime: outMime,
    name: file.name,
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(
        new Error('Trình duyệt không giải mã được tệp ảnh này (HEIC cần thiết bị hỗ trợ giải mã)')
      );
    img.src = src;
  });
}

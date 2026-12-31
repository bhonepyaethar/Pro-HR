import { MAX_AVATAR_DATA_URL_LENGTH } from '../shared/rules.ts';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_FILE_BYTES = 5 * 1024 * 1024; // 5 MB raw upload limit
const TARGET_SIZE_PX = 256;

/**
 * Validates, center-crops to a square, and compresses an uploaded image file
 * into a compact JPEG data URL safe for storing as an employee profile photo.
 */
export async function processAvatarFile(file: File): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Please select a JPG, PNG, or WebP image.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Image must be 5 MB or smaller.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const canvas = document.createElement('canvas');
    canvas.width = TARGET_SIZE_PX;
    canvas.height = TARGET_SIZE_PX;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to process image in this browser.');
    }

    // Center-crop to square
    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    if (side <= 0) {
      throw new Error('Selected file could not be read as an image.');
    }
    const sx = ((img.naturalWidth || img.width) - side) / 2;
    const sy = ((img.naturalHeight || img.height) - side) / 2;

    // White fill prevents transparent PNG edges turning black when encoded as JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, TARGET_SIZE_PX, TARGET_SIZE_PX);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, TARGET_SIZE_PX, TARGET_SIZE_PX);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    if (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
      throw new Error('Image is still too large after compression. Choose a smaller photo.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Selected file could not be loaded as an image.'));
    img.src = src;
  });
}

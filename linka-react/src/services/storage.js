import { supabase } from '../lib/supabase';

const MAX_IMAGE_MB = 10;

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

function ext(file) {
  const fromType = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
  return fromType[file.type] || 'bin';
}

/** Down-scale big photos in the browser before uploading (keeps GIFs untouched). */
export async function resizeImage(file, maxSide = 1600, quality = 0.85) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('That file could not be read as an image.'));
      i.src = url;
    });
    const k = Math.min(1, maxSide / Math.max(img.width, img.height));
    if (k === 1 && file.size < 1.5 * 1024 * 1024) return file;
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
    return blob ? new File([blob], 'image.jpg', { type: 'image/jpeg' }) : file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function validateImage(file) {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('Please choose a JPG, PNG, WebP or GIF image.');
  if (file.size > 40 * 1024 * 1024) throw new Error('That image is too large.');
}

/** Upload into <bucket>/<userId>/<uuid>.<ext> and return the public URL. */
export async function uploadFile(bucket, userId, file) {
  const path = `${userId}/${crypto.randomUUID()}.${ext(file)}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

export async function uploadImage(bucket, userId, file, maxSide = 1600) {
  validateImage(file);
  const small = await resizeImage(file, maxSide);
  if (small.size > MAX_IMAGE_MB * 1024 * 1024) throw new Error(`Images must be under ${MAX_IMAGE_MB} MB.`);
  return uploadFile(bucket, userId, small);
}

/** Best-effort delete of files that belong to the signed-in user, given their public URLs. */
export async function removeByUrls(urls = []) {
  const byBucket = {};
  for (const u of urls) {
    const m = /\/storage\/v1\/object\/public\/([^/]+)\/([^#?]+)/.exec(u || '');
    if (m) (byBucket[m[1]] ||= []).push(decodeURIComponent(m[2]));
  }
  await Promise.all(Object.entries(byBucket).map(([b, paths]) => supabase.storage.from(b).remove(paths).catch(() => {})));
}

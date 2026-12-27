import { supabase } from '../lib/supabase';

const MAX_IMAGE_MB = 10;

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

function ext(file) {
  const fromType = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
  return fromType[file.type] || 'bin';
}

/** The first bytes of a file say what it really is (JPEG, PNG, WebP or GIF), whatever its name or type claims. */
async function looksLikeImage(file) {
  try {
    const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const at = (i, ...v) => v.every((x, j) => b[i + j] === x);
    return at(0, 0xff, 0xd8, 0xff) || at(0, 0x89, 0x50, 0x4e, 0x47) || at(0, 0x47, 0x49, 0x46, 0x38) || (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50));
  } catch { return false; }
}

async function shrink(file, maxSide, quality) {
  const url = URL.createObjectURL(file);
  let img = null;
  let c = null;
  try {
    img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('That file could not be read as an image.'));
      i.src = url;
    });
    const k = Math.min(1, maxSide / Math.max(img.width, img.height));
    if (k === 1 && file.size < 1.5 * 1024 * 1024) return file;
    c = document.createElement('canvas');
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
    return blob ? new File([blob], 'image.jpg', { type: 'image/jpeg' }) : file;
  } finally {
    // give the memory back at once: a phone has room for only a few big pictures at a time
    if (c) { c.width = 0; c.height = 0; }
    if (img) img.src = '';
    URL.revokeObjectURL(url);
  }
}

/**
 * Down-scale big photos in the browser before uploading (keeps GIFs untouched).
 * If the browser cannot shrink a photo it can still show (a phone running out of memory on a big picture),
 * a real image that is small enough is sent as it is instead of failing the whole upload.
 */
export async function resizeImage(file, maxSide = 1600, quality = 0.85) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    return await shrink(file, maxSide, quality);
  } catch (e) {
    if (file.size <= MAX_IMAGE_MB * 1024 * 1024 && (await looksLikeImage(file))) return file;
    throw e;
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

/** Check a picture and shrink it, ready to upload. Do several pictures one after the other, not all at once. */
export async function prepareImage(file, maxSide = 1600) {
  validateImage(file);
  const small = await resizeImage(file, maxSide);
  if (small.size > MAX_IMAGE_MB * 1024 * 1024) throw new Error(`Images must be under ${MAX_IMAGE_MB} MB.`);
  return small;
}

export async function uploadImage(bucket, userId, file, maxSide = 1600) {
  return uploadFile(bucket, userId, await prepareImage(file, maxSide));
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

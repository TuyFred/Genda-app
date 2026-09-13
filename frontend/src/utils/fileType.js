export function fileNameFromUri(uri = '') {
  const clean = String(uri).split('?')[0];
  return clean.split('/').pop() || '';
}

export function fileExt(uri = '') {
  const name = fileNameFromUri(uri).toLowerCase();
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1) : '';
}

export function isImageUri(uri, mimeType) {
  if (mimeType && /^image\//i.test(mimeType)) return true;
  return /^(jpe?g|png|webp|gif|heic|heif|bmp)$/i.test(fileExt(uri));
}

export function isPdfUri(uri, mimeType) {
  if (mimeType && mimeType.toLowerCase() === 'application/pdf') return true;
  return fileExt(uri) === 'pdf';
}

export function formatLabel(uri, mimeType) {
  const ext = fileExt(uri).toUpperCase();
  if (isPdfUri(uri, mimeType)) return 'PDF';
  if (isImageUri(uri, mimeType)) return ext || 'IMAGE';
  return ext || 'FILE';
}

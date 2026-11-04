const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;
const MAX_VIDEO_SIZE_BYTES = 15 * 1024 * 1024;

// Fotos do iPhone podem vir em HEIC/HEIF; o upload comprime e converte antes de enviar.
const ALLOWED_IMAGE_UPLOAD_TYPES = [...ALLOWED_IMAGE_TYPES, 'image/heic', 'image/heif'];

/** Só o formato, antes de comprimir (o tamanho é checado depois, no arquivo já comprimido). */
export function validateImageType(file: File): string | null {
  if (!ALLOWED_IMAGE_UPLOAD_TYPES.includes(file.type.toLowerCase())) {
    return 'Formato inválido. Use JPEG, PNG, WebP ou GIF.';
  }
  return null;
}

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return 'Formato inválido. Use JPEG, PNG, WebP ou GIF.';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'Imagem muito grande. Máximo 2MB.';
  }
  return null;
}

export function validateMediaFile(file: File): string | null {
  if (file.type.startsWith('image/')) return validateImageFile(file);
  if (ALLOWED_VIDEO_TYPES.includes(file.type)) {
    if (file.size > MAX_VIDEO_SIZE_BYTES) {
      return 'Vídeo muito grande. Máximo 15MB.';
    }
    return null;
  }
  return 'Formato não suportado. Use foto (JPEG, PNG) ou vídeo curto (MP4, WebM).';
}

/**
 * Como validateMediaFile, mas foto só tem o formato checado (aceita HEIC do iPhone): o tamanho
 * vale depois de comprimir. Antes, foto de celular acima de 2 MB era recusada antes de reduzir.
 */
export function validateMediaUpload(file: File): string | null {
  if (file.type.startsWith('image/')) return validateImageType(file);
  return validateMediaFile(file);
}

export function isVideoMediaUrl(url: string) {
  return /\.(mp4|webm|mov)(\?|$)/i.test(url);
}

export function sanitizePostgrestSearch(term: string): string {
  return term.trim().replace(/[%_,().\\]/g, '');
}

export const MAX_RECORDACAO_MENSAGEM = 2000;
export const MAX_RECORDACAO_NOME = 100;

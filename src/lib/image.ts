export interface PreparedImage {
  base64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic' | 'image/heif';
  previewUrl: string;
}

const MAX_DIMENSION = 1800;
const JPEG_QUALITY = 0.86;

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Falha ao ler o arquivo de imagem.'));
      }
    };
    reader.onerror = () => reject(new Error('Não foi possível abrir o arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Formato não decodificado pelo navegador.'));
    img.src = src;
  });
}

function normalizeMime(mime: string): PreparedImage['mimeType'] | null {
  const lower = mime.toLowerCase();
  if (lower === 'image/jpeg' || lower === 'image/jpg') return 'image/jpeg';
  if (lower === 'image/png') return 'image/png';
  if (lower === 'image/webp') return 'image/webp';
  if (lower === 'image/heic') return 'image/heic';
  if (lower === 'image/heif') return 'image/heif';
  return null;
}

export async function prepareReceiptImage(file: File): Promise<PreparedImage> {
  const detectedMime = normalizeMime(file.type);
  if (!detectedMime) {
    throw new Error('Selecione uma imagem válida (JPG, PNG, WebP ou HEIC).');
  }

  const originalDataUrl = await fileToDataUrl(file);

  // Attempt client-side resize/compression for faster, cleaner OCR uploads
  if (detectedMime !== 'image/heic' && detectedMime !== 'image/heif') {
    try {
      const img = await loadHtmlImage(originalDataUrl);
      const { naturalWidth: w, naturalHeight: h } = img;
      if (w > 0 && h > 0) {
        const scale = Math.min(1, MAX_DIMENSION / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const compressedUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
          const base64 = compressedUrl.split(',')[1] ?? '';
          if (base64) {
            return {
              base64,
              mimeType: 'image/jpeg',
              previewUrl: compressedUrl,
            };
          }
        }
      }
    } catch {
      // Fall back to original file bytes if canvas compression fails
    }
  }

  const rawBase64 = originalDataUrl.split(',')[1] ?? '';
  if (!rawBase64) {
    throw new Error('Não foi possível preparar a imagem enviada.');
  }

  return {
    base64: rawBase64,
    mimeType: detectedMime,
    previewUrl: originalDataUrl,
  };
}

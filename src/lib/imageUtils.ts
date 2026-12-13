export async function compressImageToDataUrl(
  file: File,
  maxDimension = 480,
  quality = 0.72
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable.'));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      let compressed = canvas.toDataURL('image/jpeg', quality);
      if (compressed.length > 55000) {
        compressed = canvas.toDataURL('image/jpeg', 0.52);
      }
      if (compressed.length > 62000) {
        compressed = canvas.toDataURL('image/jpeg', 0.36);
      }
      if (compressed.length > 62000) {
        const shrinkW = Math.max(1, Math.round(targetW * 0.65));
        const shrinkH = Math.max(1, Math.round(targetH * 0.65));
        const smallCanvas = document.createElement('canvas');
        smallCanvas.width = shrinkW;
        smallCanvas.height = shrinkH;
        const smallCtx = smallCanvas.getContext('2d');
        if (smallCtx) {
          smallCtx.drawImage(img, 0, 0, shrinkW, shrinkH);
          compressed = smallCanvas.toDataURL('image/jpeg', 0.48);
          if (compressed.length > 62000) {
            compressed = smallCanvas.toDataURL('image/jpeg', 0.32);
          }
        }
      }
      resolve(compressed);
    };
    img.onerror = () => reject(new Error('Invalid image format.'));
    img.src = dataUrl;
  });
}

export async function safeParseJson<T = Record<string, unknown>>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return {} as T;
  }
}

export function playNotificationChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.08, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration);
    };

    playNote(659.25, 0, 0.16);
    playNote(880.0, 0.09, 0.22);
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Audio playback blocked before user gesture
  }
}

export function isSafeHttpUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

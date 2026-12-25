export interface StoredShareFile {
  name: string;
  type: string;
  size: number;
  lastModified: number;
  blob: Blob;
}

export interface StoredShareBatch {
  id: string;
  title: string;
  text: string;
  url: string;
  files: StoredShareFile[];
  receivedAt: string;
}

const SHARE_DB_NAME = 'tlc-share-intake-db';
const SHARE_DB_VERSION = 1;
const SHARE_STORE_NAME = 'batches';

function openShareDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable.'));
      return;
    }
    const req = indexedDB.open(SHARE_DB_NAME, SHARE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHARE_STORE_NAME)) {
        db.createObjectStore(SHARE_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open share intake DB.'));
  });
}

export async function readLatestShareBatch(): Promise<StoredShareBatch | null> {
  try {
    const db = await openShareDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(SHARE_STORE_NAME, 'readonly');
        const req = tx.objectStore(SHARE_STORE_NAME).get('latest');
        req.onsuccess = () => resolve((req.result as StoredShareBatch | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function clearLatestShareBatch(): Promise<void> {
  try {
    const db = await openShareDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(SHARE_STORE_NAME, 'readwrite');
        tx.objectStore(SHARE_STORE_NAME).delete('latest');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // Non-fatal
  }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const commaIdx = raw.indexOf(',');
      resolve(commaIdx >= 0 ? raw.slice(commaIdx + 1) : raw);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file.'));
    reader.readAsDataURL(blob);
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file.'));
    reader.readAsDataURL(blob);
  });
}

export async function compressImageForUpload(
  file: Blob,
  opts: { maxWidth?: number; quality?: number } = {}
): Promise<{ dataUrl: string; base64: string; mimeType: string; byteSize: number }> {
  const maxWidth = opts.maxWidth ?? 1600;
  const quality = opts.quality ?? 0.8;

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    const dataUrl = await blobToDataUrl(file);
    const commaIdx = dataUrl.indexOf(',');
    return {
      dataUrl,
      base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
      mimeType: file.type || 'image/jpeg',
      byteSize: file.size,
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image file.'));
      el.src = objectUrl;
    });

    const scale = img.width > maxWidth ? maxWidth / img.width : 1;
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const dataUrl = await blobToDataUrl(file);
      const commaIdx = dataUrl.indexOf(',');
      return {
        dataUrl,
        base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
        mimeType: file.type || 'image/jpeg',
        byteSize: file.size,
      };
    }
    ctx.drawImage(img, 0, 0, width, height);

    let mimeType = 'image/webp';
    let dataUrl = canvas.toDataURL(mimeType, quality);
    if (!dataUrl.startsWith('data:image/webp')) {
      mimeType = 'image/jpeg';
      dataUrl = canvas.toDataURL(mimeType, quality);
    }
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    const approxBytes = Math.round((base64.length * 3) / 4);
    return { dataUrl, base64, mimeType, byteSize: approxBytes };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

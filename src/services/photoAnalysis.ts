import exifr from 'exifr';
import { unzip } from 'fflate';
import {
  MONTH_NAMES,
  MONTH_SHORT,
  type RecapHighlight,
  type RecapPhoto,
  type RecapStats,
} from '../types';
import { fetchPickedImageBlobUrl, type PickedMediaItem } from './photosPicker';

function formatCameraName(make?: string, model?: string): string {
  const cleanMake = (make || '').trim();
  const cleanModel = (model || '').trim();
  if (!cleanMake && !cleanModel) return 'Unknown Camera';
  if (!cleanMake) return cleanModel;
  if (!cleanModel) return cleanMake;
  if (cleanModel.toLowerCase().startsWith(cleanMake.toLowerCase())) return cleanModel;
  return `${cleanMake} ${cleanModel}`;
}

function getImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth || 1200, height: img.naturalHeight || 900 });
    img.onerror = () => resolve({ width: 1200, height: 900 });
    img.src = url;
  });
}

const IMAGE_EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
};

const VIDEO_EXT_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  m4v: 'video/mp4',
};

function inferMimeFromName(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  return IMAGE_EXT_MIME[ext] || VIDEO_EXT_MIME[ext] || '';
}

function isZipFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return (
    name.endsWith('.zip') ||
    file.type === 'application/zip' ||
    file.type === 'application/x-zip-compressed'
  );
}

interface TakeoutMeta {
  date?: Date;
  caption?: string;
}

function unzipBuffer(data: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    unzip(data, (err, files) => {
      if (err) reject(err);
      else resolve(files);
    });
  });
}

interface ExpandedMediaEntry {
  file: File;
  source: 'google-photos' | 'local-upload';
  takeoutDate?: Date;
  takeoutCaption?: string;
}

async function expandInputFiles(rawFiles: File[]): Promise<ExpandedMediaEntry[]> {
  const expanded: ExpandedMediaEntry[] = [];

  for (const file of rawFiles) {
    if (isZipFile(file)) {
      try {
        const buffer = new Uint8Array(await file.arrayBuffer());
        const entries = await unzipBuffer(buffer);
        const decoder = new TextDecoder('utf-8');

        // Parse Google Takeout sidecar .json metadata if present
        const metaByBasename = new Map<string, TakeoutMeta>();
        for (const [entryPath, bytes] of Object.entries(entries)) {
          if (!entryPath.toLowerCase().endsWith('.json') || entryPath.includes('__MACOSX/')) {
            continue;
          }
          try {
            const parsed = JSON.parse(decoder.decode(bytes)) as {
              title?: string;
              description?: string;
              photoTakenTime?: { timestamp?: string };
              creationTime?: { timestamp?: string };
            };
            const tsStr = parsed.photoTakenTime?.timestamp || parsed.creationTime?.timestamp;
            const tsNum = tsStr ? Number(tsStr) : NaN;
            const meta: TakeoutMeta = {
              date: Number.isFinite(tsNum) && tsNum > 0 ? new Date(tsNum * 1000) : undefined,
              caption: typeof parsed.description === 'string' ? parsed.description.trim() : undefined,
            };
            if (parsed.title) {
              metaByBasename.set(parsed.title.toLowerCase(), meta);
            }
            const stripped = entryPath
              .split('/')
              .pop()
              ?.replace(/\.supplemental-metadata\.json$/i, '')
              .replace(/\.json$/i, '')
              .toLowerCase();
            if (stripped) {
              metaByBasename.set(stripped, meta);
            }
          } catch {
            // Skip malformed sidecars
          }
        }

        // Extract media entries (cap at 150 items per zip for smooth browser memory)
        for (const [entryPath, bytes] of Object.entries(entries)) {
          if (expanded.length >= 150) break;
          if (entryPath.endsWith('/') || entryPath.includes('__MACOSX/') || bytes.byteLength === 0) {
            continue;
          }
          const basename = entryPath.split('/').pop() || entryPath;
          if (basename.startsWith('.')) continue;

          const mime = inferMimeFromName(basename);
          if (!mime) continue;

          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          const extractedFile = new File([copy], basename, { type: mime });
          const sidecar = metaByBasename.get(basename.toLowerCase());

          expanded.push({
            file: extractedFile,
            source: 'google-photos',
            takeoutDate: sidecar?.date,
            takeoutCaption: sidecar?.caption,
          });
        }
      } catch {
        // Skip unreadable zip files
      }
      continue;
    }

    const mime = file.type || inferMimeFromName(file.name);
    if (mime.startsWith('image/') || mime.startsWith('video/')) {
      expanded.push({ file, source: 'local-upload' });
    }
  }

  return expanded;
}

export async function parseLocalFiles(
  files: FileList | File[],
  onProgress?: (done: number, total: number) => void
): Promise<RecapPhoto[]> {
  const raw = Array.from(files);
  const entries = await expandInputFiles(raw);
  const results: RecapPhoto[] = [];

  for (let i = 0; i < entries.length; i++) {
    const { file, source, takeoutDate, takeoutCaption } = entries[i];
    const mime = file.type || inferMimeFromName(file.name) || 'image/jpeg';
    const isVideo = mime.startsWith('video/');
    const objectUrl = URL.createObjectURL(file);

    let captureDate = takeoutDate || new Date(file.lastModified || Date.now());
    let camera = 'Unknown Camera';
    let width = 1200;
    let height = 900;

    if (!isVideo) {
      try {
        const exif = await exifr.parse(file, {
          tiff: true,
          exif: true,
        });
        const rawDate = exif?.DateTimeOriginal || exif?.CreateDate || exif?.ModifyDate;
        if (!takeoutDate && rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
          captureDate = rawDate;
        }
        camera = formatCameraName(exif?.Make, exif?.Model);
        if (typeof exif?.ExifImageWidth === 'number' && typeof exif?.ExifImageHeight === 'number') {
          width = exif.ExifImageWidth;
          height = exif.ExifImageHeight;
        }
      } catch {
        // Fallback to Takeout JSON or file timestamp
      }

      if (width === 1200 && height === 900) {
        const dims = await getImageDimensions(objectUrl);
        width = dims.width;
        height = dims.height;
      }
    }

    results.push({
      id: `${source === 'google-photos' ? 'gpzip' : 'local'}-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`,
      filename: file.name,
      kind: isVideo ? 'video' : 'photo',
      mimeType: mime,
      source,
      previewUrl: objectUrl,
      fullUrl: objectUrl,
      dateIso: captureDate.toISOString(),
      monthIndex: captureDate.getMonth(),
      year: captureDate.getFullYear(),
      width,
      height,
      camera,
      caption: (takeoutCaption || '').slice(0, 240),
      favorite: false,
    });

    onProgress?.(i + 1, entries.length);
  }

  return results;
}

export async function hydratePickedMediaItems(
  pickedItems: PickedMediaItem[],
  onProgress?: (done: number, total: number) => void
): Promise<RecapPhoto[]> {
  const results: RecapPhoto[] = [];

  for (let i = 0; i < pickedItems.length; i++) {
    const item = pickedItems[i];
    const baseUrl = item.mediaFile?.baseUrl;
    if (!baseUrl) {
      onProgress?.(i + 1, pickedItems.length);
      continue;
    }

    const isVideo =
      item.type === 'VIDEO' || (item.mediaFile?.mimeType || '').startsWith('video/');
    const parsedDate = item.createTime ? new Date(item.createTime) : new Date(2026, 5, 15);
    const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date(2026, 5, 15) : parsedDate;

    let previewUrl = '';
    try {
      previewUrl = await fetchPickedImageBlobUrl(baseUrl, 'w1200-h1200');
    } catch {
      onProgress?.(i + 1, pickedItems.length);
      continue;
    }

    const meta = item.mediaFile?.mediaFileMetadata;
    results.push({
      id: `gp-${item.id}`,
      filename: item.mediaFile?.filename || `Photo ${i + 1}`,
      kind: isVideo ? 'video' : 'photo',
      mimeType: item.mediaFile?.mimeType || 'image/jpeg',
      source: 'google-photos',
      previewUrl,
      fullUrl: previewUrl,
      dateIso: safeDate.toISOString(),
      monthIndex: safeDate.getMonth(),
      year: safeDate.getFullYear(),
      width: meta?.width || 1200,
      height: meta?.height || 900,
      camera: formatCameraName(meta?.cameraMake, meta?.cameraModel),
      caption: '',
      favorite: false,
      googleBaseUrl: baseUrl,
    });

    onProgress?.(i + 1, pickedItems.length);
  }

  return results;
}

export function computeRecapStats(photos: RecapPhoto[]): RecapStats {
  const sorted = [...photos].sort(
    (a, b) => new Date(a.dateIso).getTime() - new Date(b.dateIso).getTime()
  );
  const monthCounts = Array.from({ length: 12 }, () => 0);
  const cameraMap = new Map<string, number>();
  const daySet = new Set<string>();

  let totalPhotos = 0;
  let totalVideos = 0;
  let itemsIn2026 = 0;

  const seasons: RecapStats['seasons'] = {
    winter: [],
    spring: [],
    summer: [],
    autumn: [],
  };

  for (const item of sorted) {
    if (item.kind === 'video') totalVideos++;
    else totalPhotos++;
    if (item.year === 2026) itemsIn2026++;

    const m = Math.max(0, Math.min(11, item.monthIndex));
    monthCounts[m]++;
    daySet.add(item.dateIso.slice(0, 10));

    if (item.camera && item.camera !== 'Unknown Camera') {
      cameraMap.set(item.camera, (cameraMap.get(item.camera) || 0) + 1);
    }

    if (m === 11 || m === 0 || m === 1) seasons.winter.push(item);
    else if (m >= 2 && m <= 4) seasons.spring.push(item);
    else if (m >= 5 && m <= 7) seasons.summer.push(item);
    else seasons.autumn.push(item);
  }

  let busiestMonthIndex = 0;
  for (let m = 1; m < 12; m++) {
    if (monthCounts[m] > monthCounts[busiestMonthIndex]) {
      busiestMonthIndex = m;
    }
  }

  let topCamera = 'Your Camera';
  let topCameraCount = 0;
  for (const [cam, count] of cameraMap.entries()) {
    if (count > topCameraCount) {
      topCamera = cam;
      topCameraCount = count;
    }
  }

  const monthlyChapters = MONTH_NAMES.map((monthName, monthIndex) => ({
    monthIndex,
    monthName,
    shortName: MONTH_SHORT[monthIndex],
    items: sorted.filter((p) => p.monthIndex === monthIndex),
  })).filter((c) => c.items.length > 0);

  return {
    totalItems: sorted.length,
    totalPhotos,
    totalVideos,
    itemsIn2026,
    monthCounts,
    busiestMonthIndex,
    busiestMonthName: sorted.length > 0 ? MONTH_NAMES[busiestMonthIndex] : '—',
    activeDays: daySet.size,
    topCamera,
    seasons,
    monthlyChapters,
    firstDateIso: sorted[0]?.dateIso || null,
    lastDateIso: sorted[sorted.length - 1]?.dateIso || null,
  };
}

export async function createCompactThumbnailDataUrl(url: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxDim = 280;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve('');
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        resolve(dataUrl.length <= 32000 ? dataUrl : canvas.toDataURL('image/jpeg', 0.4));
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = url;
  });
}

export async function buildHighlightsForSave(photos: RecapPhoto[]): Promise<RecapHighlight[]> {
  // Prioritize cover + favorites, then spread chronologically across the year (max 8)
  const MAX_HIGHLIGHTS = 8;
  const favorites = photos.filter((p) => p.isCover || p.favorite);
  const remaining = photos.filter((p) => !p.isCover && !p.favorite);
  const chosen: RecapPhoto[] = [];

  for (const p of favorites) {
    if (chosen.length >= MAX_HIGHLIGHTS) break;
    chosen.push(p);
  }

  if (chosen.length < MAX_HIGHLIGHTS && remaining.length > 0) {
    const needed = MAX_HIGHLIGHTS - chosen.length;
    const step = Math.max(1, Math.floor(remaining.length / needed));
    for (let i = 0; i < remaining.length && chosen.length < MAX_HIGHLIGHTS; i += step) {
      chosen.push(remaining[i]);
    }
  }

  const highlights: RecapHighlight[] = [];
  for (const item of chosen.slice(0, MAX_HIGHLIGHTS)) {
    const thumb =
      item.kind === 'photo' ? await createCompactThumbnailDataUrl(item.previewUrl) : '';
    highlights.push({
      id: item.id.slice(0, 100),
      filename: item.filename.slice(0, 120),
      dateIso: item.dateIso.slice(0, 40),
      monthIndex: Math.max(0, Math.min(11, Math.floor(item.monthIndex))),
      camera: item.camera.slice(0, 100),
      caption: item.caption.slice(0, 240),
      favorite: Boolean(item.favorite),
      kind: item.kind,
      thumbnailDataUrl: thumb.slice(0, 35000),
    });
  }

  return highlights;
}

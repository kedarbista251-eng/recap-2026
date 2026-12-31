import { Download, Smartphone } from 'lucide-react';
import { useState } from 'react';
import {
  computeYearArchetype,
  MONTH_SHORT,
  THEME_CONFIG,
  VIBE_PRESETS,
  type RecapPhoto,
  type RecapStats,
  type RecapTheme,
  type RecapVibe,
} from '../types';

interface RecapPosterExportProps {
  title: string;
  subtitle: string;
  theme: RecapTheme;
  vibe: RecapVibe;
  photos: RecapPhoto[];
  stats: RecapStats;
  compact?: boolean;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();

  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / h;
  let drawW = w;
  let drawH = h;
  let offsetX = x;
  let offsetY = y;

  if (imgRatio > boxRatio) {
    drawH = h;
    drawW = h * imgRatio;
    offsetX = x - (drawW - w) / 2;
  } else {
    drawW = w;
    drawH = w / imgRatio;
    offsetY = y - (drawH - h) / 2;
  }

  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

export function RecapPosterExport({
  title,
  subtitle,
  theme,
  vibe,
  photos,
  stats,
  compact = false,
}: RecapPosterExportProps) {
  const [exporting, setExporting] = useState<'story' | 'square' | null>(null);

  const renderCard = async (format: 'story' | 'square') => {
    setExporting(format);
    try {
      const cfg = THEME_CONFIG[theme];
      const vibeInfo = VIBE_PRESETS[vibe];
      const archetype = computeYearArchetype(stats, photos);

      const isStory = format === 'story';
      const W = isStory ? 1080 : 1200;
      const H = isStory ? 1920 : 1200;

      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Background
      ctx.fillStyle = cfg.bgHex;
      ctx.fillRect(0, 0, W, H);

      // Ambient accent glow
      const grad = ctx.createRadialGradient(W * 0.82, 220, 40, W * 0.82, 220, 760);
      grad.addColorStop(0, `${cfg.accentHex}30`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      const pad = isStory ? 72 : 68;

      // Top badge
      ctx.fillStyle = cfg.accentHex;
      ctx.font = '600 22px "JetBrains Mono", monospace';
      ctx.fillText(`${vibeInfo.badge}  •  2026`, pad, isStory ? 118 : 96);

      // Title
      ctx.fillStyle = cfg.textHex;
      ctx.font = isStory
        ? '400 84px "Instrument Serif", Georgia, serif'
        : '400 72px "Instrument Serif", Georgia, serif';
      ctx.fillText((title || 'My 2026 Recap').slice(0, 30), pad, isStory ? 210 : 172);

      // Subtitle
      if (subtitle.trim()) {
        ctx.fillStyle = `${cfg.textHex}B8`;
        ctx.font = '400 26px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(subtitle.trim().slice(0, 62), pad, isStory ? 260 : 216);
      }

      // Select featured photos
      const photoOnly = photos.filter((p) => p.kind === 'photo');
      const count = isStory ? 4 : 6;
      const featured = [
        ...photoOnly.filter((p) => p.isCover || p.favorite),
        ...photoOnly.filter((p) => !p.isCover && !p.favorite),
      ].slice(0, count);
      const loaded = await Promise.all(featured.map((p) => loadImage(p.previewUrl)));

      if (isStory) {
        // 2x2 large polaroid-style grid for 9:16 Stories
        const gridY = 315;
        const gap = 24;
        const cellW = (W - pad * 2 - gap) / 2;
        const cellH = 440;

        for (let i = 0; i < 4; i++) {
          const col = i % 2;
          const row = Math.floor(i / 2);
          const x = pad + col * (cellW + gap);
          const y = gridY + row * (cellH + gap);
          const img = loaded[i];
          if (img) {
            drawCoverImage(ctx, img, x, y, cellW, cellH, 24);
          } else {
            ctx.fillStyle = `${cfg.textHex}12`;
            ctx.beginPath();
            ctx.roundRect(x, y, cellW, cellH, 24);
            ctx.fill();
          }
        }

        // Archetype banner
        const archY = 1265;
        ctx.fillStyle = `${cfg.textHex}10`;
        ctx.beginPath();
        ctx.roundRect(pad, archY, W - pad * 2, 140, 24);
        ctx.fill();

        ctx.fillStyle = cfg.accentHex;
        ctx.font = '600 18px "JetBrains Mono", monospace';
        ctx.fillText('2026 PERSONALITY', pad + 32, archY + 48);

        ctx.fillStyle = cfg.textHex;
        ctx.font = '600 38px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`${archetype.emoji}  ${archetype.title}`, pad + 32, archY + 104);

        // Monthly Rhythm Chart
        const chartY = 1465;
        ctx.fillStyle = cfg.accentHex;
        ctx.font = '600 18px "JetBrains Mono", monospace';
        ctx.fillText('MONTHLY RHYTHM', pad, chartY);

        const maxMonth = Math.max(1, ...stats.monthCounts);
        const barW = (W - pad * 2 - 11 * 16) / 12;
        const maxBarH = 110;
        stats.monthCounts.forEach((c, idx) => {
          const bx = pad + idx * (barW + 16);
          const bh = Math.max(10, (c / maxMonth) * maxBarH);
          const by = chartY + 28 + (maxBarH - bh);
          ctx.fillStyle =
            idx === stats.busiestMonthIndex && c > 0 ? cfg.accentHex : `${cfg.textHex}38`;
          ctx.beginPath();
          ctx.roundRect(bx, by, barW, bh, 6);
          ctx.fill();

          ctx.fillStyle = `${cfg.textHex}99`;
          ctx.font = '500 16px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(MONTH_SHORT[idx][0], bx + barW / 2, chartY + 166);
        });
        ctx.textAlign = 'left';

        // Stats row
        const statY = 1715;
        const items = [
          { label: 'MEMORIES', value: String(stats.totalItems) },
          { label: 'PEAK MONTH', value: stats.busiestMonthName },
          { label: 'ACTIVE DAYS', value: String(stats.activeDays) },
        ];
        items.forEach((item, idx) => {
          const sx = pad + idx * 320;
          ctx.fillStyle = `${cfg.textHex}85`;
          ctx.font = '500 16px "JetBrains Mono", monospace';
          ctx.fillText(item.label, sx, statY);
          ctx.fillStyle = cfg.textHex;
          ctx.font = '600 36px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(item.value, sx, statY + 48);
        });

        // Subtle footer tag
        ctx.fillStyle = `${cfg.textHex}55`;
        ctx.font = '500 18px "JetBrains Mono", monospace';
        ctx.fillText('RECAP ’26  •  YEAR IN REVIEW', pad, 1858);
      } else {
        // 1:1 Square / LinkedIn Card (1200x1200)
        const gridY = 258;
        const gap = 20;
        const cellW = (W - pad * 2 - gap * 2) / 3;
        const cellH = 290;

        for (let i = 0; i < 6; i++) {
          const col = i % 3;
          const row = Math.floor(i / 3);
          const x = pad + col * (cellW + gap);
          const y = gridY + row * (cellH + gap);
          const img = loaded[i];
          if (img) {
            drawCoverImage(ctx, img, x, y, cellW, cellH, 18);
          } else {
            ctx.fillStyle = `${cfg.textHex}12`;
            ctx.beginPath();
            ctx.roundRect(x, y, cellW, cellH, 18);
            ctx.fill();
          }
        }

        // Bottom Split: Archetype + Stats
        const footerY = 900;
        ctx.strokeStyle = `${cfg.textHex}20`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pad, footerY - 22);
        ctx.lineTo(W - pad, footerY - 22);
        ctx.stroke();

        ctx.fillStyle = cfg.accentHex;
        ctx.font = '600 16px "JetBrains Mono", monospace';
        ctx.fillText('2026 ARCHETYPE', pad, footerY + 14);

        ctx.fillStyle = cfg.textHex;
        ctx.font = '600 34px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`${archetype.emoji} ${archetype.title}`, pad, footerY + 62);

        const statsRowY = footerY + 132;
        const statItems = [
          { label: 'MEMORIES', value: String(stats.totalItems) },
          { label: 'PEAK MONTH', value: stats.busiestMonthName },
          { label: 'ACTIVE DAYS', value: String(stats.activeDays) },
          { label: 'TOP CAMERA', value: stats.topCamera.slice(0, 16) },
        ];
        statItems.forEach((item, i) => {
          const sx = pad + i * 270;
          ctx.fillStyle = `${cfg.textHex}80`;
          ctx.font = '500 15px "JetBrains Mono", monospace';
          ctx.fillText(item.label, sx, statsRowY);
          ctx.fillStyle = cfg.textHex;
          ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(item.value, sx, statsRowY + 40);
        });
      }

      const link = document.createElement('a');
      link.download = isStory ? '2026-recap-story.png' : '2026-recap-card.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void renderCard('story')}
        disabled={exporting !== null || photos.length === 0}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-current/15 bg-current/8 font-medium text-current transition hover:bg-current/15 disabled:opacity-40 ${
          compact ? 'px-3 py-2 text-xs' : 'px-4 py-2.5 text-sm'
        }`}
      >
        <Smartphone className="h-3.5 w-3.5" />
        <span>{exporting === 'story' ? 'Rendering…' : 'Story Card (9:16)'}</span>
      </button>
      <button
        type="button"
        onClick={() => void renderCard('square')}
        disabled={exporting !== null || photos.length === 0}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-current/15 bg-current/8 font-medium text-current transition hover:bg-current/15 disabled:opacity-40 ${
          compact ? 'px-3 py-2 text-xs' : 'px-4 py-2.5 text-sm'
        }`}
      >
        <Download className="h-3.5 w-3.5" />
        <span>{exporting === 'square' ? 'Rendering…' : 'Post Card (1:1)'}</span>
      </button>
    </div>
  );
}

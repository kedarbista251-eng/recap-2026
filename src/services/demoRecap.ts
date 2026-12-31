import type { PhotoReaction, RecapPhoto } from '../types';

interface DemoSeed {
  id: string;
  monthIndex: number;
  day: number;
  caption: string;
  camera: string;
  favorite: boolean;
  isCover?: boolean;
  reaction: PhotoReaction;
  palette: [string, string, string];
  symbol: string;
  locationLabel: string;
}

const DEMO_SEEDS: DemoSeed[] = [
  {
    id: 'demo-jan',
    monthIndex: 0,
    day: 18,
    caption: '2 AM winter chai & surviving semester finals together',
    camera: 'Pixel 9 Pro',
    favorite: false,
    reaction: '🎓 Campus',
    palette: ['#131B2E', '#2A3B63', '#E8B86D'],
    symbol: '☕',
    locationLabel: 'WINTER SEMESTER',
  },
  {
    id: 'demo-mar',
    monthIndex: 2,
    day: 22,
    caption: 'Spring college fest — golden hour from the rooftop',
    camera: 'iPhone 16 Pro',
    favorite: true,
    isCover: true,
    reaction: '🔥 Core',
    palette: ['#2B1810', '#9E472A', '#F6C270'],
    symbol: '🎸',
    locationLabel: 'SPRING FEST 26',
  },
  {
    id: 'demo-may',
    monthIndex: 4,
    day: 14,
    caption: 'Spontaneous mountain sunrise roadtrip after last exam',
    camera: 'Pixel 9 Pro',
    favorite: true,
    reaction: '✈️ Trip',
    palette: ['#0F292E', '#1F6A73', '#9BE3D8'],
    symbol: '⛰️',
    locationLabel: 'MOUNTAIN ESCAPE',
  },
  {
    id: 'demo-jul',
    monthIndex: 6,
    day: 9,
    caption: '36-hour campus hackathon — shipped our demo at 4:58 AM',
    camera: 'Sony A6400',
    favorite: true,
    reaction: '😂 Chaos',
    palette: ['#18122B', '#443C68', '#F28B82'],
    symbol: '💻',
    locationLabel: 'HACKATHON NIGHTS',
  },
  {
    id: 'demo-sep',
    monthIndex: 8,
    day: 11,
    caption: 'Rainy afternoon momos & catching up with the whole squad',
    camera: 'Pixel 9 Pro',
    favorite: false,
    reaction: '❤️ Squad',
    palette: ['#1C2520', '#385946', '#E8B86D'],
    symbol: '🥟',
    locationLabel: 'SQUAD HANGOUT',
  },
  {
    id: 'demo-oct',
    monthIndex: 9,
    day: 26,
    caption: 'Festival lights across the neighborhood — best night of autumn',
    camera: 'iPhone 16 Pro',
    favorite: true,
    reaction: '🔥 Core',
    palette: ['#241218', '#7A283B', '#FFD166'],
    symbol: '🪔',
    locationLabel: 'AUTUMN LIGHTS',
  },
  {
    id: 'demo-nov',
    monthIndex: 10,
    day: 15,
    caption: 'Coffee shop study sprint before final project presentations',
    camera: 'Pixel 9 Pro',
    favorite: false,
    reaction: '🎓 Campus',
    palette: ['#211A16', '#5C4033', '#E6B89C'],
    symbol: '📚',
    locationLabel: 'FINAL SPRINT',
  },
  {
    id: 'demo-dec',
    monthIndex: 11,
    day: 29,
    caption: 'Bonfire & acoustic playlist to wrap up an unforgettable 2026',
    camera: 'Sony A6400',
    favorite: true,
    reaction: '❤️ Squad',
    palette: ['#0F131F', '#293452', '#F4A261'],
    symbol: '🔥',
    locationLabel: 'NEW YEAR EVE',
  },
];

function renderSampleMemoryCard(seed: DemoSeed): string {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Rich editorial gradient background
  const grad = ctx.createLinearGradient(0, 0, 960, 1200);
  grad.addColorStop(0, seed.palette[0]);
  grad.addColorStop(0.55, seed.palette[1]);
  grad.addColorStop(1, seed.palette[0]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 960, 1200);

  // Soft sunlit orb
  const orb = ctx.createRadialGradient(680, 340, 30, 680, 340, 440);
  orb.addColorStop(0, `${seed.palette[2]}CC`);
  orb.addColorStop(0.45, `${seed.palette[2]}33`);
  orb.addColorStop(1, 'transparent');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, 960, 1200);

  // Subtle second bokeh circle
  const orb2 = ctx.createRadialGradient(220, 880, 20, 220, 880, 360);
  orb2.addColorStop(0, 'rgba(255,255,255,0.14)');
  orb2.addColorStop(1, 'transparent');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, 960, 1200);

  // Minimalist film frame border
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, 864, 1104);

  // Top film stamp
  ctx.fillStyle = seed.palette[2];
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText(`SAMPLE FRAME  •  ${seed.locationLabel}`, 88, 112);

  // Center visual emblem
  ctx.font = '180px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(seed.symbol, 480, 590);
  ctx.textAlign = 'left';

  // Bottom editorial caption strip
  const monthLabel = new Date(2026, seed.monthIndex, seed.day).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '500 24px "JetBrains Mono", monospace';
  ctx.fillText(monthLabel.toUpperCase(), 88, 950);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '400 50px "Instrument Serif", Georgia, serif';
  // Wrap caption nicely in 2 lines
  const words = seed.caption.split(' ');
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if ((line1 + ' ' + w).trim().length <= 32) {
      line1 = (line1 + ' ' + w).trim();
    } else {
      line2 = (line2 + ' ' + w).trim();
    }
  }
  ctx.fillText(line1, 88, 1020);
  if (line2) ctx.fillText(line2.slice(0, 34), 88, 1080);

  return canvas.toDataURL('image/jpeg', 0.88);
}

export function generateDemo2026Photos(): RecapPhoto[] {
  return DEMO_SEEDS.map((seed) => {
    const dataUrl = renderSampleMemoryCard(seed);
    const date = new Date(2026, seed.monthIndex, seed.day, 18, 30);
    return {
      id: seed.id,
      filename: `${seed.locationLabel.toLowerCase().replace(/\s+/g, '-')}.jpg`,
      kind: 'photo',
      mimeType: 'image/jpeg',
      source: 'local-upload',
      previewUrl: dataUrl,
      fullUrl: dataUrl,
      dateIso: date.toISOString(),
      monthIndex: seed.monthIndex,
      year: 2026,
      width: 960,
      height: 1200,
      camera: seed.camera,
      caption: seed.caption,
      favorite: seed.favorite,
      isCover: seed.isCover,
      reaction: seed.reaction,
    };
  });
}

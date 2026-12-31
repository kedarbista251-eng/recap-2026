export type RecapTheme = 'midnight-gold' | 'warm-film' | 'polaroid-light' | 'nordic-mist';

export type RecapSource = 'google-photos' | 'local-upload' | 'mixed';

export type MediaKind = 'photo' | 'video';

export type RecapVibe = 'core-memories' | 'main-character' | 'chaos-coffee' | 'locked-in';

export type PhotoReaction = '' | '🔥 Core' | '🎓 Campus' | '✈️ Trip' | '😂 Chaos' | '❤️ Squad';

export const REACTION_OPTIONS: Exclude<PhotoReaction, ''>[] = [
  '🔥 Core',
  '🎓 Campus',
  '✈️ Trip',
  '😂 Chaos',
  '❤️ Squad',
];

export const VIBE_PRESETS: Record<
  RecapVibe,
  {
    label: string;
    emoji: string;
    defaultTitle: string;
    defaultSubtitle: string;
    badge: string;
  }
> = {
  'core-memories': {
    label: 'Core Memories',
    emoji: '✨',
    defaultTitle: 'My 2026 Core Memories',
    defaultSubtitle: 'The moments, late nights, and little wins I never want to forget.',
    badge: '2026 CORE MEMORIES',
  },
  'main-character': {
    label: 'Main Character',
    emoji: '🎬',
    defaultTitle: '2026: The Movie',
    defaultSubtitle: 'Plot twists, road trips, and golden-hour credits rolling.',
    badge: 'MAIN CHARACTER ERA',
  },
  'chaos-coffee': {
    label: 'Chaos & Coffee',
    emoji: '☕',
    defaultTitle: '2026: Fueled by Coffee',
    defaultSubtitle: 'Deadlines, unhinged group-chat moments, and somehow pulling it off.',
    badge: 'CHAOS & COFFEE EDITION',
  },
  'locked-in': {
    label: 'Locked In',
    emoji: '🚀',
    defaultTitle: '2026: Year of Building',
    defaultSubtitle: 'Shipping projects, leveling up, and celebrating with the people who mattered.',
    badge: '2026 BUILDER LOG',
  },
};

export interface RecapPhoto {
  id: string;
  filename: string;
  kind: MediaKind;
  mimeType: string;
  source: 'google-photos' | 'local-upload';
  /** Local object URL or proxied blob URL for rendering */
  previewUrl: string;
  /** Original full-size or larger object URL if different */
  fullUrl: string;
  /** Capture date ISO string */
  dateIso: string;
  /** 0-11 month index */
  monthIndex: number;
  /** Capture year */
  year: number;
  width: number;
  height: number;
  camera: string;
  caption: string;
  favorite: boolean;
  isCover?: boolean;
  reaction?: PhotoReaction;
  /** Google Photos temporary baseUrl if sourced from Picker */
  googleBaseUrl?: string;
}

export interface RecapHighlight {
  id: string;
  filename: string;
  dateIso: string;
  monthIndex: number;
  camera: string;
  caption: string;
  favorite: boolean;
  kind: MediaKind;
  thumbnailDataUrl: string;
}

export interface SavedRecap {
  id: string;
  ownerId: string;
  title: string;
  subtitle: string;
  year: number;
  theme: RecapTheme;
  source: RecapSource;
  totalPhotos: number;
  totalVideos: number;
  busiestMonth: string;
  topCamera: string;
  monthCounts: number[];
  highlights: RecapHighlight[];
  createdAt: string;
  updatedAt: string;
}

export interface RecapStats {
  totalItems: number;
  totalPhotos: number;
  totalVideos: number;
  itemsIn2026: number;
  monthCounts: number[];
  busiestMonthIndex: number;
  busiestMonthName: string;
  activeDays: number;
  topCamera: string;
  seasons: {
    winter: RecapPhoto[];
    spring: RecapPhoto[];
    summer: RecapPhoto[];
    autumn: RecapPhoto[];
  };
  monthlyChapters: Array<{
    monthIndex: number;
    monthName: string;
    shortName: string;
    items: RecapPhoto[];
  }>;
  firstDateIso: string | null;
  lastDateIso: string | null;
}

export interface YearArchetype {
  title: string;
  tagline: string;
  emoji: string;
}

export function computeYearArchetype(stats: RecapStats, photos: RecapPhoto[]): YearArchetype {
  const tripCount = photos.filter((p) => p.reaction === '✈️ Trip').length;
  const campusCount = photos.filter((p) => p.reaction === '🎓 Campus').length;
  const chaosCount = photos.filter((p) => p.reaction === '😂 Chaos').length;
  const squadCount = photos.filter((p) => p.reaction === '❤️ Squad').length;

  if (tripCount >= 2) {
    return {
      title: 'The Spontaneous Wanderer',
      tagline: 'Always packed, always chasing a better view, and never missing the golden hour.',
      emoji: '🗺️',
    };
  }
  if (campusCount >= 2) {
    return {
      title: 'The Campus Legend',
      tagline: 'Turned ordinary college days, late-night labs, and coffee runs into core memories.',
      emoji: '🎓',
    };
  }
  if (chaosCount >= 2) {
    return {
      title: 'Chief Chaos Archivist',
      tagline: 'Zero boring days. Your camera roll has enough plot twists for three seasons.',
      emoji: '⚡',
    };
  }
  if (squadCount >= 2) {
    return {
      title: 'The Squad Historian',
      tagline: 'The one friend everyone texts the next morning asking “send the photos!”',
      emoji: '🫶',
    };
  }

  const peakSeason = [
    { name: 'winter', count: stats.seasons.winter.length },
    { name: 'spring', count: stats.seasons.spring.length },
    { name: 'summer', count: stats.seasons.summer.length },
    { name: 'autumn', count: stats.seasons.autumn.length },
  ].sort((a, b) => b.count - a.count)[0];

  if (stats.monthlyChapters.length >= 6) {
    return {
      title: 'All-Season Storyteller',
      tagline: `Documented ${stats.monthlyChapters.length} different months of 2026 without missing a beat.`,
      emoji: '🎞️',
    };
  }
  if (peakSeason.name === 'summer' && peakSeason.count > 0) {
    return {
      title: 'Summer Main Character',
      tagline: `${stats.busiestMonthName} hit different—sunlit frames and peak 2026 energy.`,
      emoji: '☀️',
    };
  }
  if (peakSeason.name === 'autumn' && peakSeason.count > 0) {
    return {
      title: 'Golden Hour Collector',
      tagline: `Your lens came alive in ${stats.busiestMonthName} with warm light and quiet moments.`,
      emoji: '🍂',
    };
  }
  if (peakSeason.name === 'spring' && peakSeason.count > 0) {
    return {
      title: 'Fresh-Start Explorer',
      tagline: `You kicked 2026 into high gear in ${stats.busiestMonthName} and never looked back.`,
      emoji: '🌿',
    };
  }
  return {
    title: 'Midnight Frame Keeper',
    tagline: `Captured ${stats.totalItems} standout moments—small in number, huge in meaning.`,
    emoji: '🌙',
  };
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const THEME_CONFIG: Record<
  RecapTheme,
  {
    name: string;
    bg: string;
    card: string;
    text: string;
    muted: string;
    accent: string;
    accentHex: string;
    bgHex: string;
    textHex: string;
    border: string;
  }
> = {
  'midnight-gold': {
    name: 'Midnight Gold',
    bg: 'bg-[#0B0C10]',
    card: 'bg-[#14161F]',
    text: 'text-[#F4EFE6]',
    muted: 'text-[#A6A196]',
    accent: 'text-[#E8B86D]',
    accentHex: '#E8B86D',
    bgHex: '#0B0C10',
    textHex: '#F4EFE6',
    border: 'border-[#E8B86D]/20',
  },
  'warm-film': {
    name: 'Warm 35mm',
    bg: 'bg-[#17110E]',
    card: 'bg-[#231914]',
    text: 'text-[#FAF2E8]',
    muted: 'text-[#C2AA98]',
    accent: 'text-[#E06D53]',
    accentHex: '#E06D53',
    bgHex: '#17110E',
    textHex: '#FAF2E8',
    border: 'border-[#E06D53]/25',
  },
  'polaroid-light': {
    name: 'Gallery Paper',
    bg: 'bg-[#F5F1E8]',
    card: 'bg-white',
    text: 'text-[#1C1B18]',
    muted: 'text-[#6A655C]',
    accent: 'text-[#B5542B]',
    accentHex: '#B5542B',
    bgHex: '#F5F1E8',
    textHex: '#1C1B18',
    border: 'border-[#1C1B18]/12',
  },
  'nordic-mist': {
    name: 'Nordic Slate',
    bg: 'bg-[#0E161B]',
    card: 'bg-[#152229]',
    text: 'text-[#EAF1F4]',
    muted: 'text-[#8FA7B3]',
    accent: 'text-[#6CC4B8]',
    accentHex: '#6CC4B8',
    bgHex: '#0E161B',
    textHex: '#EAF1F4',
    border: 'border-[#6CC4B8]/20',
  },
};

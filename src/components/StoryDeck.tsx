import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Share2,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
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
import { RecapPosterExport } from './RecapPosterExport';

interface StoryDeckProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  theme: RecapTheme;
  vibe: RecapVibe;
  onThemeChange: (theme: RecapTheme) => void;
  photos: RecapPhoto[];
  stats: RecapStats;
  onShareLink: () => void;
  copiedShareLink: boolean;
}

type Slide =
  | { type: 'cover' }
  | { type: 'archetype' }
  | { type: 'numbers' }
  | { type: 'seasons' }
  | {
      type: 'month';
      monthName: string;
      monthIndex: number;
      items: RecapPhoto[];
    }
  | { type: 'finale' };

const SLIDE_DURATION_MS = 6000;

export function StoryDeck({
  open,
  onClose,
  title,
  subtitle,
  theme,
  vibe,
  onThemeChange,
  photos,
  stats,
  onShareLink,
  copiedShareLink,
}: StoryDeckProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [elapsedPct, setElapsedPct] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  const archetype = useMemo(() => computeYearArchetype(stats, photos), [stats, photos]);
  const vibeInfo = VIBE_PRESETS[vibe];

  const slides = useMemo<Slide[]>(() => {
    const list: Slide[] = [
      { type: 'cover' },
      { type: 'archetype' },
      { type: 'numbers' },
      { type: 'seasons' },
    ];
    for (const chapter of stats.monthlyChapters) {
      list.push({
        type: 'month',
        monthName: chapter.monthName,
        monthIndex: chapter.monthIndex,
        items: chapter.items,
      });
    }
    list.push({ type: 'finale' });
    return list;
  }, [stats.monthlyChapters]);

  const coverPhoto = useMemo(
    () =>
      photos.find((p) => p.isCover && p.kind === 'photo') ||
      photos.find((p) => p.favorite && p.kind === 'photo') ||
      photos.find((p) => p.kind === 'photo') ||
      null,
    [photos]
  );

  const nextSlide = useCallback(() => {
    setElapsedPct(0);
    setSlideIdx((prev) => (prev + 1 < slides.length ? prev + 1 : 0));
  }, [slides.length]);

  const prevSlide = useCallback(() => {
    setElapsedPct(0);
    setSlideIdx((prev) => (prev > 0 ? prev - 1 : slides.length - 1));
  }, [slides.length]);

  useEffect(() => {
    if (!open) return;
    setSlideIdx(0);
    setElapsedPct(0);
    setPlaying(true);
  }, [open]);

  // Smooth progress tick
  useEffect(() => {
    if (!open || !playing) return;
    const stepMs = 60;
    const timer = window.setInterval(() => {
      setElapsedPct((prev) => {
        const next = prev + (stepMs / SLIDE_DURATION_MS) * 100;
        if (next >= 100) {
          setSlideIdx((cur) => {
            if (cur + 1 >= slides.length) {
              setPlaying(false);
              return cur;
            }
            return cur + 1;
          });
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [open, playing, slides.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') nextSlide();
      else if (e.key === 'ArrowLeft') prevSlide();
      else if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, nextSlide, prevSlide, onClose]);

  if (!open) return null;

  const cfg = THEME_CONFIG[theme];
  const current = slides[Math.min(slideIdx, slides.length - 1)];
  const maxMonthCount = Math.max(1, ...stats.monthCounts);

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, video, input')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX < 0.32) prevSlide();
    else nextSlide();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="2026 Photo Recap Story"
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden select-none ${cfg.bg} ${cfg.text}`}
      onTouchStart={(e) => {
        touchStartXRef.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const startX = touchStartXRef.current;
        const endX = e.changedTouches[0]?.clientX ?? null;
        touchStartXRef.current = null;
        if (startX === null || endX === null) return;
        const delta = endX - startX;
        if (Math.abs(delta) > 48) {
          if (delta < 0) nextSlide();
          else prevSlide();
        }
      }}
    >
      {/* Live Story Progress Segments */}
      <div className="relative z-20 mx-auto flex w-full max-w-6xl items-center gap-1.5 px-5 pt-4">
        {slides.map((_, idx) => {
          const width = idx < slideIdx ? 100 : idx === slideIdx ? elapsedPct : 0;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setSlideIdx(idx);
                setElapsedPct(0);
              }}
              aria-label={`Go to slide ${idx + 1}`}
              className="h-1 flex-1 overflow-hidden rounded-full bg-current/20"
            >
              <div
                className="h-full rounded-full transition-[width] duration-75"
                style={{
                  width: `${width}%`,
                  backgroundColor: cfg.accentHex,
                }}
              />
            </button>
          );
        })}
      </div>

      {/* Top Controls */}
      <div className="relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-3">
        <div className="flex items-center gap-2">
          <span className={`font-mono-meta text-xs uppercase tracking-[0.2em] ${cfg.accent}`}>
            {slideIdx + 1} / {slides.length}
          </span>
          <div className="hidden items-center gap-1.5 pl-3 sm:flex">
            {(Object.keys(THEME_CONFIG) as RecapTheme[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onThemeChange(t)}
                title={THEME_CONFIG[t].name}
                className={`h-5 w-5 rounded-full border-2 transition ${
                  theme === t
                    ? 'scale-110 border-white'
                    : 'border-transparent opacity-60 hover:opacity-100'
                }`}
                style={{ backgroundColor: THEME_CONFIG[t].accentHex }}
              />
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-full border border-current/15 px-3 py-1.5 text-xs font-medium transition hover:bg-current/10"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Story Mode"
            className="rounded-full border border-current/15 p-2 transition hover:bg-current/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tap-Anywhere Slide Stage */}
      <div
        onClick={handleStageTap}
        className="relative flex flex-1 cursor-pointer items-center justify-center overflow-y-auto px-5 pb-10 pt-2"
      >
        {/* Left/Right Desktop Arrows */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            prevSlide();
          }}
          aria-label="Previous slide"
          className="fixed left-3 top-1/2 z-30 hidden -translate-y-1/2 rounded-full border border-current/15 bg-black/30 p-2.5 text-white backdrop-blur transition hover:bg-black/60 sm:block sm:left-6"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            nextSlide();
          }}
          aria-label="Next slide"
          className="fixed right-3 top-1/2 z-30 hidden -translate-y-1/2 rounded-full border border-current/15 bg-black/30 p-2.5 text-white backdrop-blur transition hover:bg-black/60 sm:block sm:right-6"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        <div key={slideIdx} className="animate-fade-up mx-auto w-full max-w-5xl">
          {current.type === 'cover' && (
            <div className="grid items-center gap-8 md:grid-cols-12">
              <div className="space-y-5 md:col-span-6">
                <span
                  className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono-meta text-[11px] font-semibold uppercase tracking-[0.2em] text-[#0B0C10]"
                  style={{ backgroundColor: cfg.accentHex }}
                >
                  {vibeInfo.emoji} {vibeInfo.badge}
                </span>
                <h1 className="font-editorial text-6xl leading-[0.95] sm:text-7xl">
                  {title || 'My 2026 Recap'}
                </h1>
                {subtitle && (
                  <p className={`max-w-md text-lg leading-relaxed ${cfg.muted}`}>{subtitle}</p>
                )}
                <div className="flex flex-wrap gap-2.5 pt-2 font-mono-meta text-xs">
                  <span className={`rounded-full border px-3.5 py-1.5 ${cfg.border}`}>
                    {stats.totalItems} memories
                  </span>
                  {stats.firstDateIso && stats.lastDateIso && (
                    <span className={`rounded-full border px-3.5 py-1.5 ${cfg.border}`}>
                      {formatDate(stats.firstDateIso)} — {formatDate(stats.lastDateIso)}
                    </span>
                  )}
                </div>
                <p className={`font-mono-meta text-[11px] opacity-60`}>
                  Tap right or swipe to flip chapters →
                </p>
              </div>
              <div className="md:col-span-6">
                {coverPhoto ? (
                  <div className="relative mx-auto aspect-[4/5] max-h-[62vh] overflow-hidden rounded-3xl border border-current/15 shadow-2xl">
                    <img
                      src={coverPhoto.previewUrl}
                      alt={coverPhoto.caption || coverPhoto.filename}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-5 text-white">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-mono-meta text-[11px] uppercase tracking-wider text-white/75">
                          {formatDate(coverPhoto.dateIso)}
                        </p>
                        {coverPhoto.reaction && (
                          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs backdrop-blur">
                            {coverPhoto.reaction}
                          </span>
                        )}
                      </div>
                      {coverPhoto.caption && (
                        <p className="mt-1 text-sm font-medium">{coverPhoto.caption}</p>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {current.type === 'archetype' && (
            <div className="mx-auto max-w-2xl text-center">
              <p className={`font-mono-meta text-xs uppercase tracking-[0.28em] ${cfg.accent}`}>
                Your 2026 Camera Roll Personality
              </p>
              <div className="mx-auto mt-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-current/15 bg-current/8 text-5xl shadow-xl">
                {archetype.emoji}
              </div>
              <h2 className="font-editorial mt-6 text-5xl leading-tight sm:text-7xl">
                {archetype.title}
              </h2>
              <p className={`mx-auto mt-4 max-w-lg text-lg leading-relaxed ${cfg.muted}`}>
                {archetype.tagline}
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3 font-mono-meta text-xs">
                <span className={`rounded-full border px-4 py-2 ${cfg.border}`}>
                  Peak Month: {stats.busiestMonthName}
                </span>
                <span className={`rounded-full border px-4 py-2 ${cfg.border}`}>
                  {stats.monthlyChapters.length} Active Months
                </span>
                <span className={`rounded-full border px-4 py-2 ${cfg.border}`}>
                  Vibe: {vibeInfo.emoji} {vibeInfo.label}
                </span>
              </div>
            </div>
          )}

          {current.type === 'numbers' && (
            <div className="space-y-8">
              <div className="text-center">
                <p className={`font-mono-meta text-xs uppercase tracking-[0.25em] ${cfg.accent}`}>
                  2026 By the Numbers
                </p>
                <h2 className="font-editorial mt-2 text-5xl sm:text-6xl">
                  The rhythm of your year
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {[
                  { label: 'Total Photos', value: stats.totalPhotos },
                  { label: 'Peak Month', value: stats.busiestMonthName },
                  { label: 'Active Days', value: stats.activeDays },
                  { label: 'Favorite Lens', value: stats.topCamera },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className={`rounded-2xl border p-5 ${cfg.card} ${cfg.border}`}
                  >
                    <p className={`font-mono-meta text-[11px] uppercase tracking-wider ${cfg.muted}`}>
                      {stat.label}
                    </p>
                    <p className="mt-2 truncate text-2xl font-semibold sm:text-3xl">{stat.value}</p>
                  </div>
                ))}
              </div>

              <div className={`rounded-3xl border p-6 ${cfg.card} ${cfg.border}`}>
                <p className={`font-mono-meta mb-5 text-xs uppercase tracking-wider ${cfg.muted}`}>
                  Memories captured each month
                </p>
                <div className="grid h-44 grid-cols-12 items-end gap-2 sm:gap-3">
                  {stats.monthCounts.map((count, idx) => {
                    const pct = Math.max(6, Math.round((count / maxMonthCount) * 100));
                    const isPeak = idx === stats.busiestMonthIndex && count > 0;
                    return (
                      <div
                        key={MONTH_SHORT[idx]}
                        className="flex h-full flex-col items-center justify-end gap-2"
                      >
                        <span className="font-mono-meta text-[10px] opacity-70">
                          {count > 0 ? count : ''}
                        </span>
                        <div
                          className="w-full rounded-t-lg transition-all duration-500"
                          style={{
                            height: `${pct}%`,
                            backgroundColor: isPeak ? cfg.accentHex : 'currentColor',
                            opacity: isPeak ? 1 : count > 0 ? 0.35 : 0.1,
                          }}
                        />
                        <span className={`font-mono-meta text-[10px] ${cfg.muted}`}>
                          {MONTH_SHORT[idx]}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {current.type === 'seasons' && (
            <div className="space-y-6">
              <div className="text-center">
                <p className={`font-mono-meta text-xs uppercase tracking-[0.25em] ${cfg.accent}`}>
                  Four Chapters
                </p>
                <h2 className="font-editorial mt-2 text-5xl sm:text-6xl">
                  The seasons of 2026
                </h2>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {(
                  [
                    {
                      key: 'winter',
                      label: 'Winter',
                      sub: 'Dec • Jan • Feb',
                      items: stats.seasons.winter,
                    },
                    {
                      key: 'spring',
                      label: 'Spring',
                      sub: 'Mar • Apr • May',
                      items: stats.seasons.spring,
                    },
                    {
                      key: 'summer',
                      label: 'Summer',
                      sub: 'Jun • Jul • Aug',
                      items: stats.seasons.summer,
                    },
                    {
                      key: 'autumn',
                      label: 'Autumn',
                      sub: 'Sep • Oct • Nov',
                      items: stats.seasons.autumn,
                    },
                  ] as const
                ).map((season) => {
                  const hero =
                    season.items.find((p) => p.favorite && p.kind === 'photo') ||
                    season.items.find((p) => p.kind === 'photo');
                  return (
                    <div
                      key={season.key}
                      className={`group relative h-48 overflow-hidden rounded-2xl border sm:h-56 ${cfg.card} ${cfg.border}`}
                    >
                      {hero ? (
                        <img
                          src={hero.previewUrl}
                          alt={season.label}
                          className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs opacity-40">
                          No photos from {season.label}
                        </div>
                      )}
                      <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/80 via-black/25 to-transparent p-5 text-white">
                        <div className="flex items-end justify-between">
                          <div>
                            <p className="font-mono-meta text-[11px] uppercase tracking-wider text-white/70">
                              {season.sub}
                            </p>
                            <h3 className="font-editorial text-3xl">{season.label}</h3>
                          </div>
                          <span className="rounded-full bg-white/15 px-3 py-1 font-mono-meta text-xs backdrop-blur">
                            {season.items.length} {season.items.length === 1 ? 'frame' : 'frames'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {current.type === 'month' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className={`font-mono-meta text-xs uppercase tracking-[0.25em] ${cfg.accent}`}>
                    Chapter {String(current.monthIndex + 1).padStart(2, '0')} • 2026
                  </p>
                  <h2 className="font-editorial mt-1 text-5xl sm:text-6xl">
                    {current.monthName}
                  </h2>
                </div>
                <span className={`font-mono-meta text-xs ${cfg.muted}`}>
                  {current.items.length} {current.items.length === 1 ? 'memory' : 'memories'}
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-12">
                {(() => {
                  const hero =
                    current.items.find((p) => p.favorite && p.kind === 'photo') ||
                    current.items.find((p) => p.kind === 'photo') ||
                    current.items[0];
                  const rest = current.items.filter((p) => p.id !== hero.id).slice(0, 4);
                  return (
                    <>
                      <div className="relative overflow-hidden rounded-3xl border border-current/15 md:col-span-7">
                        {hero.kind === 'video' ? (
                          <video
                            src={hero.previewUrl}
                            controls
                            className="h-[44vh] w-full object-cover"
                          />
                        ) : (
                          <img
                            src={hero.previewUrl}
                            alt={hero.caption || hero.filename}
                            className="h-[44vh] w-full object-cover"
                          />
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-5 text-white">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-meta text-xs text-white/80">
                              {formatDate(hero.dateIso)}
                            </span>
                            <div className="flex items-center gap-2">
                              {hero.reaction && (
                                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs backdrop-blur">
                                  {hero.reaction}
                                </span>
                              )}
                              {hero.favorite && (
                                <Star className="h-4 w-4 fill-[#E8B86D] text-[#E8B86D]" />
                              )}
                            </div>
                          </div>
                          {hero.caption && (
                            <p className="mt-1 text-base font-medium">{hero.caption}</p>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3 md:col-span-5">
                        {rest.length > 0 ? (
                          rest.map((item) => (
                            <div
                              key={item.id}
                              className="relative h-[21vh] overflow-hidden rounded-2xl border border-current/12"
                            >
                              {item.kind === 'video' ? (
                                <video
                                  src={item.previewUrl}
                                  muted
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <img
                                  src={item.previewUrl}
                                  alt={item.caption || item.filename}
                                  className="h-full w-full object-cover"
                                />
                              )}
                              {item.caption && (
                                <div className="absolute inset-x-0 bottom-0 bg-black/65 px-2.5 py-1.5 text-[11px] text-white line-clamp-1">
                                  {item.caption}
                                </div>
                              )}
                            </div>
                          ))
                        ) : (
                          <div
                            className={`col-span-2 flex flex-col justify-between rounded-2xl border p-6 ${cfg.card} ${cfg.border}`}
                          >
                            <Sparkles className={`h-6 w-6 ${cfg.accent}`} />
                            <div className="space-y-2">
                              <p className="font-editorial text-3xl">A standout frame</p>
                              <p className={`text-sm ${cfg.muted}`}>
                                Captured on {formatDate(hero.dateIso)}
                                {hero.camera !== 'Unknown Camera' ? ` with ${hero.camera}` : ''}.
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {current.type === 'finale' && (
            <div className="space-y-7 text-center">
              <div className="space-y-2">
                <p className={`font-mono-meta text-xs uppercase tracking-[0.25em] ${cfg.accent}`}>
                  🎉 That’s a Wrap on 2026
                </p>
                <h2 className="font-editorial text-5xl sm:text-6xl">
                  Ready to share your year?
                </h2>
                <p className={`mx-auto max-w-lg text-sm ${cfg.muted}`}>
                  {archetype.emoji} {archetype.title} • {stats.totalItems} memories across{' '}
                  {stats.monthlyChapters.length} months. Download a ready-to-post card or send the
                  app to a friend to make theirs.
                </p>
              </div>

              <div className="mx-auto grid max-w-3xl grid-cols-4 gap-2.5 sm:grid-cols-6">
                {photos
                  .filter((p) => p.kind === 'photo')
                  .slice(0, 12)
                  .map((p) => (
                    <div
                      key={p.id}
                      className="aspect-square overflow-hidden rounded-xl border border-current/15"
                    >
                      <img
                        src={p.previewUrl}
                        alt={p.caption || p.filename}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <RecapPosterExport
                  title={title}
                  subtitle={subtitle}
                  theme={theme}
                  vibe={vibe}
                  photos={photos}
                  stats={stats}
                />
                <button
                  type="button"
                  onClick={onShareLink}
                  className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold text-[#0B0C10] transition hover:brightness-105"
                  style={{ backgroundColor: cfg.accentHex }}
                >
                  {copiedShareLink ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Link Copied!</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4" />
                      <span>Share with Friends</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

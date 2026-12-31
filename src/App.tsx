import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  BookmarkCheck,
  Check,
  ExternalLink,
  Film,
  FolderHeart,
  ImagePlus,
  Loader2,
  LogOut,
  Play,
  Plus,
  Save,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GoogleAuthorizeButton } from './components/GoogleAuthorizeButton';
import { PhotosPickerModal } from './components/PhotosPickerModal';
import { RecapPosterExport } from './components/RecapPosterExport';
import { StoryDeck } from './components/StoryDeck';
import { generateDemo2026Photos } from './services/demoRecap';
import {
  auth,
  getStandaloneBrowserUrl,
  isEmbeddedPreview,
  signInWithGoogleAccount,
  signOutGoogleAccount,
} from './services/firebase';
import { clearAccessToken, loadRuntimeGoogleConfig } from './services/googleAuth';
import {
  buildHighlightsForSave,
  computeRecapStats,
  parseLocalFiles,
} from './services/photoAnalysis';
import {
  deleteUserRecap,
  saveUserRecap,
  subscribeToUserRecaps,
} from './services/recapStore';
import {
  computeYearArchetype,
  MONTH_NAMES,
  MONTH_SHORT,
  REACTION_OPTIONS,
  THEME_CONFIG,
  VIBE_PRESETS,
  type PhotoReaction,
  type RecapPhoto,
  type RecapSource,
  type RecapTheme,
  type RecapVibe,
  type SavedRecap,
} from './types';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authNotice, setAuthNotice] = useState<{
    message: string;
    showOpenInBrowser?: boolean;
  } | null>(null);

  const [photos, setPhotos] = useState<RecapPhoto[]>([]);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [vibe, setVibe] = useState<RecapVibe>('core-memories');
  const [title, setTitle] = useState(VIBE_PRESETS['core-memories'].defaultTitle);
  const [subtitle, setSubtitle] = useState(VIBE_PRESETS['core-memories'].defaultSubtitle);
  const [theme, setTheme] = useState<RecapTheme>('midnight-gold');
  const [only2026, setOnly2026] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [activeRecapId, setActiveRecapId] = useState<string | undefined>(undefined);
  const [activeRecapCreatedAt, setActiveRecapCreatedAt] = useState<string | undefined>(undefined);
  const [savedRecaps, setSavedRecaps] = useState<SavedRecap[]>([]);
  const [savedDrawerOpen, setSavedDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [inspectPhotoId, setInspectPhotoId] = useState<string | null>(null);
  const [deleteConfirmRecap, setDeleteConfirmRecap] = useState<SavedRecap | null>(null);
  const [importingLocal, setImportingLocal] = useState<{ done: number; total: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    void loadRuntimeGoogleConfig();
  }, []);

  // Auth + Owner-scoped Saved Recaps subscription
  useEffect(() => {
    let unsubRecaps: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      unsubRecaps?.();
      unsubRecaps = null;

      if (!currentUser) {
        clearAccessToken();
        setSavedRecaps([]);
        return;
      }

      unsubRecaps = subscribeToUserRecaps(currentUser.uid, (recaps) => {
        setSavedRecaps(recaps);
      });
    });

    return () => {
      unsubRecaps?.();
      unsubAuth();
    };
  }, []);

  const handleLocalFiles = useCallback(
    async (fileList: FileList | File[], replaceDemo = true) => {
      const files = Array.from(fileList).filter(
        (f) =>
          f.type.startsWith('image/') ||
          f.type.startsWith('video/') ||
          f.name.toLowerCase().endsWith('.zip') ||
          f.type === 'application/zip' ||
          f.type === 'application/x-zip-compressed'
      );
      if (files.length === 0) return;

      setImportingLocal({ done: 0, total: files.length });
      try {
        const parsed = await parseLocalFiles(files, (done, total) => {
          setImportingLocal({ done, total });
        });
        setPhotos((prev) => {
          if (replaceDemo && isDemoMode) return parsed;
          return [...prev, ...parsed];
        });
        if (replaceDemo && isDemoMode) {
          setIsDemoMode(false);
          setSelectedMonth(null);
        }
        showToast(`Added ${parsed.length} ${parsed.length === 1 ? 'memory' : 'memories'}!`);
      } finally {
        setImportingLocal(null);
      }
    },
    [isDemoMode, showToast]
  );

  // Paste photos directly with Ctrl+V / Cmd+V
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.files;
      if (items && items.length > 0) {
        const media = Array.from(items).filter((f) => f.type.startsWith('image/'));
        if (media.length > 0) {
          void handleLocalFiles(media);
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleLocalFiles]);

  const recapScopePhotos = useMemo(
    () => (only2026 ? photos.filter((p) => p.year === 2026) : photos),
    [photos, only2026]
  );

  const displayedPhotos = useMemo(() => {
    return recapScopePhotos
      .filter((p) => (selectedMonth === null ? true : p.monthIndex === selectedMonth))
      .filter((p) => (!favoritesOnly ? true : p.favorite))
      .sort((a, b) => new Date(a.dateIso).getTime() - new Date(b.dateIso).getTime());
  }, [recapScopePhotos, selectedMonth, favoritesOnly]);

  const stats = useMemo(() => computeRecapStats(recapScopePhotos), [recapScopePhotos]);
  const archetype = useMemo(
    () => computeYearArchetype(stats, recapScopePhotos),
    [stats, recapScopePhotos]
  );

  const inspectedPhoto = useMemo(
    () => photos.find((p) => p.id === inspectPhotoId) || null,
    [photos, inspectPhotoId]
  );

  const hasNon2026 = useMemo(() => photos.some((p) => p.year !== 2026), [photos]);

  const detectSource = useCallback((list: RecapPhoto[]): RecapSource => {
    const hasGp = list.some((p) => p.source === 'google-photos');
    const hasLocal = list.some((p) => p.source === 'local-upload');
    if (hasGp && hasLocal) return 'mixed';
    return hasGp ? 'google-photos' : 'local-upload';
  }, []);

  const handleStartDemo = () => {
    const demo = generateDemo2026Photos();
    setPhotos(demo);
    setIsDemoMode(true);
    setSelectedMonth(null);
    setFavoritesOnly(false);
    setOnly2026(false);
    setActiveRecapId(undefined);
    setActiveRecapCreatedAt(undefined);
    setTitle('My 2026 Core Memories');
    setSubtitle('Late-night chai, spontaneous road trips, and somehow pulling it all off.');
    showToast('Loaded sample 2026 memories — tap Play Story or drop your own photos!');
  };

  const handleSelectVibe = (nextVibe: RecapVibe) => {
    const prevPreset = VIBE_PRESETS[vibe];
    const nextPreset = VIBE_PRESETS[nextVibe];
    setVibe(nextVibe);
    if (!title.trim() || title === prevPreset.defaultTitle) {
      setTitle(nextPreset.defaultTitle);
    }
    if (!subtitle.trim() || subtitle === prevPreset.defaultSubtitle) {
      setSubtitle(nextPreset.defaultSubtitle);
    }
  };

  const handleGooglePhotosImported = (imported: RecapPhoto[]) => {
    setPhotos((prev) => {
      const base = isDemoMode ? [] : prev;
      const existingIds = new Set(base.map((p) => p.id));
      const fresh = imported.filter((p) => !existingIds.has(p.id));
      return [...base, ...fresh];
    });
    setIsDemoMode(false);
    showToast(`Imported ${imported.length} photos from Google Photos!`);
  };

  const handleShareAppLink = async () => {
    const shareUrl = window.location.origin;
    const shareText = `Make your own 2026 Photo Recap in 30 seconds — story slides, personality card & downloadable poster ✨`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Recap ’26 — 2026 Photo Year in Review',
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShareLink(true);
      showToast('App link copied — send it to your friends!');
      window.setTimeout(() => setCopiedShareLink(false), 2500);
    } catch {
      showToast(shareUrl);
    }
  };

  const handleSignIn = async (): Promise<User | null> => {
    setAuthNotice(null);
    const result = await signInWithGoogleAccount();
    if (result.user) return result.user;
    if (result.errorMessage || result.needsStandaloneBrowser) {
      setAuthNotice({
        message:
          result.errorMessage ||
          'Sign-in popup was blocked in this preview. Open the app in a full browser tab to sign in.',
        showOpenInBrowser: result.needsStandaloneBrowser,
      });
    }
    return null;
  };

  const handleSaveRecap = async () => {
    if (recapScopePhotos.length === 0) return;
    setSaving(true);
    setAuthNotice(null);

    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        currentUser = await handleSignIn();
        if (!currentUser) {
          setSaving(false);
          return;
        }
      }

      const highlights = await buildHighlightsForSave(recapScopePhotos);
      const saved = await saveUserRecap({
        id: activeRecapId,
        createdAt: activeRecapCreatedAt,
        title,
        subtitle,
        year: 2026,
        theme,
        source: detectSource(recapScopePhotos),
        totalPhotos: stats.totalPhotos,
        totalVideos: stats.totalVideos,
        busiestMonth: stats.busiestMonthName,
        topCamera: stats.topCamera,
        monthCounts: stats.monthCounts,
        highlights,
      });

      setActiveRecapId(saved.id);
      setActiveRecapCreatedAt(saved.createdAt);
      showToast('Saved to your 2026 archive!');
    } catch (err) {
      setAuthNotice({
        message: err instanceof Error ? err.message : 'Could not save your recap.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSavedRecap = (recap: SavedRecap) => {
    setActiveRecapId(recap.id);
    setActiveRecapCreatedAt(recap.createdAt);
    setTitle(recap.title);
    setSubtitle(recap.subtitle);
    setTheme(recap.theme);
    setIsDemoMode(false);
    setSelectedMonth(null);
    setFavoritesOnly(false);
    setOnly2026(false);

    const restored: RecapPhoto[] = recap.highlights
      .filter((h) => Boolean(h.thumbnailDataUrl))
      .map((h) => ({
        id: h.id,
        filename: h.filename,
        kind: h.kind,
        mimeType: h.kind === 'video' ? 'video/mp4' : 'image/jpeg',
        source: recap.source === 'google-photos' ? 'google-photos' : 'local-upload',
        previewUrl: h.thumbnailDataUrl,
        fullUrl: h.thumbnailDataUrl,
        dateIso: h.dateIso,
        monthIndex: h.monthIndex,
        year: 2026,
        width: 800,
        height: 600,
        camera: h.camera,
        caption: h.caption,
        favorite: h.favorite,
      }));

    setPhotos(restored);
    setSavedDrawerOpen(false);
  };

  const handleConfirmDeleteRecap = async () => {
    if (!deleteConfirmRecap) return;
    const target = deleteConfirmRecap;
    setDeleteConfirmRecap(null);
    try {
      await deleteUserRecap(target.id);
      if (activeRecapId === target.id) {
        setActiveRecapId(undefined);
        setActiveRecapCreatedAt(undefined);
      }
      showToast('Deleted saved recap.');
    } catch (err) {
      setAuthNotice({
        message: err instanceof Error ? err.message : 'Could not delete recap.',
      });
    }
  };

  const updatePhoto = (id: string, patch: Partial<RecapPhoto>) => {
    setPhotos((prev) =>
      prev.map((p) => {
        if (patch.isCover) {
          return p.id === id ? { ...p, ...patch, isCover: true } : { ...p, isCover: false };
        }
        return p.id === id ? { ...p, ...patch } : p;
      })
    );
  };

  const cycleReaction = (photo: RecapPhoto) => {
    const currentIdx = REACTION_OPTIONS.indexOf(photo.reaction as Exclude<PhotoReaction, ''>);
    const nextReaction: PhotoReaction =
      currentIdx === -1
        ? REACTION_OPTIONS[0]
        : currentIdx + 1 < REACTION_OPTIONS.length
          ? REACTION_OPTIONS[currentIdx + 1]
          : '';
    updatePhoto(photo.id, { reaction: nextReaction });
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    if (inspectPhotoId === id) setInspectPhotoId(null);
  };

  const cfg = THEME_CONFIG[theme];
  const maxMonthCount = Math.max(1, ...stats.monthCounts);

  return (
    <div
      className={`min-h-screen transition-colors duration-300 ${cfg.bg} ${cfg.text} film-grain`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) {
          void handleLocalFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden multi-file picker */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,.zip,application/zip"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void handleLocalFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Full-window drag overlay */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="rounded-3xl border-2 border-dashed border-[#E8B86D] bg-[#14161F]/90 px-10 py-12 text-center shadow-2xl">
            <Upload className="mx-auto h-12 w-12 text-[#E8B86D]" />
            <p className="font-editorial mt-4 text-4xl text-white">Drop your 2026 photos here</p>
            <p className="mt-1 text-sm text-[#A6A196]">
              Dates & camera details are organized automatically
            </p>
          </div>
        </div>
      )}

      {/* Minimal Header */}
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md ${cfg.border} ${cfg.bg}/85`}>
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => {
              setSelectedMonth(null);
              setFavoritesOnly(false);
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl font-editorial text-xl font-bold text-[#0B0C10]"
              style={{ backgroundColor: cfg.accentHex }}
            >
              26
            </div>
            <div>
              <p className="font-editorial text-xl leading-none">Recap ’26</p>
              <p className={`font-mono-meta text-[10px] uppercase tracking-[0.18em] ${cfg.muted}`}>
                Year in Review
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleShareAppLink()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition hover:bg-current/10 ${cfg.border}`}
            >
              {copiedShareLink ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {copiedShareLink ? 'Copied!' : 'Share App'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSavedDrawerOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition hover:bg-current/10 ${cfg.border}`}
            >
              <FolderHeart className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Saved</span>
              {savedRecaps.length > 0 && (
                <span
                  className="rounded-full px-1.5 py-0.5 font-mono-meta text-[10px] font-bold text-[#0B0C10]"
                  style={{ backgroundColor: cfg.accentHex }}
                >
                  {savedRecaps.length}
                </span>
              )}
            </button>

            {recapScopePhotos.length > 0 && (
              <button
                type="button"
                onClick={() => setStoryOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0B0C10] shadow-sm transition hover:brightness-105"
                style={{ backgroundColor: cfg.accentHex }}
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Play Story</span>
              </button>
            )}

            {authReady && user ? (
              <button
                type="button"
                onClick={() => void signOutGoogleAccount()}
                title={`Signed in as ${user.email || user.displayName} — Click to sign out`}
                className="inline-flex items-center gap-1.5 rounded-full border border-current/15 p-1 pr-2.5 text-xs transition hover:bg-current/10"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Account'}
                    className="h-6 w-6 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-current/15 font-semibold">
                    {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <LogOut className="h-3.5 w-3.5 opacity-70" />
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 py-7 sm:px-6">
        {/* Auth Notice */}
        {authNotice && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{authNotice.message}</span>
            </div>
            <div className="flex items-center gap-2">
              {(authNotice.showOpenInBrowser || isEmbeddedPreview()) && (
                <a
                  href={getStandaloneBrowserUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-[#0B0C10]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open in Browser to Sign In
                </a>
              )}
              <button
                type="button"
                onClick={() => setAuthNotice(null)}
                aria-label="Dismiss"
                className="rounded p-1 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-2xl border border-emerald-500/35 bg-[#14161F]/95 px-4 py-3 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur">
            <BookmarkCheck className="h-4 w-4 text-emerald-400" />
            <span>{toast}</span>
          </div>
        )}

        {photos.length === 0 ? (
          /* ZERO-FRICTION LANDING EXPERIENCE */
          <section className="animate-fade-up mx-auto max-w-3xl space-y-8 py-6 text-center">
            <div className="space-y-4">
              <span
                className="inline-flex items-center gap-2 rounded-full border border-current/15 bg-current/5 px-3.5 py-1 font-mono-meta text-[11px] uppercase tracking-[0.2em]"
              >
                <Sparkles className={`h-3.5 w-3.5 ${cfg.accent}`} />
                Private • Runs in your browser • Ready in 30s
              </span>
              <h1 className="font-editorial text-6xl leading-[0.94] sm:text-7xl">
                Turn your 2026 photos into an interactive story.
              </h1>
              <p className={`mx-auto max-w-xl text-base leading-relaxed ${cfg.muted}`}>
                Drop photos from your phone or laptop—get your 2026 personality card, tap-through
                story slides, and ready-to-post Instagram & LinkedIn cards.
              </p>
            </div>

            {/* ONE BIG, EFFORTLESS ADD ZONE */}
            <div
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
              }}
              className={`group cursor-pointer rounded-3xl border-2 border-dashed p-8 transition hover:border-[#E8B86D] hover:bg-[#E8B86D]/5 sm:p-12 ${cfg.card} ${cfg.border}`}
            >
              <div
                className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl text-[#0B0C10] shadow-lg transition group-hover:scale-105"
                style={{ backgroundColor: cfg.accentHex }}
              >
                {importingLocal ? (
                  <Loader2 className="h-7 w-7 animate-spin" />
                ) : (
                  <ImagePlus className="h-7 w-7" />
                )}
              </div>
              <h2 className="font-editorial mt-5 text-4xl">
                {importingLocal
                  ? `Reading photo dates (${importingLocal.done}/${importingLocal.total})…`
                  : 'Tap or drop your 2026 photos'}
              </h2>
              <p className={`mx-auto mt-2 max-w-md text-sm ${cfg.muted}`}>
                Select 5–50 favorite photos, drop a Google Photos{' '}
                <code className="rounded bg-current/10 px-1.5 py-0.5 text-xs">.zip</code> (no
                unzipping needed!), or paste with{' '}
                <kbd className="rounded bg-current/10 px-1.5 py-0.5 text-xs">Ctrl+V</kbd>.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <span
                  className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-[#0B0C10] shadow-md"
                  style={{ backgroundColor: cfg.accentHex }}
                >
                  <Upload className="h-4 w-4" />
                  Choose Photos
                </span>
              </div>
            </div>

            {/* Instant 1-Click Demo + Google Photos Secondary Row */}
            <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleStartDemo}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold transition hover:bg-current/10 sm:w-auto ${cfg.border}`}
              >
                <Wand2 className={`h-4 w-4 ${cfg.accent}`} />
                <span>Try Interactive Sample 2026 Recap</span>
              </button>

              <GoogleAuthorizeButton
                onClick={() => setPickerOpen(true)}
                label="Import from Google Photos"
                className="w-full sm:w-auto"
              />
            </div>

            {/* Simple 3-Step Visual Hint */}
            <div className="grid gap-3 pt-4 text-left sm:grid-cols-3">
              {[
                {
                  step: '01',
                  heading: 'Add photos in 1 tap',
                  desc: 'Capture dates & cameras sort themselves automatically.',
                },
                {
                  step: '02',
                  heading: 'Pick your 2026 vibe',
                  desc: 'Tag core memories with emojis & discover your 2026 archetype.',
                },
                {
                  step: '03',
                  heading: 'Watch & share',
                  desc: 'Tap through Story Mode & download 9:16 or 1:1 cards.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className={`rounded-2xl border p-4 ${cfg.card} ${cfg.border}`}
                >
                  <span className={`font-mono-meta text-xs font-semibold ${cfg.accent}`}>
                    {item.step}
                  </span>
                  <h3 className="mt-1 text-sm font-semibold">{item.heading}</h3>
                  <p className={`mt-1 text-xs leading-relaxed ${cfg.muted}`}>{item.desc}</p>
                </div>
              ))}
            </div>
          </section>
        ) : (
          /* STREAMLINED INTERACTIVE STUDIO */
          <div className="space-y-6">
            {/* Sample Mode Banner */}
            {isDemoMode && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8B86D]/35 bg-[#E8B86D]/10 px-4 py-3 text-xs sm:text-sm">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 shrink-0 text-[#E8B86D]" />
                  <span>
                    <strong>Interactive Demo Mode:</strong> Explore Story Mode & themes, or add
                    your own 2026 photos to replace these samples.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-xl bg-[#E8B86D] px-3.5 py-1.5 text-xs font-semibold text-[#0B0C10] transition hover:brightness-105"
                >
                  Replace with My Photos
                </button>
              </div>
            )}

            {/* Top Hero Card: Archetype + Title + Play Story CTA */}
            <section className={`rounded-3xl border p-5 sm:p-7 ${cfg.card} ${cfg.border}`}>
              <div className="grid gap-6 md:grid-cols-12 md:items-center">
                <div className="space-y-4 md:col-span-7">
                  {/* Vibe Switcher */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(Object.keys(VIBE_PRESETS) as RecapVibe[]).map((v) => {
                      const preset = VIBE_PRESETS[v];
                      const active = vibe === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() => handleSelectVibe(v)}
                          className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition ${
                            active
                              ? 'border-transparent text-[#0B0C10]'
                              : 'border-current/15 opacity-75 hover:opacity-100'
                          }`}
                          style={active ? { backgroundColor: cfg.accentHex } : undefined}
                        >
                          <span>{preset.emoji}</span>
                          <span>{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Editable Title & Subtitle */}
                  <div>
                    <input
                      type="text"
                      value={title}
                      maxLength={120}
                      onChange={(e) => setTitle(e.target.value)}
                      aria-label="Recap title"
                      className="font-editorial w-full bg-transparent text-4xl leading-tight outline-none placeholder:opacity-40 sm:text-5xl"
                      placeholder="Give your 2026 a title…"
                    />
                    <input
                      type="text"
                      value={subtitle}
                      maxLength={280}
                      onChange={(e) => setSubtitle(e.target.value)}
                      aria-label="Recap subtitle"
                      className={`mt-1 w-full bg-transparent text-sm outline-none placeholder:opacity-40 sm:text-base ${cfg.muted}`}
                      placeholder="One-line reflection on your year…"
                    />
                  </div>

                  {/* Theme Swatches */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className={`font-mono-meta text-[10px] uppercase tracking-wider ${cfg.muted}`}>
                      Theme:
                    </span>
                    {(Object.keys(THEME_CONFIG) as RecapTheme[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTheme(t)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                          theme === t
                            ? 'border-current bg-current/12'
                            : 'border-current/15 opacity-70 hover:opacity-100'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: THEME_CONFIG[t].accentHex }}
                        />
                        <span>{THEME_CONFIG[t].name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live 2026 Archetype Mini-Card */}
                <div className="md:col-span-5">
                  <div className={`rounded-2xl border p-5 ${cfg.bg} ${cfg.border}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className={`font-mono-meta text-[10px] uppercase tracking-[0.2em] ${cfg.accent}`}>
                          2026 Personality
                        </p>
                        <h2 className="font-editorial mt-1 text-3xl leading-tight">
                          {archetype.emoji} {archetype.title}
                        </h2>
                      </div>
                      <span className={`font-mono-meta rounded-full border px-2.5 py-1 text-[10px] ${cfg.border}`}>
                        {stats.totalItems} frames
                      </span>
                    </div>
                    <p className={`mt-2 text-xs leading-relaxed ${cfg.muted}`}>
                      {archetype.tagline}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setStoryOpen(true)}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[#0B0C10] shadow-md transition hover:brightness-105"
                        style={{ backgroundColor: cfg.accentHex }}
                      >
                        <Play className="h-4 w-4 fill-current" />
                        <span>Watch 2026 Story</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Strip */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-current/10 pt-5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-current/15 px-3.5 py-2 text-xs font-semibold transition hover:bg-current/10"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Photos
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-current/15 px-3.5 py-2 text-xs font-medium transition hover:bg-current/10"
                  >
                    Google Photos
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveRecap()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-current/15 px-3.5 py-2 text-xs font-medium transition hover:bg-current/10 disabled:opacity-50"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>{saving ? 'Saving…' : 'Save Recap'}</span>
                  </button>
                </div>

                <RecapPosterExport
                  title={title}
                  subtitle={subtitle}
                  theme={theme}
                  vibe={vibe}
                  photos={recapScopePhotos}
                  stats={stats}
                  compact
                />
              </div>
            </section>

            {/* Compact Interactive Monthly Rhythm Filter */}
            <section className={`rounded-2xl border p-4 ${cfg.card} ${cfg.border}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <span className={`font-mono-meta text-[10px] uppercase tracking-wider ${cfg.muted}`}>
                    Peak: <strong className="text-current">{stats.busiestMonthName}</strong>
                  </span>
                  <span className={`font-mono-meta text-[10px] uppercase tracking-wider ${cfg.muted}`}>
                    Active Days: <strong className="text-current">{stats.activeDays}</strong>
                  </span>
                  <span className={`hidden font-mono-meta text-[10px] uppercase tracking-wider sm:inline ${cfg.muted}`}>
                    Camera: <strong className="text-current">{stats.topCamera}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFavoritesOnly((f) => !f)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      favoritesOnly
                        ? 'border-[#E8B86D] bg-[#E8B86D]/15 text-[#E8B86D]'
                        : 'border-current/15 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <Star className={`h-3 w-3 ${favoritesOnly ? 'fill-current' : ''}`} />
                    Favorites ({photos.filter((p) => p.favorite).length})
                  </button>
                  {hasNon2026 && (
                    <button
                      type="button"
                      onClick={() => setOnly2026((v) => !v)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        only2026
                          ? 'border-[#E8B86D] bg-[#E8B86D]/15 text-[#E8B86D]'
                          : 'border-current/15 opacity-75 hover:opacity-100'
                      }`}
                    >
                      2026 Only
                    </button>
                  )}
                  {selectedMonth !== null && (
                    <button
                      type="button"
                      onClick={() => setSelectedMonth(null)}
                      className={`text-xs font-medium underline ${cfg.accent}`}
                    >
                      All Months
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 grid h-16 grid-cols-12 items-end gap-1.5">
                {stats.monthCounts.map((count, idx) => {
                  const pct = count === 0 ? 12 : Math.max(24, Math.round((count / maxMonthCount) * 100));
                  const isSelected = selectedMonth === idx;
                  return (
                    <button
                      key={MONTH_SHORT[idx]}
                      type="button"
                      onClick={() => setSelectedMonth((prev) => (prev === idx ? null : idx))}
                      title={`${MONTH_NAMES[idx]}: ${count}`}
                      className="flex h-full flex-col items-center justify-end gap-1"
                    >
                      <div
                        className="w-full rounded-t transition-all"
                        style={{
                          height: `${pct}%`,
                          backgroundColor:
                            isSelected || (idx === stats.busiestMonthIndex && count > 0)
                              ? cfg.accentHex
                              : 'currentColor',
                          opacity: isSelected ? 1 : count > 0 ? 0.45 : 0.12,
                        }}
                      />
                      <span
                        className={`font-mono-meta text-[9px] ${
                          isSelected ? cfg.accent : cfg.muted
                        }`}
                      >
                        {MONTH_SHORT[idx]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Interactive Photo Grid with 1-Tap Reactions & Inline Captions */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {displayedPhotos.map((item) => (
                <div
                  key={item.id}
                  className={`group relative flex flex-col overflow-hidden rounded-2xl border transition hover:shadow-xl ${cfg.card} ${cfg.border}`}
                >
                  <button
                    type="button"
                    onClick={() => setInspectPhotoId(item.id)}
                    className="relative aspect-[4/5] w-full overflow-hidden text-left"
                  >
                    {item.kind === 'video' ? (
                      <div className="relative h-full w-full">
                        <video
                          src={item.previewUrl}
                          muted
                          className="h-full w-full object-cover"
                        />
                        <Film className="absolute left-2.5 top-2.5 h-4 w-4 text-white drop-shadow" />
                      </div>
                    ) : (
                      <img
                        src={item.previewUrl}
                        alt={item.caption || item.filename}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2.5 pt-8 text-white">
                      <span className="font-mono-meta text-[10px] text-white/80">
                        {new Date(item.dateIso).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                  </button>

                  {/* Top overlay quick buttons */}
                  <div className="absolute right-2 top-2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updatePhoto(item.id, { favorite: !item.favorite })}
                      aria-label="Star memory"
                      className="rounded-full bg-black/55 p-1.5 text-white backdrop-blur transition hover:bg-black/80"
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          item.favorite ? 'fill-[#E8B86D] text-[#E8B86D]' : ''
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => removePhoto(item.id)}
                      aria-label="Remove photo"
                      className="rounded-full bg-black/55 p-1.5 text-white/80 opacity-0 backdrop-blur transition hover:bg-rose-600 hover:text-white group-hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {item.isCover && (
                    <span className="absolute left-2 top-2 rounded-full bg-[#E8B86D] px-2 py-0.5 font-mono-meta text-[10px] font-semibold uppercase text-[#0B0C10]">
                      Cover
                    </span>
                  )}

                  {/* Inline Caption & 1-Tap Reaction Tag */}
                  <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                    <input
                      type="text"
                      value={item.caption}
                      maxLength={240}
                      onChange={(e) => updatePhoto(item.id, { caption: e.target.value })}
                      placeholder="Add a caption…"
                      aria-label={`Caption for ${item.filename}`}
                      className="w-full bg-transparent text-xs font-medium outline-none placeholder:opacity-45"
                    />
                    <div className="flex items-center justify-between gap-1 pt-1">
                      <button
                        type="button"
                        onClick={() => cycleReaction(item)}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                          item.reaction
                            ? 'border-[#E8B86D]/50 bg-[#E8B86D]/15 text-[#E8B86D]'
                            : 'border-current/15 opacity-60 hover:opacity-100'
                        }`}
                      >
                        {item.reaction || '+ Tag vibe'}
                      </button>
                      {!item.isCover && item.kind === 'photo' && (
                        <button
                          type="button"
                          onClick={() => updatePhoto(item.id, { isCover: true })}
                          className={`text-[10px] opacity-55 transition hover:opacity-100 ${cfg.muted}`}
                        >
                          Set cover
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {/* Quick "+ Add More" Tile right inside grid */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`flex aspect-[4/5] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-5 text-center transition hover:border-[#E8B86D] hover:bg-[#E8B86D]/5 ${cfg.border}`}
              >
                <Plus className={`h-7 w-7 ${cfg.accent}`} />
                <span className="text-xs font-semibold">Add More Photos</span>
                <span className={`text-[11px] ${cfg.muted}`}>Drop, tap, or Ctrl+V</span>
              </button>
            </section>
          </div>
        )}
      </main>

      {/* Slide-Over Saved Recaps Drawer */}
      {savedDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Saved 2026 Recaps"
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSavedDrawerOpen(false);
          }}
        >
          <div className="flex h-full w-full max-w-md flex-col border-l border-white/12 bg-[#14161F] p-6 text-[#F4EFE6] shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono-meta text-[10px] uppercase tracking-[0.2em] text-[#E8B86D]">
                  Personal Archive
                </p>
                <h2 className="font-editorial text-3xl">Saved Recaps</h2>
              </div>
              <button
                type="button"
                onClick={() => setSavedDrawerOpen(false)}
                className="rounded-lg p-2 text-[#A6A196] hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 flex-1 space-y-4 overflow-y-auto">
              {!user ? (
                <div className="rounded-2xl border border-white/10 bg-black/25 p-6 text-center">
                  <FolderHeart className="mx-auto h-9 w-9 text-[#E8B86D]" />
                  <p className="font-editorial mt-3 text-2xl">Sign in to save & reopen recaps</p>
                  <p className="mt-1.5 text-xs text-[#A6A196]">
                    Your saved 2026 highlights stay private to your Google Account.
                  </p>
                  <div className="mt-5 flex justify-center">
                    <GoogleAuthorizeButton
                      onClick={() => void handleSignIn()}
                      label="Sign in with Google"
                    />
                  </div>
                </div>
              ) : savedRecaps.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-black/25 p-6 text-center">
                  <Sparkles className="mx-auto h-8 w-8 text-[#E8B86D]" />
                  <p className="font-editorial mt-3 text-2xl">No saved recaps yet</p>
                  <p className="mt-1 text-xs text-[#A6A196]">
                    Click Save Recap in the studio to keep a snapshot here.
                  </p>
                </div>
              ) : (
                savedRecaps.map((recap) => (
                  <div
                    key={recap.id}
                    className="rounded-2xl border border-white/10 bg-black/25 p-4"
                  >
                    <div className="grid grid-cols-4 gap-1.5 overflow-hidden rounded-xl">
                      {recap.highlights.slice(0, 4).map((h) => (
                        <div key={h.id} className="aspect-square bg-white/5">
                          {h.thumbnailDataUrl ? (
                            <img
                              src={h.thumbnailDataUrl}
                              alt={h.caption || h.filename}
                              className="h-full w-full object-cover"
                            />
                          ) : null}
                        </div>
                      ))}
                    </div>
                    <h3 className="font-editorial mt-3 text-2xl">{recap.title}</h3>
                    <p className="font-mono-meta mt-1 text-[11px] text-[#A6A196]">
                      {recap.totalPhotos} photos • Peak: {recap.busiestMonth}
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleLoadSavedRecap(recap)}
                        className="rounded-lg bg-[#E8B86D] px-3.5 py-1.5 text-xs font-semibold text-[#0B0C10]"
                      >
                        Open Recap
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmRecap(recap)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Photo Inspector Modal */}
      {inspectedPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Inspect photo memory"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectPhotoId(null);
          }}
        >
          <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-white/15 bg-[#14161F] text-[#F4EFE6] shadow-2xl md:grid-cols-12">
            <div className="flex items-center justify-center bg-black md:col-span-7">
              {inspectedPhoto.kind === 'video' ? (
                <video
                  src={inspectedPhoto.fullUrl}
                  controls
                  className="max-h-[68vh] w-full object-contain"
                />
              ) : (
                <img
                  src={inspectedPhoto.fullUrl}
                  alt={inspectedPhoto.caption || inspectedPhoto.filename}
                  className="max-h-[68vh] w-full object-contain"
                />
              )}
            </div>
            <div className="flex flex-col justify-between p-6 md:col-span-5">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono-meta text-[11px] uppercase tracking-wider text-[#E8B86D]">
                      {new Date(inspectedPhoto.dateIso).toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'long',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </p>
                    <p className="mt-0.5 text-xs text-[#A6A196]">{inspectedPhoto.camera}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectPhotoId(null)}
                    className="rounded-lg p-1.5 text-[#A6A196] hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="modal-caption"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#C9C3B8]"
                  >
                    Memory Caption
                  </label>
                  <textarea
                    id="modal-caption"
                    rows={3}
                    maxLength={240}
                    value={inspectedPhoto.caption}
                    onChange={(e) => updatePhoto(inspectedPhoto.id, { caption: e.target.value })}
                    placeholder="What happened in this moment?"
                    className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#0B0C10] p-3 text-sm text-white placeholder:text-white/30 focus:border-[#E8B86D] focus:outline-none"
                  />
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#C9C3B8]">
                    Moment Tag
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {REACTION_OPTIONS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          updatePhoto(inspectedPhoto.id, {
                            reaction: inspectedPhoto.reaction === tag ? '' : tag,
                          })
                        }
                        className={`rounded-full border px-3 py-1 text-xs font-medium ${
                          inspectedPhoto.reaction === tag
                            ? 'border-[#E8B86D] bg-[#E8B86D]/20 text-[#E8B86D]'
                            : 'border-white/15 text-[#C9C3B8] hover:bg-white/5'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => removePhoto(inspectedPhoto.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs text-rose-400 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
                <button
                  type="button"
                  onClick={() => setInspectPhotoId(null)}
                  className="rounded-xl bg-[#E8B86D] px-4 py-2 text-xs font-semibold text-[#0B0C10]"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Saved Recap Confirmation Dialog */}
      {deleteConfirmRecap && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-recap-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/12 bg-[#14161F] p-6 text-[#F4EFE6] shadow-2xl">
            <h2 id="delete-recap-title" className="font-editorial text-3xl">
              Delete saved recap?
            </h2>
            <p className="mt-2 text-sm text-[#C9C3B8]">
              This will permanently remove <strong>{deleteConfirmRecap.title}</strong> (1 saved
              recap) from your archive.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteConfirmRecap(null)}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs font-medium text-[#C9C3B8] hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteRecap()}
                className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-600"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Google Photos Picker Modal */}
      <PhotosPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPhotosImported={handleGooglePhotosImported}
      />

      {/* Interactive Tap & Swipe Story Mode */}
      <StoryDeck
        open={storyOpen}
        onClose={() => setStoryOpen(false)}
        title={title}
        subtitle={subtitle}
        theme={theme}
        vibe={vibe}
        onThemeChange={setTheme}
        photos={recapScopePhotos}
        stats={stats}
        onShareLink={() => void handleShareAppLink()}
        copiedShareLink={copiedShareLink}
      />
    </div>
  );
}

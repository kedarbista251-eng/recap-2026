import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FolderArchive,
  ImagePlus,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import {
  isValidClientId,
  resolveClientId,
  revokeAccessToken,
} from '../services/googleAuth';
import {
  createPickerSession,
  deletePickerSession,
  getPickerSession,
  listAllPickedMediaItems,
  parseDurationMs,
  type PickerSession,
} from '../services/photosPicker';
import { hydratePickedMediaItems, parseLocalFiles } from '../services/photoAnalysis';
import type { RecapPhoto } from '../types';
import { GoogleAuthorizeButton } from './GoogleAuthorizeButton';

interface PhotosPickerModalProps {
  open: boolean;
  onClose: () => void;
  onPhotosImported: (photos: RecapPhoto[]) => void;
}

type ModalStage = 'idle' | 'creating' | 'picking' | 'importing' | 'done';

export function PhotosPickerModal({
  open,
  onClose,
  onPhotosImported,
}: PhotosPickerModalProps) {
  const [stage, setStage] = useState<ModalStage>('idle');
  const [session, setSession] = useState<PickerSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [isDraggingZip, setIsDraggingZip] = useState(false);

  const pollTimerRef = useRef<number | null>(null);
  const activeSessionRef = useRef<string | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);

  const hasDirectPickerConfigured = isValidClientId(resolveClientId());

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  if (!open) return null;

  const stopPolling = () => {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const handleClose = () => {
    stopPolling();
    if (activeSessionRef.current) {
      void deletePickerSession(activeSessionRef.current);
      activeSessionRef.current = null;
    }
    setStage('idle');
    setSession(null);
    setError(null);
    onClose();
  };

  const handleImportFilesOrZip = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    setError(null);
    setStage('importing');
    setProgress({ done: 0, total: list.length });
    try {
      const parsed = await parseLocalFiles(list, (done, total) => {
        setProgress({ done, total });
      });
      if (parsed.length === 0) {
        setError('No supported photos or videos were found in that file.');
        setStage('idle');
        return;
      }
      setStage('done');
      onPhotosImported(parsed);
      window.setTimeout(() => {
        setStage('idle');
        onClose();
      }, 450);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unpack those photos.');
      setStage('idle');
    }
  };

  const startDirectPickerFlow = async () => {
    setError(null);
    setStage('creating');
    try {
      const created = await createPickerSession(200);
      setSession(created);
      activeSessionRef.current = created.id;
      setStage('picking');

      window.open(created.pickerUri, '_blank', 'noopener,noreferrer');

      const pollInterval = parseDurationMs(created.pollingConfig?.pollInterval, 3000);

      const poll = async () => {
        if (!activeSessionRef.current || activeSessionRef.current !== created.id) return;
        try {
          const updated = await getPickerSession(created.id);
          if (updated.mediaItemsSet) {
            stopPolling();
            setStage('importing');
            const picked = await listAllPickedMediaItems(created.id);
            if (picked.length === 0) {
              setError('No photos were selected in Google Photos. Try picking again.');
              setStage('idle');
              void deletePickerSession(created.id);
              activeSessionRef.current = null;
              return;
            }
            setProgress({ done: 0, total: picked.length });
            const hydrated = await hydratePickedMediaItems(picked, (done, total) => {
              setProgress({ done, total });
            });
            void deletePickerSession(created.id);
            activeSessionRef.current = null;
            if (hydrated.length === 0) {
              setError('Selected items could not be loaded. Please try again.');
              setStage('idle');
              return;
            }
            setStage('done');
            onPhotosImported(hydrated);
            window.setTimeout(() => {
              setStage('idle');
              setSession(null);
              onClose();
            }, 450);
            return;
          }
          const nextWait = parseDurationMs(updated.pollingConfig?.pollInterval, pollInterval);
          pollTimerRef.current = window.setTimeout(poll, nextWait);
        } catch (err) {
          stopPolling();
          setError(
            err instanceof Error ? err.message : 'Failed while checking Google Photos selection.'
          );
          setStage('idle');
        }
      };

      pollTimerRef.current = window.setTimeout(poll, pollInterval);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Google Photos Picker.');
      setStage('idle');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="photos-import-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <input
        ref={zipInputRef}
        type="file"
        multiple
        accept=".zip,application/zip,image/*,video/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void handleImportFilesOrZip(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="w-full max-w-lg rounded-3xl border border-white/12 bg-[#14161F] p-6 text-[#F4EFE6] shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono-meta text-xs uppercase tracking-[0.2em] text-[#E8B86D]">
              Google Photos Import
            </p>
            <h2 id="photos-import-title" className="font-editorial mt-1 text-3xl text-[#F4EFE6]">
              Bring in your 2026 photos
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="rounded-lg p-2 text-[#A6A196] transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-sm text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div className="space-y-1">
              <p>{error}</p>
              {error.includes('401') && (
                <button
                  type="button"
                  onClick={() => {
                    revokeAccessToken();
                    setError(null);
                  }}
                  className="text-xs font-semibold text-rose-100 underline underline-offset-2"
                >
                  Clear expired session & try again
                </button>
              )}
            </div>
          </div>
        )}

        <div className="mt-5">
          {stage === 'idle' && (
            <div className="space-y-4">
              {/* If server-side OAuth Client ID is pre-configured, show 1-click direct picker */}
              {hasDirectPickerConfigured && (
                <div className="rounded-2xl border border-[#E8B86D]/30 bg-[#E8B86D]/8 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#E8B86D]">
                    1-Click Direct Picker
                  </p>
                  <p className="mt-1 text-xs text-[#C9C3B8]">
                    Select photos directly from your Google Photos library.
                  </p>
                  <div className="mt-3">
                    <GoogleAuthorizeButton
                      onClick={() => void startDirectPickerFlow()}
                      label="Pick Directly from Google Photos"
                      className="w-full"
                    />
                  </div>
                </div>
              )}

              {/* Zero-Setup 2-Step Google Photos .zip Flow (works for everyone!) */}
              <div className="space-y-3 rounded-2xl border border-white/10 bg-black/25 p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8B86D] font-mono-meta text-xs font-bold text-[#0B0C10]">
                    1
                  </span>
                  <div className="flex-1 space-y-2">
                    <p className="text-sm font-semibold text-white">
                      Grab your 2026 favorites from Google Photos
                    </p>
                    <p className="text-xs leading-relaxed text-[#A6A196]">
                      Open your 2026 photos, select the ones you love, and hit{' '}
                      <strong className="text-[#F4EFE6]">Download</strong> (shortcut{' '}
                      <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[11px]">Shift+D</kbd>
                      ). Google Photos saves them as a single <code className="text-[#E8B86D]">.zip</code>.
                    </p>
                    <a
                      href="https://photos.google.com/search/2026"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-[#E8B86D]" />
                      Open My 2026 Google Photos
                    </a>
                  </div>
                </div>

                <div className="border-t border-white/10 pt-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8B86D] font-mono-meta text-xs font-bold text-[#0B0C10]">
                      2
                    </span>
                    <div className="flex-1 space-y-2.5">
                      <p className="text-sm font-semibold text-white">
                        Drop the <code className="text-[#E8B86D]">.zip</code> right here — no unzipping needed
                      </p>
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDraggingZip(true);
                        }}
                        onDragLeave={() => setIsDraggingZip(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingZip(false);
                          if (e.dataTransfer.files?.length) {
                            void handleImportFilesOrZip(e.dataTransfer.files);
                          }
                        }}
                        onClick={() => zipInputRef.current?.click()}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') zipInputRef.current?.click();
                        }}
                        className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition ${
                          isDraggingZip
                            ? 'border-[#E8B86D] bg-[#E8B86D]/15'
                            : 'border-white/15 bg-black/20 hover:border-[#E8B86D]/60'
                        }`}
                      >
                        <FolderArchive className="mx-auto h-7 w-7 text-[#E8B86D]" />
                        <p className="mt-2 text-xs font-semibold text-white">
                          Drop Google Photos <span className="text-[#E8B86D]">.zip</span> or select photos
                        </p>
                        <p className="mt-1 text-[11px] text-[#A6A196]">
                          Unpacks in your browser • Reads EXIF & Takeout dates privately
                        </p>
                        <span className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#E8B86D] px-3.5 py-1.5 text-xs font-semibold text-[#0B0C10]">
                          <Upload className="h-3.5 w-3.5" />
                          Choose .zip or Photos
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <p className="text-center text-[11px] text-[#A6A196]">
                On a phone? You can also tap <strong>Choose Photos</strong> on the main screen to
                pick straight from your camera roll or Google Photos app.
              </p>
            </div>
          )}

          {stage === 'creating' && (
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/25 p-5">
              <Loader2 className="h-5 w-5 animate-spin text-[#E8B86D]" />
              <div>
                <p className="text-sm font-medium text-white">Starting Google Photos Picker…</p>
                <p className="text-xs text-[#A6A196]">
                  Approve Google Photos access in the popup window.
                </p>
              </div>
            </div>
          )}

          {stage === 'picking' && session && (
            <div className="space-y-4 rounded-xl border border-[#E8B86D]/30 bg-[#E8B86D]/5 p-5">
              <div className="flex items-center gap-3">
                <Loader2 className="h-5 w-5 animate-spin text-[#E8B86D]" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    Waiting for your Google Photos selection…
                  </p>
                  <p className="text-xs text-[#C9C3B8]">
                    Select your 2026 photos in Google Photos and click Done.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={session.pickerUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#E8B86D] px-4 py-2 text-xs font-semibold text-[#0B0C10]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Re-open Google Photos Picker
                </a>
                <button
                  type="button"
                  onClick={handleClose}
                  className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#C9C3B8] hover:bg-white/5 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {stage === 'importing' && (
            <div className="space-y-3 rounded-xl border border-white/10 bg-black/25 p-5">
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-2 font-medium text-white">
                  <ImagePlus className="h-4 w-4 text-[#E8B86D]" />
                  Unpacking your 2026 memories…
                </span>
                <span className="font-mono-meta text-xs text-[#E8B86D]">
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#E8B86D] transition-all duration-300"
                  style={{
                    width: `${
                      progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 15
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {stage === 'done' && (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-emerald-200">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <p className="text-sm font-medium">Photos added to your 2026 Recap!</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

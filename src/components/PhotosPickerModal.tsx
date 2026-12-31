import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Loader2,
  Settings,
  X,
} from 'lucide-react';
import {
  isValidClientId,
  resolveClientId,
  revokeAccessToken,
  setRuntimeClientId,
} from '../services/googleAuth';
import {
  createPickerSession,
  deletePickerSession,
  getPickerSession,
  listAllPickedMediaItems,
  parseDurationMs,
  type PickerSession,
} from '../services/photosPicker';
import { hydratePickedMediaItems } from '../services/photoAnalysis';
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
  const [showSettings, setShowSettings] = useState(false);
  const [clientIdInput, setClientIdInput] = useState(() => resolveClientId());
  const pollTimerRef = useRef<number | null>(null);
  const activeSessionRef = useRef<string | null>(null);

  const hasClientId = isValidClientId(resolveClientId());

  useEffect(() => {
    if (open) {
      const current = resolveClientId();
      setClientIdInput(current);
      setShowSettings(!isValidClientId(current));
    }
    return () => {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [open]);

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

  const handleSaveClientId = () => {
    const trimmed = clientIdInput.trim();
    if (!isValidClientId(trimmed)) {
      setError('Please enter a valid OAuth 2.0 Web Client ID ending in .apps.googleusercontent.com');
      return;
    }
    setRuntimeClientId(trimmed);
    setError(null);
    setShowSettings(false);
  };

  const startPickerFlow = async () => {
    setError(null);
    setStage('creating');
    try {
      const created = await createPickerSession(200);
      setSession(created);
      activeSessionRef.current = created.id;
      setStage('picking');

      // Open the official Google Photos Picker in a new window/tab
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
              setError('Selected items could not be downloaded. Please try again.');
              setStage('idle');
              return;
            }
            setStage('done');
            onPhotosImported(hydrated);
            window.setTimeout(() => {
              setStage('idle');
              setSession(null);
              onClose();
            }, 600);
            return;
          }
          const nextWait = parseDurationMs(updated.pollingConfig?.pollInterval, pollInterval);
          pollTimerRef.current = window.setTimeout(poll, nextWait);
        } catch (err) {
          stopPolling();
          setError(err instanceof Error ? err.message : 'Failed while checking Google Photos selection.');
          setStage('idle');
        }
      };

      pollTimerRef.current = window.setTimeout(poll, pollInterval);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Google Photos Picker.');
      setStage('idle');
    }
  };

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="photos-picker-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-2xl border border-white/12 bg-[#14161F] p-6 text-[#F4EFE6] shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono-meta text-xs uppercase tracking-[0.2em] text-[#E8B86D]">
              Google Photos Picker
            </p>
            <h2 id="photos-picker-title" className="font-editorial mt-1 text-3xl text-[#F4EFE6]">
              Choose your 2026 moments
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowSettings((s) => !s)}
              title="OAuth Client Settings"
              className="rounded-lg p-2 text-[#A6A196] transition hover:bg-white/10 hover:text-white"
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close modal"
              className="rounded-lg p-2 text-[#A6A196] transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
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

        {showSettings ? (
          <div className="mt-5 space-y-4 rounded-xl border border-white/10 bg-black/30 p-4">
            <div className="space-y-1.5">
              <label
                htmlFor="oauth-client-id"
                className="block text-xs font-semibold uppercase tracking-wider text-[#E8B86D]"
              >
                Google OAuth 2.0 Web Client ID
              </label>
              <input
                id="oauth-client-id"
                type="text"
                value={clientIdInput}
                onChange={(e) => setClientIdInput(e.target.value)}
                placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                className="w-full rounded-lg border border-white/15 bg-[#0B0C10] px-3 py-2.5 font-mono-meta text-xs text-white placeholder:text-white/30 focus:border-[#E8B86D] focus:outline-none"
              />
              <p className="text-xs leading-relaxed text-[#A6A196]">
                Ensure the Google Photos Picker API is enabled for your OAuth client and add{' '}
                <code className="rounded bg-white/10 px-1.5 py-0.5 text-[#F4EFE6]">
                  {currentOrigin}
                </code>{' '}
                to its Authorized JavaScript Origins.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              {hasClientId && (
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="rounded-lg px-3 py-2 text-xs font-medium text-[#A6A196] hover:text-white"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveClientId}
                className="rounded-lg bg-[#E8B86D] px-4 py-2 text-xs font-semibold text-[#0B0C10] transition hover:bg-[#f0c784]"
              >
                Use Client ID
              </button>
            </div>
          </div>
        ) : null}

        <div className="mt-5">
          {stage === 'idle' && (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-[#C9C3B8]">
                Sign in with your Google Account to open Google Photos, select your favorite 2026
                photos and videos, and bring them straight into your interactive recap. You choose
                exactly which photos to share.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <GoogleAuthorizeButton
                  onClick={startPickerFlow}
                  disabled={!hasClientId}
                  label="Select Photos in Google Photos"
                  className="w-full sm:w-auto"
                />
                {!hasClientId && (
                  <span className="text-xs text-[#E8B86D]">
                    Enter your Web Client ID above to connect
                  </span>
                )}
              </div>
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
                    Select your 2026 photos in Google Photos and click Done. This window updates
                    automatically.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={session.pickerUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#E8B86D] px-4 py-2 text-xs font-semibold text-[#0B0C10] transition hover:bg-[#f0c784]"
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
                  Loading your picked 2026 photos…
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
              <p className="text-sm font-medium">Photos imported into your 2026 Recap!</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

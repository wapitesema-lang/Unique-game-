import { useState } from 'react';
import { Check, Copy, ExternalLink, MonitorDown, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
  mode?: 'pc' | 'phone';
  targetPath?: string;
  appStyle?: 'default' | 'cards';
  appLabel?: string;
}

export function PWAInstallButton({
  variant = 'compact',
  mode = 'pc',
  targetPath = '/',
  appStyle = 'default',
  appLabel,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Already running inside the installed standalone PC/mobile app window
  if (isInstalled) {
    return null;
  }

  const isPhoneMode = mode === 'phone';
  const isCardsStyle = appStyle === 'cards';
  const displayAppName = appLabel || (isCardsStyle ? 'Sky1 cards' : isPhoneMode ? 'SKY1 Manager' : 'SKY1');
  const routeHint = targetPath.split('?')[0] || (isCardsStyle ? '/cards' : '/manager');
  const targetUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${targetPath}` : targetPath;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const IconComponent = isPhoneMode ? Smartphone : MonitorDown;

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title={
          isPhoneMode
            ? `Install ${displayAppName} as a Mobile Phone App`
            : 'Install SKY1 as a PC Desktop App'
        }
        className={
          variant === 'card'
            ? isPhoneMode
              ? 'w-full min-h-[44px] px-4 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer'
              : 'w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer'
            : isCardsStyle
              ? 'min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#74c938] hover:bg-[#65b52e] text-[#111111] text-xs font-extrabold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs'
              : isPhoneMode
                ? 'min-h-[36px] px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#2563eb] text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
                : 'min-h-[34px] px-2.5 py-1 rounded-lg bg-[#0b0d13] hover:bg-slate-800 text-[#fde047] text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <IconComponent className="w-3.5 h-3.5 shrink-0" />
        <span>
          {variant === 'card'
            ? isPhoneMode
              ? `Install ${displayAppName} Phone App`
              : 'Install PC Desktop App'
            : isCardsStyle
              ? 'Install App'
              : isPhoneMode
                ? 'Phone App'
                : 'PC App'}
        </span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white text-slate-900 border border-slate-200 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isCardsStyle
                      ? 'bg-[#1c1c1c] text-[#74c938]'
                      : isPhoneMode
                        ? 'bg-[#2563eb] text-white'
                        : 'bg-[#0b0d13] text-[#fde047]'
                  }`}
                >
                  <IconComponent className="w-5 h-5" />
                </div>
                <h2 id="pwa-install-title" className="font-display text-lg font-bold text-slate-900">
                  {isPhoneMode ? `Install ${displayAppName} Phone App` : 'Install SKY1 PC App'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isPhoneMode ? (
              <div className="text-sm text-slate-600 space-y-3">
                {isInIframe && (
                  <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-medium text-amber-800">
                    Open the {displayAppName} link directly in your phone browser first to install the app icon.
                  </p>
                )}
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                  <p className="text-xs font-bold text-slate-900">Android (Chrome)</p>
                  <p className="text-xs text-slate-600">
                    1. Open <span className="font-mono-num font-semibold">{routeHint}</span> in Google Chrome.
                  </p>
                  <p className="text-xs text-slate-600">
                    2. Tap menu <span className="font-mono-num font-bold">⋮</span> →{' '}
                    <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                  <p className="text-xs font-bold text-slate-900">iPhone / iPad (Safari)</p>
                  <p className="text-xs text-slate-600">
                    1. Open <span className="font-mono-num font-semibold">{routeHint}</span> in Safari.
                  </p>
                  <p className="text-xs text-slate-600">
                    2. Tap <strong>Share</strong> → <strong>Add to Home Screen</strong> → <strong>Add</strong>.
                  </p>
                </div>
                <p className="text-xs text-slate-500">
                  Installs as a separate <strong>{displayAppName}</strong> app icon on your phone Home Screen, completely separate from the game.
                </p>
              </div>
            ) : isIOS ? (
              <div className="text-sm text-slate-600 space-y-2">
                <p>1. Tap the <strong>Share</strong> button in Safari.</p>
                <p>2. Scroll down and choose <strong>Add to Home Screen</strong>.</p>
              </div>
            ) : (
              <div className="text-sm text-slate-600 space-y-2.5">
                {isInIframe && (
                  <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-medium text-amber-800">
                    Open SKY1 in its own browser tab first so Windows/Mac shows the one-click desktop install icon.
                  </p>
                )}
                <p>
                  1. Open SKY1 in <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> on your PC.
                </p>
                <p>
                  2. Click the <strong>Install SKY1</strong> icon on the right side of the address bar (or menu <span className="font-mono-num font-semibold">⋮ → Cast, save, and share → Install SKY1</span>).
                </p>
                <p className="text-xs text-slate-500">
                  It adds a SKY1 icon to your Windows Desktop &amp; Start Menu and runs in its own full-screen desktop window without browser bars.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
              {isInIframe && (
                <a
                  href={targetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3.5 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Full Tab</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="min-h-[38px] px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUrl ? 'Copied Link' : isPhoneMode ? 'Copy Phone Link' : 'Copy Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[38px] px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

import { useEffect, useState } from 'react';
import { Check, Copy, FileDown, MessageCircle, Send, Share2, X } from 'lucide-react';
import QRCode from 'qrcode';
import { CartelaCard } from '../types/bingo';
import { shareOrDownloadStandaloneCardsApp } from '../utils/standaloneCardsApp';

interface ShareCardsAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  brandName: string;
  username?: string;
  cartelas: CartelaCard[];
}

export function ShareCardsAppModal({
  isOpen,
  onClose,
  brandName,
  username,
  cartelas,
}: ShareCardsAppModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [sharingFile, setSharingFile] = useState(false);

  const safeBrand = (brandName || 'Sky1').trim();
  const appTitle = `${safeBrand} cards`;
  const cardsPath = username
    ? `/cards?u=${encodeURIComponent(username.trim().toLowerCase())}`
    : '/cards';
  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${cardsPath}` : cardsPath;
  const shareMessage = `${appTitle} — Open on your phone and tap Install App to add it to your Home Screen:`;

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: '#111111',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [isOpen, shareUrl]);

  useEffect(() => {
    if (!isOpen) {
      setCopied(false);
      setFeedback(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const showTempFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3200);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showTempFeedback('Link copied — paste it in Telegram, WhatsApp, or SMS.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showTempFeedback('Select and copy the link above.');
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) {
      await handleCopy();
      return;
    }
    try {
      await navigator.share({
        title: appTitle,
        text: shareMessage,
        url: shareUrl,
      });
      showTempFeedback('Shared successfully.');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      await handleCopy();
    }
  };

  const handleShareOfflineFile = async () => {
    setSharingFile(true);
    try {
      const result = await shareOrDownloadStandaloneCardsApp({
        brandName: safeBrand,
        username,
        cartelas,
      });
      if (result.mode === 'shared') {
        showTempFeedback(`Shared offline file ${result.filename}.`);
      } else if (result.mode === 'downloaded') {
        showTempFeedback(
          `Downloaded ${result.filename} — send this file via Telegram, WhatsApp, or Bluetooth.`
        );
      }
    } finally {
      setSharingFile(false);
    }
  };

  const telegramHref = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareMessage)}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareMessage}\n${shareUrl}`)}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-cards-title"
      className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm bg-white text-slate-900 rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/cards-icon.svg"
              alt={appTitle}
              className="w-9 h-9 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <h2
                id="share-cards-title"
                className="font-display text-base font-extrabold text-slate-900 truncate"
              >
                Share {appTitle}
              </h2>
              <p className="text-[11px] font-medium text-slate-500 truncate">
                {cartelas.length} saved cards ready to share
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Local scannable QR code */}
        <div className="flex flex-col items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR code for ${appTitle}`}
              className="w-44 h-44 rounded-lg bg-white border border-slate-200 p-1"
            />
          ) : (
            <div className="w-44 h-44 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-xs text-slate-400">
              Generating QR...
            </div>
          )}
          <p className="text-[11px] font-semibold text-slate-600 text-center">
            Scan with any phone camera to open &amp; install {appTitle}
          </p>
        </div>

        {/* Direct copyable link */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={shareUrl}
            aria-label="Shareable mobile app link"
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-slate-300 bg-slate-50 text-xs font-mono-num text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-10 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#74c938]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        {/* Primary native share + messaging quick buttons */}
        <div className="grid grid-cols-2 gap-2">
          <a
            href={telegramHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-3 rounded-xl bg-[#229ED9] hover:bg-[#1d8ec4] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Telegram</span>
          </a>
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-3 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </a>
        </div>

        <div className="flex flex-col gap-2">
          {canNativeShare && (
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="w-full min-h-[42px] px-4 rounded-xl bg-[#1c1c1c] hover:bg-[#2e2e2e] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[#74c938]" />
              <span>Share Link to Other Apps</span>
            </button>
          )}

          <button
            type="button"
            disabled={sharingFile || cartelas.length === 0}
            onClick={() => void handleShareOfflineFile()}
            className="w-full min-h-[42px] px-4 rounded-xl bg-blue-50 hover:bg-blue-100 disabled:opacity-50 border border-blue-200 text-blue-800 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>
              {sharingFile ? 'Preparing File...' : 'Share Offline App File (.html)'}
            </span>
          </button>
        </div>

        {feedback && (
          <p
            role="status"
            className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800 text-center"
          >
            {feedback}
          </p>
        )}

        <p className="text-[11px] leading-relaxed text-slate-500 text-center">
          Anyone who receives the link can open it on Chrome or Safari and tap{' '}
          <strong className="text-slate-700">Install App</strong> to add{' '}
          <strong className="text-slate-700">{appTitle}</strong> to their phone Home Screen.
        </p>
      </div>
    </div>
  );
}

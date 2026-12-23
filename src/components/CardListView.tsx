import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, FileDown, RefreshCw, Share2, Smartphone, Trash2, WifiOff, X } from 'lucide-react';
import { CartelaCard, MenuOptionId } from '../types/bingo';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { downloadStandaloneCardsApp } from '../utils/standaloneCardsApp';
import { ShareCardsAppModal } from './ShareCardsAppModal';

interface CardListViewProps {
  cartelas: CartelaCard[];
  brandName: string;
  username?: string;
  onDeleteCard: (
    id: string
  ) => Promise<{ ok: boolean; syncedToServer?: boolean; error?: string }>;
  onSyncCards?: () => void;
  isSyncing?: boolean;
  onNavigate: (tab: MenuOptionId) => void;
}

const LETTERS = ['B', 'I', 'N', 'G', 'O'] as const;

export function CardListView({
  cartelas,
  brandName,
  username,
  onDeleteCard,
  onSyncCards,
  isSyncing = false,
  onNavigate,
}: CardListViewProps) {
  const { isInstallable, isInstalled, isInIframe, install } = usePWAInstall();
  const [selectedCard, setSelectedCard] = useState<CartelaCard | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [apkNotice, setApkNotice] = useState<string | null>(null);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isInstallOpen, setIsInstallOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const savedCards = useMemo(
    () => [...cartelas].sort((a, b) => a.cardNumber - b.cardNumber),
    [cartelas]
  );

  const handleDownloadOfflineFile = () => {
    const filename = downloadStandaloneCardsApp({
      brandName,
      username,
      cartelas: savedCards,
    });
    setApkNotice(`Downloaded ${filename} (${savedCards.length} cards) — open it offline anytime.`);
    window.setTimeout(() => setApkNotice(null), 3600);
  };

  const handleDownloadClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setApkNotice(`${brandName} app installed on your device.`);
        window.setTimeout(() => setApkNotice(null), 3600);
      }
      return;
    }
    setIsInstallOpen(true);
  };

  const cardsAppHref = username
    ? `/cards?u=${encodeURIComponent(username.toLowerCase())}`
    : '/cards';

  return (
    <section className="bg-white text-slate-900 rounded-xl border border-slate-200 p-5 sm:p-7 min-h-[75vh] shadow-sm space-y-4">
      {apkNotice && (
        <div
          role="status"
          className="fixed top-[72px] right-4 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-lg shadow-xl flex items-center gap-2 text-xs sm:text-sm font-semibold"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{apkNotice}</span>
        </div>
      )}

      {/* Title matching screenshot */}
      <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
        Cartela List for {brandName}
      </h1>

      {!isOnline && (
        <div
          role="status"
          className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-semibold text-amber-800 flex items-center gap-2"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            Offline mode — showing {savedCards.length} saved cards from device storage. Any changes will sync automatically when you reconnect.
          </span>
        </div>
      )}

      {/* 3 Action Buttons matching screenshot: New Game, Add Cartela, Download APK */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('play-bingo')}
          className="min-h-[34px] px-3.5 py-1.5 rounded bg-[#22c55e] hover:bg-[#16a34a] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          New Game
        </button>

        <button
          type="button"
          onClick={() => onNavigate('add-card')}
          className="min-h-[34px] px-3.5 py-1.5 rounded bg-[#22c55e] hover:bg-[#16a34a] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Add Cartela
        </button>

        <button
          type="button"
          onClick={() => void handleDownloadClick()}
          className="min-h-[34px] px-3.5 py-1.5 rounded bg-[#3b82f6] hover:bg-[#2563eb] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download</span>
        </button>

        <a
          href={cardsAppHref}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[34px] px-3.5 py-1.5 rounded bg-[#1c1c1c] hover:bg-[#333333] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#74c938]" />
          <span>Phone App ({brandName} cards)</span>
        </a>

        <button
          type="button"
          onClick={() => setIsShareOpen(true)}
          className="min-h-[34px] px-3.5 py-1.5 rounded bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Share App</span>
        </button>

        {onSyncCards && (
          <button
            type="button"
            onClick={onSyncCards}
            disabled={isSyncing}
            className="min-h-[34px] px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Syncing...' : 'Sync'}</span>
          </button>
        )}
      </div>

      {/* Saved Cartelas Grid (ONLY saved cards appear; unsaved cards never appear) */}
      {savedCards.length === 0 ? (
        <div className="pt-4">
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center space-y-2.5">
            <p className="text-sm font-medium text-slate-600">
              No saved cartelas yet. Only cards saved in Add Cartela will appear here.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('add-card')}
              className="min-h-[36px] px-4 py-1.5 rounded bg-[#22c55e] hover:bg-[#16a34a] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Add Cartela
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2.5 pt-1">
          {savedCards.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                setDeleteError(null);
                setSelectedCard(card);
              }}
              className="min-w-[54px] h-9 px-3 rounded-[4px] bg-[#3b82f6] hover:bg-[#2563eb] text-white font-mono-num text-sm font-bold flex items-center justify-center shadow-xs transition-colors cursor-pointer"
            >
              {card.cardNumber}
            </button>
          ))}
        </div>
      )}

      {/* Inspect / Delete Saved Cartela Modal */}
      {selectedCard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="card-preview-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm bg-white text-slate-900 rounded-xl border border-slate-200 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2
                id="card-preview-title"
                className="font-display text-lg font-extrabold text-slate-900"
              >
                Cartela #{selectedCard.cardNumber}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedCard(null)}
                aria-label="Close card preview"
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {LETTERS.map((letter) => (
                <div
                  key={letter}
                  className="h-8 rounded bg-[#3b82f6] text-white font-display font-bold text-xs flex items-center justify-center"
                >
                  {letter}
                </div>
              ))}
              {Array.from({ length: 5 }, (_, rowIdx) =>
                Array.from({ length: 5 }, (_, colIdx) => {
                  const num = selectedCard.columns[colIdx][rowIdx];
                  const isFree = colIdx === 2 && rowIdx === 2;
                  return (
                    <div
                      key={`${colIdx}-${rowIdx}`}
                      className={`h-9 rounded font-mono-num text-xs font-bold flex items-center justify-center ${
                        isFree
                          ? 'bg-emerald-500 text-white'
                          : 'bg-slate-100 text-slate-800 border border-slate-200'
                      }`}
                    >
                      {isFree ? 'FREE' : num}
                    </div>
                  );
                })
              )}
            </div>

            {deleteError && (
              <p
                role="alert"
                className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
              >
                {deleteError}
              </p>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isDeleting}
                onClick={async () => {
                  const target = selectedCard;
                  setDeleteError(null);
                  setIsDeleting(true);
                  try {
                    const result = await onDeleteCard(target.id);
                    if (!result.ok) {
                      setDeleteError(result.error || 'Failed to delete card.');
                      return;
                    }
                    setSelectedCard(null);
                    setApkNotice(
                      result.syncedToServer
                        ? `Cartela #${target.cardNumber} deleted across all devices.`
                        : `Cartela #${target.cardNumber} deleted locally (will sync when online).`
                    );
                    window.setTimeout(() => setApkNotice(null), 2600);
                  } finally {
                    setIsDeleting(false);
                  }
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 disabled:opacity-60 text-red-600 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeleting ? 'Deleting...' : 'Delete Card'}</span>
              </button>

              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setSelectedCard(null)}
                className="min-h-[38px] px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {isInstallOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-cards-title"
          className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm bg-white text-slate-900 rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/cards-icon.svg"
                  alt={`${brandName} cards`}
                  className="w-9 h-9 shrink-0 object-contain"
                />
                <div className="min-w-0">
                  <h2
                    id="install-cards-title"
                    className="font-display text-base font-extrabold text-slate-900 truncate"
                  >
                    Install {brandName} cards
                  </h2>
                  <p className="text-[11px] font-medium text-slate-500">
                    {isInstalled ? 'Already installed on this device' : `${savedCards.length} saved cards`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsInstallOpen(false)}
                aria-label="Close install dialog"
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && (
              <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-medium text-amber-800">
                Tap <strong>Install App</strong> below to open {brandName} cards directly in your browser so your phone can install it.
              </p>
            )}

            <a
              href={cardsAppHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setIsInstallOpen(false)}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#76c83b] hover:bg-[#65b52e] text-[#111111] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Install App</span>
            </a>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2 text-xs text-slate-600">
              <p>
                <strong className="text-slate-900">Android (Chrome):</strong> tap menu{' '}
                <span className="font-mono-num font-bold">⋮</span> → <strong>Install app</strong> or{' '}
                <strong>Add to Home screen</strong>.
              </p>
              <p>
                <strong className="text-slate-900">iPhone (Safari):</strong> tap{' '}
                <strong>Share</strong> → <strong>Add to Home Screen</strong> → <strong>Add</strong>.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                handleDownloadOfflineFile();
                setIsInstallOpen(false);
              }}
              className="w-full min-h-[40px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              <span>Download Offline File (.html)</span>
            </button>
          </div>
        </div>
      )}

      <ShareCardsAppModal
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
        brandName={brandName}
        username={username}
        cartelas={savedCards}
      />
    </section>
  );
}

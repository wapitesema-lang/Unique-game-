import { useEffect, useState } from 'react';
import {
  Banknote,
  Crown,
  Download,
  Link2,
  Palette,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { AppSettings, BoardTheme, CartelaDisplayOption, WinnerTypeId } from '../types/bingo';
import { WINNER_PATTERNS, WinnerPatternInfo } from '../utils/patterns';

interface SettingViewProps {
  settings: AppSettings;
  operatorToken?: string | null;
  operatorUsername?: string;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetDefaults: () => void;
}

const THEME_OPTIONS: Array<{ id: BoardTheme; label: string }> = [
  { id: 'Classic White', label: 'Classic White' },
  { id: 'Black', label: 'Black' },
  { id: 'Keno', label: 'Keno' },
];

export function SettingView({
  settings,
  operatorToken,
  operatorUsername,
  onUpdateSettings,
  onResetDefaults,
}: SettingViewProps) {
  const [previewPattern, setPreviewPattern] = useState<WinnerPatternInfo | null>(null);
  const [focusedPatternId, setFocusedPatternId] = useState<WinnerTypeId>(settings.winnerType);
  const [isDownloadingOffline, setIsDownloadingOffline] = useState<'zip' | 'html' | null>(null);
  const [offlineDownloadError, setOfflineDownloadError] = useState<string | null>(null);

  const isAlreadyOfflineFile =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __SKY1_OFFLINE_MODE__?: boolean }).__SKY1_OFFLINE_MODE__);

  const handleDownloadOffline = async (format: 'zip' | 'html') => {
    setIsDownloadingOffline(format);
    setOfflineDownloadError(null);
    try {
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (operatorToken) {
        headers.Authorization = `Bearer ${operatorToken}`;
      }
      const endpoint = format === 'zip' ? '/api/offline-zip' : '/api/offline-html';
      const res = await fetch(endpoint, {
        credentials: 'include',
        headers,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setOfflineDownloadError(data.error || 'Could not download offline package.');
        return;
      }
      const blob = await res.blob();
      const safeSlug = (operatorUsername || settings.brandName || 'sky1')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-|-$/g, '') || 'sky1';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        format === 'zip'
          ? `${safeSlug}-bingo-offline.zip`
          : `${safeSlug}-bingo-offline.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {
      setOfflineDownloadError('Network error while downloading offline package.');
    } finally {
      setIsDownloadingOffline(null);
    }
  };

  useEffect(() => {
    setFocusedPatternId(settings.winnerType);
  }, [settings.winnerType]);

  const activePatternToView =
    WINNER_PATTERNS.find((p) => p.id === focusedPatternId) ??
    WINNER_PATTERNS.find((p) => p.id === settings.winnerType) ??
    WINNER_PATTERNS[0];

  const handleOpenPreview = (pattern?: WinnerPatternInfo) => {
    setPreviewPattern(pattern ?? activePatternToView);
  };

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Setting</h1>
        <p className="text-sm text-slate-500 mt-1">
          Configure win display, winner patterns, cartela options, bonus inputs, and board themes.
        </p>
      </div>

      {/* Main Settings Card matching the video layout */}
      <section className="bg-white text-slate-900 rounded-xl border border-slate-200 p-5 sm:p-7 space-y-7 shadow-sm">
        {/* 1. Hide Win Amount */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Banknote className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="font-display text-lg font-bold text-slate-900">Hide Win Amount</h2>
          </div>

          <div className="space-y-2 pl-1">
            <label className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
              <input
                type="radio"
                name="hide-win-amount"
                checked={settings.hideWinAmount === true}
                onChange={() => onUpdateSettings({ hideWinAmount: true })}
                className="w-4 h-4 accent-[#2563eb] cursor-pointer"
              />
              <span>Yes</span>
            </label>
            <label className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
              <input
                type="radio"
                name="hide-win-amount"
                checked={settings.hideWinAmount === false}
                onChange={() => onUpdateSettings({ hideWinAmount: false })}
                className="w-4 h-4 accent-[#2563eb] cursor-pointer"
              />
              <span>No</span>
            </label>
          </div>
        </div>

        <hr className="border-slate-200" />

        {/* 2. Winner Type + Right-Aligned View Pattern Button */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Crown className="w-5 h-5 text-amber-500 shrink-0" />
            <h2 className="font-display text-lg font-bold text-slate-900">Winner Type</h2>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="flex-1 space-y-2.5 pl-1">
              {WINNER_PATTERNS.map((pattern) => {
                const isSelected = settings.winnerType === pattern.id;
                return (
                  <div
                    key={pattern.id}
                    onMouseEnter={() => setFocusedPatternId(pattern.id)}
                    className="flex items-center justify-between gap-3 group"
                  >
                    <label className="flex items-start gap-3 text-sm text-slate-800 cursor-pointer">
                      <input
                        type="radio"
                        name="winner-type"
                        checked={isSelected}
                        onChange={() => {
                          setFocusedPatternId(pattern.id);
                          onUpdateSettings({ winnerType: pattern.id });
                        }}
                        className="w-4 h-4 mt-0.5 accent-[#2563eb] cursor-pointer shrink-0"
                      />
                      <span className={isSelected ? 'font-semibold text-slate-950' : ''}>
                        {pattern.label}
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => handleOpenPreview(pattern)}
                      className="sm:hidden px-2.5 py-1 rounded bg-[#2563eb] text-white text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      View Pattern
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Sticky / Centered View Pattern button on desktop matching video */}
            <div className="hidden sm:block sm:sticky sm:top-24 pt-4 shrink-0">
              <button
                type="button"
                onClick={() => handleOpenPreview(activePatternToView)}
                className="min-h-[40px] px-4 py-2 rounded-md bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold shadow-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                View Pattern
              </button>
            </div>
          </div>
        </div>

        <hr className="border-slate-200" />

        {/* 3. Cartela Options */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Link2 className="w-5 h-5 text-slate-600 shrink-0" />
            <h2 className="font-display text-lg font-bold text-slate-900">Cartela Options</h2>
          </div>

          <div className="space-y-2 pl-1">
            {(['Cartela Card', 'Print Ticket'] as CartelaDisplayOption[]).map((opt) => (
              <label key={opt} className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
                <input
                  type="radio"
                  name="cartela-option"
                  checked={settings.cartelaOption === opt}
                  onChange={() => onUpdateSettings({ cartelaOption: opt })}
                  className="w-4 h-4 accent-[#2563eb] cursor-pointer"
                />
                <span>{opt}</span>
              </label>
            ))}
          </div>
        </div>

        <hr className="border-slate-200" />

        {/* 4. Show Bonus Number Input */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <div className="flex items-center gap-2">
              <Link2 className="w-5 h-5 text-slate-600 shrink-0" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                Show Bonus Number Input
              </h2>
            </div>
            <span className="text-xs text-slate-500">
              (የቦነስ ቁጥር ማስገቢያ እንዲታይ ከፈለጉ Yes ይምረጡ)
            </span>
          </div>

          <div className="space-y-2 pl-1">
            <label className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
              <input
                type="radio"
                name="show-bonus"
                checked={settings.showBonusNumberInput === true}
                onChange={() => onUpdateSettings({ showBonusNumberInput: true })}
                className="w-4 h-4 accent-[#2563eb] cursor-pointer"
              />
              <span>Yes</span>
            </label>
            <label className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
              <input
                type="radio"
                name="show-bonus"
                checked={settings.showBonusNumberInput === false}
                onChange={() => onUpdateSettings({ showBonusNumberInput: false })}
                className="w-4 h-4 accent-[#2563eb] cursor-pointer"
              />
              <span>No</span>
            </label>
          </div>
        </div>

        <hr className="border-slate-200" />

        {/* 5. Even/Odd Play */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-500 shrink-0" />
              <h2 className="font-display text-lg font-bold text-slate-900">Even/Odd Play</h2>
            </div>
            <span className="text-xs text-slate-500">
              Players can add an Even or Odd bet on the winning call
            </span>
          </div>

          <div className="space-y-2 pl-1">
            <label className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
              <input
                type="radio"
                name="even-odd-play"
                checked={settings.evenOddPlay === true}
                onChange={() => onUpdateSettings({ evenOddPlay: true })}
                className="w-4 h-4 accent-[#2563eb] cursor-pointer"
              />
              <span>Yes</span>
            </label>
            <label className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
              <input
                type="radio"
                name="even-odd-play"
                checked={settings.evenOddPlay === false}
                onChange={() => onUpdateSettings({ evenOddPlay: false })}
                className="w-4 h-4 accent-[#2563eb] cursor-pointer"
              />
              <span>No</span>
            </label>
          </div>
        </div>

        <hr className="border-slate-200" />

        {/* 6. Themes */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Palette className="w-5 h-5 text-indigo-600 shrink-0" />
            <h2 className="font-display text-lg font-bold text-slate-900">Themes</h2>
          </div>

          <div className="space-y-2.5 pl-1">
            {THEME_OPTIONS.map((t) => (
              <label key={t.id} className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
                <input
                  type="radio"
                  name="board-theme"
                  checked={settings.theme === t.id}
                  onChange={() => onUpdateSettings({ theme: t.id })}
                  className="w-4 h-4 accent-[#2563eb] cursor-pointer"
                />
                <span className={settings.theme === t.id ? 'font-semibold text-slate-950' : ''}>
                  {t.label}
                </span>
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* Room & Caller Parameters */}
      <section className="bg-white text-slate-900 border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5 shadow-sm">
        <h2 className="font-display text-base font-bold text-slate-900">Room & Caller Defaults</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="brand-name" className="block text-xs font-medium text-slate-700">
              Brand Title
            </label>
            <input
              id="brand-name"
              type="text"
              maxLength={24}
              value={settings.brandName}
              onChange={(e) => onUpdateSettings({ brandName: e.target.value || 'SKY1' })}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="default-stake" className="block text-xs font-medium text-slate-700">
              Default Stake Amount (Birr)
            </label>
            <input
              id="default-stake"
              type="number"
              min={0}
              step={5}
              value={settings.stakeAmount}
              onChange={(e) =>
                onUpdateSettings({ stakeAmount: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-white border border-slate-300 font-mono-num text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="default-commission"
              className="block text-xs font-medium text-slate-700"
            >
              House Commission (%)
            </label>
            <select
              id="default-commission"
              value={settings.commissionPercent}
              onChange={(e) =>
                onUpdateSettings({ commissionPercent: Number(e.target.value) })
              }
              className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-white border border-amber-400 font-mono-num text-sm font-semibold text-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer"
            >
              {[10, 15, 20, 25, 30, 40].map((pct) => (
                <option key={pct} value={pct} className="bg-white text-slate-900">
                  {pct}%
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="call-interval" className="block text-xs font-medium text-slate-700">
              Auto-Call Interval (seconds)
            </label>
            <input
              id="call-interval"
              type="number"
              min={2}
              max={15}
              value={settings.callIntervalSeconds}
              onChange={(e) =>
                onUpdateSettings({
                  callIntervalSeconds: Math.max(2, Math.min(15, Number(e.target.value) || 6)),
                })
              }
              className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-white border border-slate-300 font-mono-num text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="caller-sound" className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Volume2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Caller Voice</span>
            </label>
            <select
              id="caller-sound"
              value={settings.soundEnabled ? 'caller' : 'muted'}
              onChange={(e) => onUpdateSettings({ soundEnabled: e.target.value === 'caller' })}
              className="w-full sm:w-64 min-h-[44px] px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="caller">Amharic (Caller)</option>
              <option value="muted">Muted</option>
            </select>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onResetDefaults}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-medium transition-colors cursor-pointer"
          >
            Reset Defaults
          </button>
        </div>
      </section>

      {/* Standalone Offline Package Download (online mode only) */}
      {!isAlreadyOfflineFile && (
        <section className="bg-white text-slate-900 border border-slate-200 rounded-xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-slate-900">
              Offline Package (ZIP / HTML)
            </h2>
            <p className="text-sm text-slate-600">
              ZIP ፋይሉን Download አድርገው Extract ካደረጉ በኋላ ኢንተርኔት ሳይኖር ይከፈታል (ሁሉንም ካርቴላዎች እና ድምጾች ያካትታል)።
            </p>
            {offlineDownloadError && (
              <p className="text-xs font-semibold text-red-600 pt-1">{offlineDownloadError}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isDownloadingOffline !== null}
              onClick={() => void handleDownloadOffline('zip')}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloadingOffline === 'zip' ? 'Preparing...' : 'Download Offline ZIP'}</span>
            </button>
            <button
              type="button"
              disabled={isDownloadingOffline !== null}
              onClick={() => void handleDownloadOffline('html')}
              className="min-h-[44px] px-4 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>{isDownloadingOffline === 'html' ? 'Preparing...' : 'Single .html'}</span>
            </button>
          </div>
        </section>
      )}

      {/* Pattern Preview Modal matching video (00:13 & 00:25) */}
      {previewPattern && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pattern-modal-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-white text-slate-900 rounded-xl shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 pt-5 pb-3">
              <h2 id="pattern-modal-title" className="font-display text-xl font-bold text-slate-900">
                {previewPattern.label}
              </h2>
              <button
                type="button"
                onClick={() => setPreviewPattern(null)}
                aria-label="Close pattern preview"
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 5x5 B I N G O Grid */}
            <div className="px-6 py-3 flex flex-col items-center space-y-4">
              <div className="w-full max-w-[290px] space-y-1.5">
                {/* B I N G O Header */}
                <div className="grid grid-cols-5 gap-1.5">
                  {(['B', 'I', 'N', 'G', 'O'] as const).map((letter) => (
                    <div
                      key={letter}
                      className="h-10 rounded-md bg-[#2563eb] text-white font-display font-bold text-lg flex items-center justify-center"
                    >
                      {letter}
                    </div>
                  ))}
                </div>

                {/* 5x5 Cells */}
                <div className="grid grid-cols-5 gap-1.5">
                  {previewPattern.previewGrid.map((row, rowIdx) =>
                    row.map((cell, colIdx) => {
                      const isFree = rowIdx === 2 && colIdx === 2;
                      const isRequired = cell === 1;

                      if (isFree) {
                        return (
                          <div
                            key={`${rowIdx}-${colIdx}`}
                            className="h-11 rounded-md bg-[#f59e0b] text-white font-bold text-xs flex items-center justify-center"
                          >
                            FREE
                          </div>
                        );
                      }

                      return (
                        <div
                          key={`${rowIdx}-${colIdx}`}
                          className={`h-11 rounded-md flex items-center justify-center text-sm font-bold ${
                            isRequired
                              ? 'bg-[#16a34a] text-white'
                              : 'bg-slate-200 text-slate-500 border border-slate-300'
                          }`}
                        >
                          {isRequired ? '★' : '○'}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-sm bg-[#16a34a]" />
                  <span>Required</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-sm bg-slate-200 border border-slate-300" />
                  <span>Not Required</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-sm bg-[#f59e0b]" />
                  <span>Free Space</span>
                </span>
              </div>
            </div>

            {/* Pattern Description */}
            <div className="px-6 pt-2 pb-4 border-t border-slate-100">
              <p className="text-sm font-bold text-slate-900">Pattern Description:</p>
              <p className="text-sm text-slate-600 mt-0.5">{previewPattern.description}</p>
            </div>

            {/* Footer Buttons */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPreviewPattern(null)}
                className="min-h-[38px] px-4 py-1.5 rounded-md text-xs font-bold uppercase tracking-wide text-slate-600 hover:bg-slate-200/70 transition-colors cursor-pointer"
              >
                CLOSE
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({ winnerType: previewPattern.id });
                  setFocusedPatternId(previewPattern.id);
                  setPreviewPattern(null);
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold uppercase tracking-wide shadow-sm transition-colors cursor-pointer"
              >
                SELECT THIS PATTERN
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

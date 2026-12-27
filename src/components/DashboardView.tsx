import { useMemo, useRef, useState } from 'react';
import { Banknote, DollarSign, Eye, EyeOff, PieChart, RefreshCw, TrendingUp, X } from 'lucide-react';
import { CartelaCard, DailyLedgerMap, GameHistoryEntry, MenuOptionId } from '../types/bingo';
import { computeDailyLedgerFromHistory, mergeDailyLedgers, toLocalDateKey } from '../utils/ledgerStorage';

interface DashboardViewProps {
  cartelas: CartelaCard[];
  history: GameHistoryEntry[];
  dailyLedger?: DailyLedgerMap;
  username: string;
  balance: number;
  onNavigate: (tab: MenuOptionId) => void;
  onRefreshBalance?: () => Promise<void>;
}

type MetricKey =
  | 'dailyProfit'
  | 'dailyTotal'
  | 'weeklyTotal'
  | 'weeklyProfit'
  | 'fifteenDayProfit'
  | 'todayHouseJackpot'
  | 'todayPlayersJackpot';

interface DailySummary {
  dateKey: string;
  displayDate: string;
  games: number;
  playersBet: number;
  playersWon: number;
  houseProfit: number;
}

function parseLocalDateKey(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = new Date(year, month, day);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDayRowLabel(date: Date): string {
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' });
  return `${weekday} , ${toLocalDateKey(date)}`;
}

function formatBirr(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded} Birr` : `${rounded.toFixed(2)} Birr`;
}

export function DashboardView({
  cartelas,
  history,
  dailyLedger,
  username,
  balance,
  onNavigate,
  onRefreshBalance,
}: DashboardViewProps) {
  const [revealedMetrics, setRevealedMetrics] = useState<Record<MetricKey, boolean>>({
    dailyProfit: false,
    dailyTotal: false,
    weeklyTotal: false,
    weeklyProfit: false,
    fifteenDayProfit: false,
    todayHouseJackpot: false,
    todayPlayersJackpot: false,
  });
  const [activeBarIndex, setActiveBarIndex] = useState<number | null>(null);
  const [isJackpotModalOpen, setIsJackpotModalOpen] = useState(false);
  const [isRefreshingBalance, setIsRefreshingBalance] = useState(false);
  const analyticsSectionRef = useRef<HTMLDivElement | null>(null);

  const handleRefreshBalance = async () => {
    if (!onRefreshBalance || isRefreshingBalance) return;
    setIsRefreshingBalance(true);
    try {
      await onRefreshBalance();
    } finally {
      window.setTimeout(() => setIsRefreshingBalance(false), 300);
    }
  };

  const toggleMetric = (key: MetricKey) => {
    setRevealedMetrics((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const {
    dailyProfit,
    dailyTotal,
    weeklyTotal,
    weeklyProfit,
    fifteenDayProfit,
    todayHouseJackpot,
    todayPlayersJackpot,
    todayGamesCount,
    chartRows,
    tableRows,
  } = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const todayKey = toLocalDateKey(now);
    const sevenDaysStart = todayStart - 6 * 24 * 60 * 60 * 1000;
    const fifteenDaysStart = todayStart - 14 * 24 * 60 * 60 * 1000;

    // Reconcile live game history with permanent dailyLedger archive (never drops old days, never double-counts)
    const computedLedger = computeDailyLedgerFromHistory(history);
    const reconciledLedger = mergeDailyLedgers(dailyLedger ?? {}, computedLedger);

    let dTotal = 0;
    let dProfit = 0;
    let wTotal = 0;
    let wProfit = 0;
    let d15Profit = 0;
    let tHouse = 0;
    let tPlayers = 0;
    let tGames = 0;

    const workedRows: DailySummary[] = [];
    const sortedKeys = Object.keys(reconciledLedger).sort((a, b) => b.localeCompare(a));

    for (const key of sortedKeys) {
      const agg = reconciledLedger[key];
      if (!agg || agg.games <= 0) continue;

      const parsedDate = parseLocalDateKey(key);
      if (!parsedDate) continue;
      const dayTime = parsedDate.getTime();

      if (key === todayKey) {
        tGames = agg.games;
        dTotal = agg.playersBet;
        dProfit = agg.houseProfit;
        tHouse = agg.houseProfit;
        tPlayers = agg.playersWon;
      }
      if (dayTime >= sevenDaysStart && dayTime <= todayStart) {
        wTotal += agg.playersBet;
        wProfit += agg.houseProfit;
      }
      if (dayTime >= fifteenDaysStart && dayTime <= todayStart) {
        d15Profit += agg.houseProfit;
      }

      workedRows.push({
        dateKey: key,
        displayDate: formatDayRowLabel(parsedDate),
        games: agg.games,
        playersBet: Math.round(agg.playersBet * 100) / 100,
        playersWon: Math.round(agg.playersWon * 100) / 100,
        houseProfit: Math.round(agg.houseProfit * 100) / 100,
      });
    }

    return {
      dailyProfit: Math.round(dProfit * 100) / 100,
      dailyTotal: Math.round(dTotal * 100) / 100,
      weeklyTotal: Math.round(wTotal * 100) / 100,
      weeklyProfit: Math.round(wProfit * 100) / 100,
      fifteenDayProfit: Math.round(d15Profit * 100) / 100,
      todayHouseJackpot: Math.round(tHouse * 100) / 100,
      todayPlayersJackpot: Math.round(tPlayers * 100) / 100,
      todayGamesCount: tGames,
      chartRows: workedRows.slice(0, 7),
      tableRows: workedRows,
    };
  }, [history, dailyLedger]);

  const maxProfit = useMemo(() => {
    const highest = Math.max(...chartRows.map((r) => r.houseProfit), 0);
    if (highest <= 2000) return 2000;
    if (highest <= 8000) return Math.ceil(highest / 2000) * 2000;
    return Math.ceil(highest / 2000) * 2000;
  }, [chartRows]);

  const yTicks = useMemo(
    () => [maxProfit, maxProfit * 0.75, maxProfit * 0.5, maxProfit * 0.25, 0],
    [maxProfit]
  );

  const metricCards: Array<{
    key: MetricKey;
    label: string;
    value: number;
    icon: 'dollar' | 'trend' | 'pie' | 'money';
  }> = [
    { key: 'dailyProfit', label: 'Daily Profit', value: dailyProfit, icon: 'dollar' },
    { key: 'dailyTotal', label: 'Daily Total', value: dailyTotal, icon: 'trend' },
    { key: 'weeklyTotal', label: 'Weekly Total', value: weeklyTotal, icon: 'pie' },
    { key: 'weeklyProfit', label: 'Weekly Profit', value: weeklyProfit, icon: 'money' },
    { key: 'fifteenDayProfit', label: '15 Day Profit', value: fifteenDayProfit, icon: 'money' },
    {
      key: 'todayHouseJackpot',
      label: 'Today House Jackpot',
      value: todayHouseJackpot,
      icon: 'money',
    },
    {
      key: 'todayPlayersJackpot',
      label: 'Today Players Jackpot',
      value: todayPlayersJackpot,
      icon: 'money',
    },
  ];

  const renderMetricIcon = (icon: 'dollar' | 'trend' | 'pie' | 'money') => {
    switch (icon) {
      case 'dollar':
        return <DollarSign className="w-8 h-8 sm:w-9 sm:h-9 text-[#e11d48]" strokeWidth={2.4} />;
      case 'trend':
        return <TrendingUp className="w-8 h-8 sm:w-9 sm:h-9 text-[#e11d48]" strokeWidth={2.4} />;
      case 'pie':
        return <PieChart className="w-8 h-8 sm:w-9 sm:h-9 text-[#e11d48]" strokeWidth={2.4} />;
      case 'money':
        return <Banknote className="w-8 h-8 sm:w-9 sm:h-9 text-[#e11d48]" strokeWidth={2.4} />;
    }
  };

  return (
    <div className="space-y-4 pb-4 text-slate-100">
      {/* Centered User & Balance Header matching screenshot */}
      <div className="text-center space-y-1.5 -mt-1 pb-1">
        <p className="font-display text-xl sm:text-2xl lg:text-[26px] font-black text-white tracking-wide leading-tight">
          User {username}
        </p>
        <div className="inline-flex items-center justify-center gap-2">
          <p className="font-mono-num text-xl sm:text-2xl lg:text-[26px] font-black text-white tracking-wide leading-tight">
            Balance {balance.toFixed(2)}
          </p>
          {onRefreshBalance && (
            <button
              type="button"
              onClick={() => void handleRefreshBalance()}
              disabled={isRefreshingBalance}
              aria-label="Refresh balance"
              title="Refresh balance"
              className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshingBalance ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Top 4-column x 2-row KPI Grid matching screenshot */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {metricCards.map((card) => {
          const isShown = revealedMetrics[card.key];
          return (
            <div
              key={card.key}
              className="bg-[#181f2c] border border-[#242e42] rounded-md px-4 sm:px-5 py-4 sm:py-5 flex items-center gap-4 shadow-sm"
            >
              <div className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0">
                {renderMetricIcon(card.icon)}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm sm:text-[15px] font-semibold text-slate-200 truncate">
                  {card.label}
                </p>
                <p className="font-mono-num text-lg sm:text-xl font-black text-white leading-snug">
                  {isShown ? formatBirr(card.value) : '*** Birr'}
                </p>
                <button
                  type="button"
                  onClick={() => toggleMetric(card.key)}
                  aria-label={isShown ? `Hide ${card.label}` : `Show ${card.label}`}
                  className="inline-flex items-center justify-center text-slate-300 hover:text-white pt-0.5 cursor-pointer"
                >
                  {isShown ? (
                    <EyeOff className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                  ) : (
                    <Eye className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                  )}
                </button>
              </div>
            </div>
          );
        })}

        {/* Go to Jackpot Data Button Card (8th grid cell) */}
        <button
          type="button"
          onClick={() => setIsJackpotModalOpen(true)}
          className="min-h-[96px] rounded-md bg-gradient-to-r from-[#ec4899] to-[#ef4444] hover:from-[#db2777] hover:to-[#dc2626] text-white font-display text-base sm:text-lg font-extrabold flex items-center justify-center shadow-sm transition-all active:scale-[0.99] cursor-pointer whitespace-nowrap px-4"
        >
          Go to Jackpot Data
        </button>
      </div>

      {/* Game Analytics Gradient Button */}
      <div className="flex justify-start sm:pl-14">
        <button
          type="button"
          onClick={() =>
            analyticsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
          className="min-h-[46px] px-7 py-2.5 rounded-md bg-gradient-to-r from-[#3b82f6] to-[#8b5cf6] hover:from-[#2563eb] hover:to-[#7c3aed] text-white text-base font-extrabold shadow-sm transition-all cursor-pointer whitespace-nowrap"
        >
          Game Analytics
        </button>
      </div>

      {/* Profit Bar Chart Section */}
      <section ref={analyticsSectionRef} className="pt-2 pb-1 text-slate-300 space-y-2.5">
        <div className="overflow-x-auto pb-1">
          <div className="min-w-[560px]">
            <div className="flex gap-3">
              {/* Y-Axis Labels */}
              <div className="w-12 h-56 flex flex-col justify-between text-right pr-1 font-mono-num text-xs sm:text-[13px] font-semibold text-slate-300 select-none">
                {yTicks.map((tick) => (
                  <span key={tick} className="leading-none">
                    {Math.round(tick)}
                  </span>
                ))}
              </div>

              {/* Plot Area */}
              <div className="relative flex-1 h-56 border-l border-b border-slate-500/70">
                {/* Horizontal Dashed Gridlines */}
                {yTicks.slice(0, 4).map((tick, idx) => (
                  <div
                    key={tick}
                    style={{ top: `${idx * 25}%` }}
                    className="absolute inset-x-0 border-t border-dashed border-white/15 pointer-events-none"
                  />
                ))}

                {/* Vertical Bar Slots (worked days only) */}
                {chartRows.length === 0 ? (
                  <div className="relative z-10 h-full flex items-center justify-center text-xs sm:text-sm text-slate-400">
                    No game analytics yet
                  </div>
                ) : (
                  <div
                    className="relative z-10 h-full grid"
                    style={{ gridTemplateColumns: `repeat(${chartRows.length}, minmax(0, 1fr))` }}
                  >
                    {chartRows.map((row, idx) => {
                      const heightPct =
                        maxProfit > 0 ? Math.min(100, (row.houseProfit / maxProfit) * 100) : 0;
                      const isActive = activeBarIndex === idx;
                      const showLeftTooltip =
                        chartRows.length > 1 && idx >= chartRows.length - 2;

                      return (
                        <div
                          key={row.dateKey}
                          onMouseEnter={() => setActiveBarIndex(idx)}
                          onMouseLeave={() => setActiveBarIndex(null)}
                          onClick={() => setActiveBarIndex(isActive ? null : idx)}
                          className={`relative h-full flex items-end justify-center px-2 cursor-pointer transition-colors ${
                            isActive ? 'bg-white/20' : ''
                          }`}
                        >
                          {/* Vertical dashed line */}
                          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 border-l border-dashed border-white/15 pointer-events-none" />

                          {/* Mint-green profit bar */}
                          <div
                            style={{ height: `${heightPct}%` }}
                            className="relative z-10 w-6 sm:w-8 bg-[#86efac] rounded-t-[2px] transition-all duration-300"
                          />

                          {/* Tooltip */}
                          {isActive && (
                            <div
                              className={`absolute top-1/2 -translate-y-1/2 z-20 bg-white text-slate-900 rounded-md px-3 py-2 shadow-lg border border-slate-200 whitespace-nowrap pointer-events-none ${
                                showLeftTooltip ? 'right-full mr-1.5' : 'left-full ml-1.5'
                              }`}
                            >
                              <p className="font-mono-num text-xs font-semibold text-slate-800">
                                {row.dateKey}
                              </p>
                              <p className="font-mono-num text-xs font-bold text-[#4ade80] mt-0.5">
                                profit :{' '}
                                {Number.isInteger(row.houseProfit)
                                  ? row.houseProfit
                                  : row.houseProfit.toFixed(2)}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* X-Axis Dates (worked days only) */}
            {chartRows.length > 0 && (
              <div className="flex gap-3 mt-2">
                <div className="w-12 shrink-0" />
                <div
                  className="flex-1 grid text-center"
                  style={{ gridTemplateColumns: `repeat(${chartRows.length}, minmax(0, 1fr))` }}
                >
                  {chartRows.map((row) => (
                    <span
                      key={row.dateKey}
                      className="font-mono-num text-xs font-semibold text-slate-300 truncate px-0.5"
                    >
                      {row.dateKey}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Centered Chart Legend */}
        <div className="flex items-center justify-center gap-2 pt-0.5">
          <span className="w-3.5 h-3.5 rounded-[2px] bg-[#86efac] inline-block" />
          <span className="text-sm font-bold text-[#86efac]">profit</span>
        </div>
      </section>

      {/* Daily Games / Bet / Won / House Profit Table */}
      <section className="border border-slate-300 overflow-hidden bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="bg-[#1b2436] text-white text-sm sm:text-base font-extrabold">
                <th className="py-3 px-4 border-r border-slate-700 text-center">Date</th>
                <th className="py-3 px-4 border-r border-slate-700 text-center">Games</th>
                <th className="py-3 px-4 border-r border-slate-700 text-center">Players Bet</th>
                <th className="py-3 px-4 border-r border-slate-700 text-center">Players Won</th>
                <th className="py-3 px-4 text-center">House Profit</th>
              </tr>
            </thead>
            <tbody className="text-sm sm:text-[15px] font-semibold text-slate-900">
              {tableRows.length === 0 ? (
                <tr className="bg-white">
                  <td
                    colSpan={5}
                    className="py-5 px-4 border-t border-slate-300 text-center text-slate-500 font-medium"
                  >
                    No games played yet
                  </td>
                </tr>
              ) : (
                tableRows.map((row, idx) => (
                  <tr key={row.dateKey} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#eef2f6]'}>
                    <td className="py-2.5 px-3.5 border-t border-r border-slate-300 font-mono-num text-slate-800 whitespace-nowrap">
                      {row.displayDate}
                    </td>
                    <td className="py-2.5 px-3.5 border-t border-r border-slate-300 font-mono-num">
                      {row.games}
                    </td>
                    <td className="py-2.5 px-3.5 border-t border-r border-slate-300 font-mono-num">
                      {formatBirr(row.playersBet)}
                    </td>
                    <td className="py-2.5 px-3.5 border-t border-r border-slate-300 font-mono-num">
                      {formatBirr(row.playersWon)}
                    </td>
                    <td className="py-2.5 px-3.5 border-t border-slate-300 font-mono-num">
                      {formatBirr(row.houseProfit)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Right Adjust House Cut Button */}
      <div className="flex justify-end pt-4">
        <button
          type="button"
          onClick={() => onNavigate('setting')}
          className="min-h-[42px] px-5 py-2 rounded-sm bg-[#3b82f6] hover:bg-[#2563eb] text-white text-sm sm:text-base font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
        >
          Adjust House Cut
        </button>
      </div>

      {/* Jackpot Data Modal */}
      {isJackpotModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="jackpot-modal-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-[#181f2c] border border-slate-700 rounded-2xl p-6 space-y-5 shadow-2xl text-slate-100">
            <div className="flex items-center justify-between">
              <h2 id="jackpot-modal-title" className="font-display text-lg font-extrabold text-white">
                Jackpot Data Summary
              </h2>
              <button
                type="button"
                onClick={() => setIsJackpotModalOpen(false)}
                aria-label="Close Jackpot Data"
                className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#212b3c] border border-slate-700 p-3.5">
                <p className="text-xs text-slate-400 font-medium">Today House Jackpot</p>
                <p className="font-mono-num text-base font-extrabold text-white mt-1">
                  {formatBirr(todayHouseJackpot)}
                </p>
              </div>
              <div className="rounded-xl bg-[#212b3c] border border-slate-700 p-3.5">
                <p className="text-xs text-slate-400 font-medium">Today Players Jackpot</p>
                <p className="font-mono-num text-base font-extrabold text-emerald-400 mt-1">
                  {formatBirr(todayPlayersJackpot)}
                </p>
              </div>
              <div className="rounded-xl bg-[#212b3c] border border-slate-700 p-3.5">
                <p className="text-xs text-slate-400 font-medium">Today Games</p>
                <p className="font-mono-num text-base font-extrabold text-white mt-1">
                  {todayGamesCount}
                </p>
              </div>
              <div className="rounded-xl bg-[#212b3c] border border-slate-700 p-3.5">
                <p className="text-xs text-slate-400 font-medium">Saved Cartelas</p>
                <p className="font-mono-num text-base font-extrabold text-blue-400 mt-1">
                  {cartelas.length}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setIsJackpotModalOpen(false);
                  onNavigate('play-bingo');
                }}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold cursor-pointer"
              >
                Open Play Bingo
              </button>
              <button
                type="button"
                onClick={() => setIsJackpotModalOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  PlusCircle,
  Shuffle,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AppSettings, CartelaCard } from '../types/bingo';
import { getBingoLetter } from '../utils/bingo';
import {
  playBallCall,
  playWinnerAnnouncement,
  prefetchUpcomingCalls,
  stopCallerAudio,
  unlockCallerAudio,
  VoiceMode,
} from '../utils/callerAudio';
import { checkCardMatchesWinnerType, WINNER_PATTERNS } from '../utils/patterns';
import { playShuffleSound } from '../utils/sound';

interface GameBoardViewProps {
  gameNumber: number;
  cartelas: CartelaCard[];
  selectedCardNumbers: number[];
  calledNumbers: number[];
  upcomingBalls: number[];
  voiceMode: VoiceMode;
  onChangeVoiceMode: (mode: VoiceMode) => void;
  settings: AppSettings;
  isAutoCalling: boolean;
  isGameFinished: boolean;
  isResumed?: boolean;
  onToggleAutoCall: () => void;
  onNextBall: () => void;
  onShuffleDeck: () => void;
  onFinish: (winnerCardNumber?: number) => void;
  onCreateNewGame: () => void;
  onChangeInterval: (seconds: number) => void;
  operatorDisplayName?: string;
  isMenuOpen?: boolean;
  onToggleMenu?: () => void;
  onToggleTheme?: () => void;
}

const BINGO_ROWS: Array<{
  letter: 'B' | 'I' | 'N' | 'G' | 'O';
  start: number;
  classicCircleBg: string;
}> = [
  { letter: 'B', start: 1, classicCircleBg: 'bg-[#e11d48]' },
  { letter: 'I', start: 16, classicCircleBg: 'bg-[#0ea5e9]' },
  { letter: 'N', start: 31, classicCircleBg: 'bg-[#f59e0b]' },
  { letter: 'G', start: 46, classicCircleBg: 'bg-[#9333ea]' },
  { letter: 'O', start: 61, classicCircleBg: 'bg-[#0f4c5c]' },
];

function getClassicBallColorBg(num: number): string {
  if (num <= 15) return 'bg-[#e11d48]';
  if (num <= 30) return 'bg-[#0ea5e9]';
  if (num <= 45) return 'bg-[#f59e0b]';
  if (num <= 60) return 'bg-[#9333ea]';
  return 'bg-[#0f4c5c]';
}

function CashStackGraphic() {
  return (
    <svg
      viewBox="0 0 96 68"
      className="w-20 h-14 sm:w-24 sm:h-16 shrink-0"
      aria-hidden="true"
    >
      <g>
        <rect x="24" y="34" width="60" height="24" rx="3" fill="#15803d" />
        <rect x="22" y="29" width="60" height="24" rx="3" fill="#16a34a" />
        <rect x="20" y="24" width="60" height="24" rx="3" fill="#22c55e" />
        <rect
          x="18"
          y="19"
          width="60"
          height="24"
          rx="3"
          fill="#16a34a"
          stroke="#14532d"
          strokeWidth="1.2"
        />
        <rect
          x="23"
          y="23"
          width="50"
          height="16"
          rx="2"
          fill="none"
          stroke="#86efac"
          strokeWidth="1.2"
        />
        <rect
          x="42"
          y="18"
          width="12"
          height="26"
          rx="1"
          fill="#fef3c7"
          stroke="#d97706"
          strokeWidth="0.8"
        />
        <circle cx="31" cy="31" r="3" fill="#86efac" />
        <circle cx="65" cy="31" r="3" fill="#86efac" />
      </g>
      <g>
        <ellipse cx="20" cy="54" rx="11" ry="4.5" fill="#d97706" />
        <ellipse cx="20" cy="50" rx="11" ry="4.5" fill="#f59e0b" />
        <ellipse cx="20" cy="46" rx="11" ry="4.5" fill="#fbbf24" />
        <ellipse cx="20" cy="42" rx="11" ry="4.5" fill="#fcd34d" stroke="#b45309" strokeWidth="1" />
        <ellipse cx="20" cy="42" rx="7" ry="2.6" fill="none" stroke="#d97706" strokeWidth="1" />
      </g>
      <g>
        <ellipse cx="48" cy="11" rx="9" ry="3.8" fill="#d97706" />
        <ellipse cx="48" cy="8" rx="9" ry="3.8" fill="#fcd34d" stroke="#b45309" strokeWidth="0.9" />
      </g>
      <g>
        <ellipse cx="52" cy="60" rx="8.5" ry="3.2" fill="#d97706" />
        <ellipse cx="52" cy="57.5" rx="8.5" ry="3.2" fill="#fcd34d" stroke="#b45309" strokeWidth="0.9" />
      </g>
    </svg>
  );
}

function WinnerConfettiCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const colors = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#ec4899', '#fde047'];
    interface Particle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      color: string;
      rotation: number;
      vr: number;
      life: number;
      maxLife: number;
    }

    const particles: Particle[] = [];
    const spawnBurst = (originX: number, originY: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 3 + Math.random() * 9.5;
        particles.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 3.5,
          size: 5 + Math.random() * 5,
          color: colors[i % colors.length],
          rotation: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.28,
          life: 0,
          maxLife: 95 + Math.random() * 50,
        });
      }
    };

    const w = canvas.width;
    const h = canvas.height;
    spawnBurst(w * 0.28, h * 0.35, 55);
    spawnBurst(w * 0.72, h * 0.35, 55);
    const secondWave = window.setTimeout(() => {
      spawnBurst(canvas.width * 0.5, canvas.height * 0.25, 65);
    }, 320);

    let rafId = 0;
    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.22;
        p.vx *= 0.99;
        p.rotation += p.vr;
        p.life++;

        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size * 0.6);
        ctx.restore();

        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
        }
      }

      if (particles.length > 0) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(secondWave);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[55] pointer-events-none"
    />
  );
}

export function GameBoardView({
  gameNumber,
  cartelas,
  selectedCardNumbers,
  calledNumbers,
  upcomingBalls,
  voiceMode,
  onChangeVoiceMode,
  settings,
  isAutoCalling,
  isGameFinished,
  isResumed = false,
  onToggleAutoCall,
  onNextBall,
  onShuffleDeck,
  onFinish,
  onCreateNewGame,
  onChangeInterval,
  operatorDisplayName,
  isMenuOpen = false,
  onToggleMenu,
  onToggleTheme,
}: GameBoardViewProps) {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [checkIdInput, setCheckIdInput] = useState<string>('');
  const [checkModalCardId, setCheckModalCardId] = useState<number | null>(null);
  const [notFoundToast, setNotFoundToast] = useState<{ cardNumber: number; id: number } | null>(null);
  const [isShuffling, setIsShuffling] = useState<boolean>(false);
  const [shuffleFlashSet, setShuffleFlashSet] = useState<Set<number>>(new Set());
  const [toastMessage, setToastMessage] = useState<string | null>(() =>
    isResumed || calledNumbers.length > 0
      ? 'Bingo game resumed successfully!'
      : 'Bingo game created successfully!'
  );
  const lastSpokenBallRef = useRef<number | null>(
    calledNumbers.length > 0 ? calledNumbers[calledNumbers.length - 1] : null
  );

  const calledSet = useMemo(() => new Set(calledNumbers), [calledNumbers]);
  const latestBall = calledNumbers.length > 0 ? calledNumbers[calledNumbers.length - 1] : null;
  const recentTwoBalls = useMemo(() => calledNumbers.slice(-2), [calledNumbers]);

  const theme = settings.theme;
  const isClassic = theme === 'Classic White';
  const isBlack = theme === 'Black';

  const grossBet = selectedCardNumbers.length * settings.stakeAmount;
  const winMoney = Math.max(
    0,
    Math.round(grossBet * (1 - settings.commissionPercent / 100))
  );

  const activePatternLabel = useMemo(
    () => WINNER_PATTERNS.find((p) => p.id === settings.winnerType)?.label ?? '1 Pattern',
    [settings.winnerType]
  );

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!notFoundToast) return;
    const timer = window.setTimeout(() => setNotFoundToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [notFoundToast]);

  useEffect(() => {
    if (isGameFinished) {
      stopCallerAudio();
      setToastMessage('Game status updated successfully');
    }
  }, [isGameFinished]);

  useEffect(() => {
    return () => {
      stopCallerAudio();
    };
  }, []);

  // Pre-warm upcoming balls in background so Next / Auto Call plays instantaneously (<5ms)
  useEffect(() => {
    if (isGameFinished || voiceMode === 'muted') return;
    prefetchUpcomingCalls(upcomingBalls, voiceMode);
  }, [upcomingBalls, voiceMode, isGameFinished]);

  // Announce newly called ball immediately upon appearance using decoded Web Audio buffer
  useEffect(() => {
    if (latestBall === null || voiceMode === 'muted' || isGameFinished) return;
    if (lastSpokenBallRef.current === latestBall) return;
    lastSpokenBallRef.current = latestBall;

    let cancelled = false;
    void playBallCall(latestBall, voiceMode, () => cancelled);

    return () => {
      cancelled = true;
    };
  }, [latestBall, voiceMode, isGameFinished]);

  useEffect(() => {
    const getFullscreenElement = () =>
      document.fullscreenElement ||
      (document as Document & { webkitFullscreenElement?: Element | null })
        .webkitFullscreenElement ||
      null;
    const handleFsChange = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, []);

  useEffect(() => {
    if (!isShuffling) {
      setShuffleFlashSet(new Set());
      return;
    }

    const pickFlashNumbers = () => {
      const next = new Set<number>();
      for (let i = 0; i < 15; i++) {
        const n = Math.floor(Math.random() * 75) + 1;
        if (!calledSet.has(n)) next.add(n);
      }
      setShuffleFlashSet(next);
    };

    pickFlashNumbers();
    const intervalId = window.setInterval(pickFlashNumbers, 85);
    const stopTimerId = window.setTimeout(() => {
      setIsShuffling(false);
    }, 2200);

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(stopTimerId);
    };
  }, [isShuffling, calledSet]);

  const handleTriggerShuffle = () => {
    if (isShuffling || isGameFinished) return;
    unlockCallerAudio();
    if (voiceMode !== 'muted') {
      playShuffleSound(2200);
    }
    onShuffleDeck();
    setIsShuffling(true);
  };

  const toggleFullscreen = async () => {
    try {
      const docEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      if (!document.fullscreenElement && !doc.webkitFullscreenElement) {
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen();
        } else if (docEl.webkitRequestFullscreen) {
          await docEl.webkitRequestFullscreen();
        }
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked inside embedded preview iframes
    }
  };

  const handleCheckSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(checkIdInput.trim());
    if (!checkIdInput.trim() || Number.isNaN(num) || num <= 0) return;

    const isSelectedInRound = selectedCardNumbers.includes(num);
    const card = cartelas.find((c) => c.cardNumber === num) ?? null;

    if (!isSelectedInRound || !card) {
      setCheckModalCardId(null);
      setNotFoundToast({ cardNumber: num, id: Date.now() });
      return;
    }

    setNotFoundToast(null);
    const isWinner = checkCardMatchesWinnerType(card, calledSet, settings.winnerType);
    if (isWinner) {
      unlockCallerAudio();
      void playWinnerAnnouncement(voiceMode);
    }
    setCheckModalCardId(num);
  };

  const checkedCard = useMemo(() => {
    if (checkModalCardId === null) return null;
    if (!selectedCardNumbers.includes(checkModalCardId)) return null;
    return cartelas.find((c) => c.cardNumber === checkModalCardId) ?? null;
  }, [cartelas, checkModalCardId, selectedCardNumbers]);

  const checkedCardHasBingo = checkedCard
    ? checkCardMatchesWinnerType(checkedCard, calledSet, settings.winnerType)
    : false;

  // Theme-specific full-screen container & style classes
  const containerClass = isClassic
    ? 'bg-white text-slate-900'
    : isBlack
      ? 'bg-[#0b0d13] text-white'
      : 'bg-[#141b2a] text-slate-100';

  return (
    <div
      className={`relative w-full flex-1 flex flex-col justify-between px-3 sm:px-6 lg:px-10 pt-2.5 sm:pt-3 pb-4 sm:pb-6 gap-4 transition-colors ${containerClass}`}
    >
      {/* Top-Right Not Found Alert Toast */}
      {notFoundToast && (
        <div
          key={notFoundToast.id}
          role="alert"
          className="fixed top-4 right-4 z-[60] bg-white text-slate-900 border border-slate-200 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 min-w-[230px]"
        >
          <div className="w-7 h-7 rounded-full bg-red-600 text-white flex items-center justify-center shrink-0">
            <AlertCircle className="w-4 h-4" />
          </div>
          <div className="text-sm font-bold leading-snug">
            <div>ካርቴላ ID {notFoundToast.cardNumber}</div>
            <div className="text-xs font-semibold text-red-600">not found</div>
          </div>
          <button
            type="button"
            onClick={() => setNotFoundToast(null)}
            aria-label="Close not found notification"
            className="ml-auto w-6 h-6 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Status Toast */}
      {toastMessage && !notFoundToast && (
        <div
          role="status"
          className="fixed top-[72px] right-4 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-lg shadow-xl flex items-center gap-2 text-xs sm:text-sm font-semibold"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Unified Top Row: Menu Button | Centered Operator Title | Voice + Fullscreen + Night/Day */}
      <div className="flex items-center justify-between gap-2 pb-1">
        <div className="flex items-center gap-2 shrink-0">
          {onToggleMenu && (
            <button
              type="button"
              onClick={onToggleMenu}
              aria-label={isMenuOpen ? 'Collapse navigation menu' : 'Expand navigation menu'}
              aria-expanded={isMenuOpen}
              className={`min-w-[38px] min-h-[38px] -ml-1 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                isClassic
                  ? isMenuOpen
                    ? 'bg-slate-100 text-[#2563eb]'
                    : 'text-slate-900 hover:bg-slate-100'
                  : isMenuOpen
                    ? 'bg-white/15 text-amber-300'
                    : 'text-white hover:bg-white/10'
              }`}
            >
              <Menu className="w-6 h-6" strokeWidth={2.5} />
            </button>
          )}
        </div>

        <div
          className={`font-display text-2xl sm:text-3xl lg:text-[34px] font-black tracking-wide uppercase select-none text-center truncate px-2 ${
            isClassic
              ? 'text-slate-950'
              : isBlack
                ? 'bg-gradient-to-b from-[#fde047] via-[#eab308] to-[#b45309] bg-clip-text text-transparent'
                : 'text-white'
          }`}
        >
          {(operatorDisplayName?.trim() || settings.brandName).toUpperCase()}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChangeVoiceMode(voiceMode === 'muted' ? 'caller' : 'muted')}
            aria-label={voiceMode === 'muted' ? 'Unmute Amharic caller voice' : 'Mute voice'}
            className={`w-9 h-9 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              voiceMode === 'muted'
                ? 'bg-[#334155] text-slate-300 hover:bg-[#475569]'
                : 'bg-[#16a34a] text-white hover:bg-[#15803d]'
            }`}
          >
            {voiceMode === 'muted' ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>

          <select
            aria-label="Amharic voice selection"
            value={voiceMode}
            onChange={(e) => onChangeVoiceMode(e.target.value as VoiceMode)}
            className={`h-9 px-2 rounded-md text-xs font-extrabold cursor-pointer focus:outline-none hidden sm:block ${
              isClassic
                ? 'bg-slate-100 border border-slate-300 text-slate-800'
                : isBlack
                  ? 'bg-gradient-to-b from-[#e6b44c] to-[#b88224] text-black'
                  : 'bg-[#1f2839] border border-white/10 text-slate-200'
            }`}
          >
            <option value="caller" className="bg-[#141b2a] text-white">
              Amharic (Caller)
            </option>
            <option value="muted" className="bg-[#141b2a] text-white">
              Muted
            </option>
          </select>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            title={isFullscreen ? 'Exit fullscreen' : 'Full screen'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className={`w-9 h-9 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              isClassic
                ? 'bg-slate-900 hover:bg-slate-700 text-white'
                : 'bg-[#1e293b] hover:bg-[#334155] text-white border border-white/15'
            }`}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              title={isClassic ? 'Switch to Night mode' : 'Switch to Day mode'}
              aria-label={isClassic ? 'Switch to Night mode' : 'Switch to Day mode'}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isClassic
                  ? 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900'
                  : 'bg-white/10 hover:bg-white/20 border border-white/20 text-[#fde047]'
              }`}
            >
              {isClassic ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Game Info Header Row */}
      <div className="flex flex-wrap items-center gap-2.5">
        <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight mr-1">
          {isBlack ? `GAME ${gameNumber}` : `BINGO GAME #${gameNumber}`}
        </h1>

        {isBlack ? (
          <>
            <span className="px-3 py-1.5 rounded-md bg-gradient-to-b from-[#e6b44c] to-[#b88224] text-black text-xs font-extrabold uppercase tracking-wide whitespace-nowrap">
              {isGameFinished ? 'GAME IS FINISHED' : 'GAME STARTED'}
            </span>
            <span className="px-3 py-1.5 rounded-md bg-gradient-to-b from-[#e6b44c] to-[#b88224] text-black font-mono-num text-xs font-extrabold uppercase whitespace-nowrap">
              BET MONEY {grossBet} BIRR
            </span>
            {!settings.hideWinAmount && (
              <span className="px-3 py-1.5 rounded-md bg-gradient-to-b from-[#e6b44c] to-[#b88224] text-black font-mono-num text-xs font-extrabold uppercase whitespace-nowrap">
                WIN MONEY {winMoney} BIRR
              </span>
            )}
            <span className="px-3 py-1.5 rounded-md bg-gradient-to-b from-[#e6b44c] to-[#b88224] text-black font-mono-num text-xs font-extrabold uppercase whitespace-nowrap">
              {selectedCardNumbers.length} CARTELA SELECTED
            </span>
            <span className="px-3 py-1.5 rounded-md bg-[#991b1b] border border-[#eab308]/60 text-[#fde047] font-mono-num text-xs font-extrabold whitespace-nowrap">
              Called {calledNumbers.length}/75
            </span>
          </>
        ) : isClassic ? (
          <>
            <span className="px-2.5 py-1 rounded bg-[#eab308] text-white font-mono-num text-xs font-bold whitespace-nowrap">
              Bet Money {grossBet} Br
            </span>
            {!settings.hideWinAmount && (
              <span className="px-2.5 py-1 rounded bg-[#b91c1c] text-white font-mono-num text-xs font-bold whitespace-nowrap">
                Win Money {winMoney} Br
              </span>
            )}
            <span className="px-2.5 py-1 rounded bg-[#2563eb] text-white font-mono-num text-xs font-bold whitespace-nowrap">
              {selectedCardNumbers.length} Cartela Selected
            </span>
            <span className="px-2.5 py-1 rounded bg-[#334155] text-white text-xs font-bold whitespace-nowrap">
              {isGameFinished ? 'Game Is Finished' : 'Game Started'}
            </span>
            <span className="px-2.5 py-1 rounded bg-[#16a34a] text-white font-mono-num text-xs font-bold whitespace-nowrap">
              {calledNumbers.length}/75 Called
            </span>
          </>
        ) : (
          <>
            <span className="px-2.5 py-1 rounded bg-[#1f2839] border border-white/10 text-slate-200 font-mono-num text-xs font-bold whitespace-nowrap">
              Bet {grossBet} Br
            </span>
            {!settings.hideWinAmount && (
              <span className="px-2.5 py-1 rounded bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 font-mono-num text-xs font-bold whitespace-nowrap">
                Win {winMoney} Br
              </span>
            )}
            <span className="px-2.5 py-1 rounded bg-[#2563eb] text-white font-mono-num text-xs font-bold whitespace-nowrap">
              {selectedCardNumbers.length} Cartela Selected
            </span>
            <span className="px-2.5 py-1 rounded bg-[#1f2839] text-slate-200 text-xs font-bold whitespace-nowrap">
              {isGameFinished ? 'Game Is Finished' : 'Game Started'}
            </span>
            <span className="px-2.5 py-1 rounded bg-[#16a34a] text-white font-mono-num text-xs font-bold whitespace-nowrap">
              {calledNumbers.length}/75 Called
            </span>
          </>
        )}
      </div>

      {/* 5x15 B-I-N-G-O Board + Right-Side Last Ball */}
      <div className="flex flex-col xl:flex-row xl:items-center gap-6 lg:gap-10 flex-1">
        <div
          className={`flex-1 min-w-0 space-y-2.5 overflow-x-auto pb-2 transition-transform duration-200 ${
            isShuffling ? 'scale-[0.99]' : ''
          }`}
        >
          {BINGO_ROWS.map((row) => (
            <div key={row.letter} className="flex items-center gap-2.5 sm:gap-3.5 min-w-[660px]">
              {/* Letter Badge */}
              {isBlack ? (
                <div className="w-11 h-11 sm:w-[52px] sm:h-[52px] lg:w-[54px] lg:h-[54px] rounded-md bg-gradient-to-b from-[#e6b44c] to-[#b88224] border border-[#fde68a]/50 text-black font-display font-black text-lg sm:text-xl flex items-center justify-center shrink-0 shadow">
                  {row.letter}
                </div>
              ) : isClassic ? (
                <div
                  className={`w-11 h-11 sm:w-[52px] sm:h-[52px] lg:w-[54px] lg:h-[54px] rounded-full ${row.classicCircleBg} text-white font-display font-black text-lg sm:text-xl flex items-center justify-center shrink-0 shadow-sm`}
                >
                  {row.letter}
                </div>
              ) : (
                <div className="w-11 h-11 sm:w-[52px] sm:h-[52px] lg:w-[54px] lg:h-[54px] rounded-lg bg-[#2563eb] text-white font-display font-black text-lg sm:text-xl flex items-center justify-center shrink-0">
                  {row.letter}
                </div>
              )}

              {/* 15 Number Tiles */}
              <div className="grid grid-cols-15 gap-1.5 sm:gap-2 flex-1">
                {Array.from({ length: 15 }, (_, idx) => {
                  const num = row.start + idx;
                  const isCalled = calledSet.has(num);
                  const isLatest = latestBall === num;
                  const isFlashing = shuffleFlashSet.has(num);

                  let cellClass = '';
                  if (isBlack) {
                    cellClass = isLatest
                      ? 'bg-gradient-to-b from-[#fde047] via-[#eab308] to-[#ca8a04] border-[#fef08a] text-black font-extrabold ring-2 ring-yellow-300 scale-[1.05] shadow-[0_0_12px_rgba(234,179,8,0.65)]'
                      : isCalled
                        ? 'bg-gradient-to-b from-[#fbbf24] to-[#d97706] border-[#fde68a]/80 text-black font-extrabold shadow-sm'
                        : isFlashing
                          ? 'bg-[#fde047] border-white text-black font-extrabold scale-[1.06] shadow-md'
                          : 'bg-[#991b1b] border-[#ef4444]/50 text-white font-extrabold';
                  } else if (isClassic) {
                    cellClass = isCalled
                      ? 'bg-black text-white border-black font-extrabold shadow-sm'
                      : isFlashing
                        ? 'bg-amber-400 text-black border-amber-500 font-extrabold scale-[1.06] shadow-md'
                        : 'bg-white text-slate-950 border-slate-300 font-extrabold';
                  } else {
                    cellClass = isLatest
                      ? 'bg-emerald-500 text-white border-emerald-300 font-extrabold ring-2 ring-emerald-300/60 scale-[1.05]'
                      : isCalled
                        ? 'bg-[#2563eb] text-white border-blue-400/50 font-extrabold'
                        : isFlashing
                          ? 'bg-blue-400 text-black border-white font-extrabold scale-[1.06]'
                          : 'bg-[#0e1420] text-white border-white/15 font-extrabold';
                  }

                  return (
                    <div
                      key={num}
                      className={`h-11 sm:h-[52px] lg:h-[54px] rounded-md border font-mono-num text-sm sm:text-base lg:text-[19px] xl:text-[21px] leading-none flex items-center justify-center transition-all duration-75 ${cellClass}`}
                    >
                      {num}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Right Side: Last Ball Circle + Recent 2 Call Boxes */}
        <div className="xl:w-[210px] shrink-0 flex flex-row xl:flex-col items-center justify-center gap-4 py-1">
          {latestBall !== null ? (
            <div
              className={`w-32 h-32 sm:w-40 sm:h-40 rounded-full flex flex-col items-center justify-center shadow-lg transition-colors ${
                isBlack
                  ? 'bg-gradient-to-b from-[#fde047] via-[#eab308] to-[#b45309] border-4 border-[#fef08a] text-black shadow-[0_0_26px_rgba(234,179,8,0.4)]'
                  : isClassic
                    ? `${getClassicBallColorBg(latestBall)} text-white`
                    : 'bg-black border-[4px] border-white ring-2 ring-blue-500/60 text-white'
              }`}
            >
              <span
                className={`font-display text-xl sm:text-2xl font-extrabold leading-none ${
                  !isBlack && !isClassic ? 'text-blue-400' : ''
                }`}
              >
                {getBingoLetter(latestBall)}
              </span>
              <span className="font-mono-num text-5xl sm:text-6xl font-extrabold leading-none mt-1">
                {latestBall}
              </span>
            </div>
          ) : (
            <div
              className={`w-32 h-32 sm:w-40 sm:h-40 rounded-full border-2 border-dashed flex items-center justify-center ${
                isClassic
                  ? 'bg-slate-100 border-slate-300 text-slate-400'
                  : isBlack
                    ? 'border-[#eab308]/40 bg-[#141821] text-[#eab308]/50'
                    : 'border-white/15 bg-[#0e1420] text-slate-500'
              }`}
            >
              <span className="font-mono-num text-3xl font-bold">--</span>
            </div>
          )}

          {/* Two recent call boxes below Last Ball */}
          <div className="flex items-center justify-center gap-2.5 min-h-[44px]">
            {recentTwoBalls.map((num) => (
              <div
                key={num}
                className={`min-w-[64px] h-11 px-3.5 rounded-md font-mono-num text-sm sm:text-base font-extrabold flex items-center justify-center shadow-sm ${
                  isBlack
                    ? 'bg-gradient-to-b from-[#e6b44c] to-[#b88224] border border-[#fde68a]/60 text-black'
                    : isClassic
                      ? `${getClassicBallColorBg(num)} text-white`
                      : 'bg-[#2563eb] text-white'
                }`}
              >
                {getBingoLetter(num)}
                {num}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Controls & Win Amount Graphic */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 pt-2">
        {isGameFinished ? (
          <div>
            <button
              type="button"
              onClick={onCreateNewGame}
              className={`min-h-[44px] px-5 py-2.5 rounded-lg text-sm font-extrabold inline-flex items-center gap-2 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isBlack
                  ? 'bg-gradient-to-b from-[#e6b44c] to-[#b88224] hover:from-[#f0c05a] text-black'
                  : 'bg-[#d97706] hover:bg-[#b45309] text-white'
              }`}
            >
              <PlusCircle className="w-4 h-4" />
              <span>Create New Game</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* 4 Control Buttons */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onToggleAutoCall}
                className={`min-w-[132px] min-h-[42px] px-4 py-2 rounded-lg text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isBlack
                    ? isAutoCalling
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-black'
                      : 'bg-gradient-to-b from-[#e6b44c] to-[#b88224] hover:from-[#f0c05a] text-black'
                    : isAutoCalling
                      ? 'bg-amber-600 hover:bg-amber-500 text-white'
                      : 'bg-[#16a34a] hover:bg-[#15803d] text-white'
                }`}
              >
                {isBlack
                  ? isAutoCalling
                    ? 'Auto Call On'
                    : 'Auto Call Off'
                  : isAutoCalling
                    ? 'Stop Auto Call'
                    : 'Start Auto Call'}
              </button>

              <button
                type="button"
                onClick={onNextBall}
                disabled={calledNumbers.length >= 75}
                className={`min-w-[110px] min-h-[42px] px-4 py-2 rounded-lg disabled:opacity-40 text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isBlack
                    ? 'bg-gradient-to-b from-[#e6b44c] to-[#b88224] hover:from-[#f0c05a] text-black'
                    : 'bg-[#2563eb] hover:bg-[#1d4ed8] text-white'
                }`}
              >
                Next
              </button>

              <button
                type="button"
                onClick={() => onFinish()}
                className={`min-w-[110px] min-h-[42px] px-4 py-2 rounded-lg text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isBlack
                    ? 'bg-gradient-to-b from-[#e6b44c] to-[#b88224] hover:from-[#f0c05a] text-black'
                    : 'bg-[#3b82f6] hover:bg-[#2563eb] text-white'
                }`}
              >
                Finish
              </button>

              <button
                type="button"
                onClick={handleTriggerShuffle}
                disabled={isShuffling}
                className={`min-w-[110px] min-h-[42px] px-4 py-2 rounded-lg disabled:opacity-70 text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isBlack
                    ? 'bg-gradient-to-b from-[#e6b44c] to-[#b88224] hover:from-[#f0c05a] text-black'
                    : 'bg-[#a855f7] hover:bg-[#9333ea] text-white'
                }`}
              >
                <Shuffle className={`w-3.5 h-3.5 ${isShuffling ? 'animate-spin' : ''}`} />
                <span>{isShuffling ? 'Shuffling...' : 'Shuffle'}</span>
              </button>
            </div>

            {/* Slider + Enter ID + Check */}
            <div className="flex flex-wrap items-center gap-4">
              <div className="w-40 space-y-1">
                <input
                  type="range"
                  min={2}
                  max={15}
                  value={settings.callIntervalSeconds}
                  aria-label="Auto call interval in seconds"
                  onChange={(e) => onChangeInterval(Number(e.target.value))}
                  className={`w-full cursor-pointer ${
                    isBlack ? 'accent-[#eab308]' : 'accent-[#2563eb]'
                  }`}
                />
                <p className={`text-xs font-medium ${isClassic ? 'text-slate-600' : 'text-slate-300'}`}>
                  Auto Call{' '}
                  <span
                    className={`font-mono-num font-bold ${isBlack ? 'text-[#fde047]' : ''}`}
                  >
                    {settings.callIntervalSeconds}
                  </span>{' '}
                  Seconds
                </p>
              </div>

              <form onSubmit={handleCheckSubmit} className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={checkIdInput}
                  onChange={(e) => setCheckIdInput(e.target.value)}
                  placeholder={isBlack ? 'Enter ID' : 'Enter Cartela #ID'}
                  aria-label="Enter Cartela ID"
                  className={`w-40 min-h-[40px] px-3 py-1.5 rounded-md border text-sm font-mono-num font-bold focus:outline-none focus:ring-2 ${
                    isClassic
                      ? 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:ring-blue-500'
                      : isBlack
                        ? 'bg-white border-white/20 text-black placeholder:text-slate-500 focus:ring-[#eab308]'
                        : 'bg-[#0e1420] border-white/15 text-white placeholder:text-slate-500 focus:ring-blue-500'
                  }`}
                />
                <button
                  type="submit"
                  className={`min-h-[40px] px-4 py-1.5 rounded-md text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isBlack
                      ? 'bg-gradient-to-b from-[#e6b44c] to-[#b88224] hover:from-[#f0c05a] text-black'
                      : 'bg-[#3b82f6] hover:bg-[#2563eb] text-white'
                  }`}
                >
                  Check
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Bottom Right: Win Money + Cash Graphic (hidden when Hide Win Amount = Yes) */}
        {!settings.hideWinAmount && (
          <div className="flex items-center justify-end gap-3 shrink-0">
            <div className="text-right">
              <p
                className={`text-xs font-bold ${
                  isClassic ? 'text-[#16a34a]' : isBlack ? 'text-slate-300' : 'text-emerald-400'
                }`}
              >
                Win Money
              </p>
              <p
                className={`font-mono-num text-2xl font-extrabold leading-tight ${
                  isClassic ? 'text-[#16a34a]' : 'text-white'
                }`}
              >
                {winMoney} BIRR
              </p>
            </div>
            <CashStackGraphic />
          </div>
        )}
      </div>

      {/* Cartela Check / Winner Modal */}
      {checkModalCardId !== null && checkedCard && (
        <>
          {checkedCardHasBingo && <WinnerConfettiCanvas />}
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="board-check-title"
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          >
            <div className="relative z-10 w-full max-w-[420px] bg-white text-slate-900 border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Cartela #{checkedCard.cardNumber}
                </span>
                <button
                  type="button"
                  onClick={() => setCheckModalCardId(null)}
                  aria-label="Close modal"
                  className="w-8 h-8 rounded-lg hover:bg-red-50 text-red-500 hover:text-red-600 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" strokeWidth={2.5} />
                </button>
              </div>

              {checkedCardHasBingo ? (
                <div className="text-center space-y-1">
                  <h2
                    id="board-check-title"
                    className="font-display text-3xl sm:text-[34px] font-black tracking-tight text-slate-900 leading-tight"
                  >
                    Card #{checkedCard.cardNumber} አሸንፏል
                  </h2>
                </div>
              ) : (
                <div className="text-center space-y-1">
                  <h2
                    id="board-check-title"
                    className="font-display text-3xl sm:text-[34px] font-black tracking-tight text-slate-900 leading-tight"
                  >
                    Card #{checkedCard.cardNumber}{' '}
                    <span className="text-red-600">አላሸነፈም</span>
                  </h2>
                </div>
              )}

              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 5 }, (_, rowIdx) =>
                  Array.from({ length: 5 }, (_, colIdx) => {
                    const num = checkedCard.columns[colIdx][rowIdx];
                    const isFree = colIdx === 2 && rowIdx === 2;
                    const isHit = isFree || calledSet.has(num);
                    return (
                      <div
                        key={`${colIdx}-${rowIdx}`}
                        className={`h-11 rounded-lg font-mono-num text-sm font-extrabold flex items-center justify-center transition-colors ${
                          isHit
                            ? 'bg-[#10b981] text-white shadow-sm'
                            : 'bg-slate-100 text-slate-800 border border-slate-200'
                        }`}
                      >
                        {isFree ? 'FREE' : num}
                      </div>
                    );
                  })
                )}
              </div>

              {checkedCardHasBingo ? (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const winningCardNum = checkedCard.cardNumber;
                      setCheckModalCardId(null);
                      setCheckIdInput('');
                      if (!isGameFinished) {
                        onFinish(winningCardNum);
                      }
                    }}
                    className="min-h-[42px] px-6 py-2 rounded-lg bg-[#0ea5e9] hover:bg-[#0284c7] text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
                  >
                    Declare Winner
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-500 truncate max-w-[220px]">
                    Pattern: {activePatternLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCheckModalCardId(null)}
                    className="min-h-[38px] px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Minus,
  Plus,
  UserCheck,
  X,
} from 'lucide-react';
import { AppSettings, CartelaCard, GameHistoryEntry, MenuOptionId } from '../types/bingo';
import {
  clearActiveGameSession,
  readActiveGameSession,
  saveActiveGameSession,
} from '../utils/activeGameStorage';
import {
  playPreparedBallSync,
  prefetchUpcomingCalls,
  prepareBallCall,
  stopCallerAudio,
  unlockCallerAudio,
  VoiceMode,
  warmAllBallCalls,
} from '../utils/callerAudio';
import { checkCardMatchesWinnerType, WINNER_PATTERNS } from '../utils/patterns';
import { GameBoardView } from './GameBoardView';

interface PlayBingoViewProps {
  operatorUserId: string;
  cartelas: CartelaCard[];
  settings: AppSettings;
  gamesPlayed: number;
  bonusPlayed: number;
  selectedCardNumbers: number[];
  onChangeSelectedCards: (numbers: number[]) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRecordGame: (entry: GameHistoryEntry) => void;
  onUpdateGame: (id: string, patch: Partial<GameHistoryEntry>) => void;
  onNavigate: (tab: MenuOptionId) => void;
  onAuthorizeRoundStart?: (params: {
    cardCount: number;
    stakeAmount: number;
    commissionPercent: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onActiveBoardChange?: (isActive: boolean) => void;
}

const LETTERS = ['B', 'I', 'N', 'G', 'O'] as const;

function createShuffledBalls(): number[] {
  const arr = Array.from({ length: 75 }, (_, i) => i + 1);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function PlayBingoView({
  operatorUserId,
  cartelas,
  settings,
  gamesPlayed,
  bonusPlayed,
  selectedCardNumbers,
  onChangeSelectedCards,
  onUpdateSettings,
  onRecordGame,
  onUpdateGame,
  onNavigate,
  onAuthorizeRoundStart,
  onActiveBoardChange,
}: PlayBingoViewProps) {
  const [restoredSession] = useState(() => readActiveGameSession(operatorUserId));
  const [hasActiveRound, setHasActiveRound] = useState<boolean>(() => Boolean(restoredSession));
  const [activeGameNumber, setActiveGameNumber] = useState<number>(
    () => restoredSession?.gameNumber ?? gamesPlayed + 1
  );
  const [roundSelectedCards, setRoundSelectedCards] = useState<number[]>(
    () => restoredSession?.selectedCardNumbers ?? []
  );
  const [isGameFinished, setIsGameFinished] = useState(false);
  const [isReturningToSetup, setIsReturningToSetup] = useState(false);
  const [isStartingGame, setIsStartingGame] = useState(false);
  const [isAuthorizingStart, setIsAuthorizingStart] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [calledNumbers, setCalledNumbers] = useState<number[]>([]);
  const [ballQueue, setBallQueue] = useState<number[]>(
    () => restoredSession?.ballQueue ?? createShuffledBalls()
  );
  const [voiceMode, setVoiceMode] = useState<VoiceMode>(
    () => restoredSession?.voiceMode ?? (settings.soundEnabled ? 'caller' : 'muted')
  );
  const [isAutoCalling, setIsAutoCalling] = useState<boolean>(false);
  const [copied, setCopied] = useState(false);
  const [showHouseDetails, setShowHouseDetails] = useState(false);
  const [bonusNumberInput, setBonusNumberInput] = useState<string>(
    () => restoredSession?.bonusNumberInput ?? ''
  );
  const [evenOddPick, setEvenOddPick] = useState<'none' | 'even' | 'odd'>(
    () => restoredSession?.evenOddPick ?? 'none'
  );
  const roundStartedAtRef = useRef<string>(restoredSession?.startedAt ?? new Date().toISOString());
  const roundIdRef = useRef<string | null>(restoredSession?.roundId ?? null);
  const committedCountRef = useRef<number>(
    Math.max(restoredSession?.committedCalledCount ?? 0, restoredSession?.calledNumbers.length ?? 0)
  );
  const hasRecordedCurrentRoundRef = useRef<boolean>(Boolean(restoredSession?.roundId));
  const isDrawingBallRef = useRef<boolean>(false);
  const activeRoundRef = useRef<boolean>(false);

  // Fast ID modal state
  const [isFastIdOpen, setIsFastIdOpen] = useState(false);
  const [fastIdInput, setFastIdInput] = useState('');
  const [fastIdError, setFastIdError] = useState<string | null>(null);

  // Cartela Check modal state
  const [isCheckOpen, setIsCheckOpen] = useState(false);
  const [checkInput, setCheckInput] = useState('');

  const calledSet = useMemo(() => new Set(calledNumbers), [calledNumbers]);

  const recentSelectedBalls = useMemo(
    () => selectedCardNumbers.slice(-5),
    [selectedCardNumbers]
  );

  const savedSortedCartelas = useMemo(
    () => [...cartelas].sort((a, b) => a.cardNumber - b.cardNumber),
    [cartelas]
  );

  const grossPool = selectedCardNumbers.length * settings.stakeAmount;
  const houseAmount = (grossPool * settings.commissionPercent) / 100;
  const winBirr = Math.max(0, grossPool - houseAmount);

  const upcomingBalls = useMemo(
    () => ballQueue.slice(calledNumbers.length, calledNumbers.length + 12),
    [ballQueue, calledNumbers.length]
  );

  activeRoundRef.current = hasActiveRound && !isGameFinished;

  const drawNextNumber = async () => {
    if (isDrawingBallRef.current || !activeRoundRef.current) return;
    if (calledNumbers.length >= ballQueue.length) {
      setIsAutoCalling(false);
      return;
    }

    const nextBall = ballQueue[calledNumbers.length];
    unlockCallerAudio();
    isDrawingBallRef.current = true;

    try {
      if (voiceMode !== 'muted') {
        await prepareBallCall(nextBall, voiceMode, 3500);
      }
      if (!activeRoundRef.current) return;

      if (voiceMode !== 'muted') {
        playPreparedBallSync(nextBall, voiceMode);
      }
      setCalledNumbers((prev) => {
        if (prev.length >= ballQueue.length || prev.includes(nextBall)) {
          return prev;
        }
        return [...prev, nextBall];
      });
    } finally {
      isDrawingBallRef.current = false;
    }
  };

  const handleShuffleDeck = () => {
    setBallQueue((prev) => {
      const protectedCount = Math.max(calledNumbers.length, committedCountRef.current);
      const head = prev.slice(0, protectedCount);
      const tail = [...prev.slice(protectedCount)];
      for (let i = tail.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [tail[i], tail[j]] = [tail[j], tail[i]];
      }
      prefetchUpcomingCalls(tail.slice(0, 12), voiceMode);
      return [...head, ...tail];
    });
  };

  useEffect(() => {
    if (!hasActiveRound || isGameFinished || !isAutoCalling) return;
    if (calledNumbers.length >= 75) {
      setIsAutoCalling(false);
      return;
    }

    const timer = window.setTimeout(() => {
      void drawNextNumber();
    }, settings.callIntervalSeconds * 1000);

    return () => window.clearTimeout(timer);
  }, [
    hasActiveRound,
    isGameFinished,
    isAutoCalling,
    settings.callIntervalSeconds,
    calledNumbers.length,
    voiceMode,
  ]);

  // Clear 3-card error automatically once 3 or more cards are selected
  useEffect(() => {
    if (selectedCardNumbers.length >= 3 && startError) {
      setStartError(null);
    }
  }, [selectedCardNumbers.length, startError]);

  // Keep voiceMode synced with persisted soundEnabled setting when idle
  useEffect(() => {
    if (!hasActiveRound) {
      setVoiceMode(settings.soundEnabled ? 'caller' : 'muted');
    }
  }, [settings.soundEnabled, hasActiveRound]);

  // Report whether the full-screen GameBoardView is currently visible
  const isBoardVisible = hasActiveRound && !isStartingGame && !isReturningToSetup;
  useEffect(() => {
    onActiveBoardChange?.(isBoardVisible);
    return () => {
      onActiveBoardChange?.(false);
    };
  }, [isBoardVisible, onActiveBoardChange]);

  // Persist active unfinished game continuously so page reloads or tab switches preserve the exact called-number sequence
  useEffect(() => {
    if (!hasActiveRound || isGameFinished) return;
    const committedCount = Math.max(committedCountRef.current, calledNumbers.length);
    committedCountRef.current = committedCount;
    saveActiveGameSession(operatorUserId, {
      roundId: roundIdRef.current ?? undefined,
      gameNumber: activeGameNumber,
      selectedCardNumbers: roundSelectedCards,
      calledNumbers: ballQueue.slice(0, committedCount),
      committedCalledCount: committedCount,
      ballQueue,
      voiceMode,
      isAutoCalling,
      bonusNumberInput,
      evenOddPick,
      startedAt: roundStartedAtRef.current,
    });
  }, [
    operatorUserId,
    hasActiveRound,
    isGameFinished,
    activeGameNumber,
    roundSelectedCards,
    calledNumbers,
    ballQueue,
    voiceMode,
    isAutoCalling,
    bonusNumberInput,
    evenOddPick,
  ]);

  // Pre-warm remaining uncalled ball audio when a round starts or resumes after reload
  useEffect(() => {
    if (!hasActiveRound || isGameFinished || voiceMode === 'muted') return;
    warmAllBallCalls(ballQueue.slice(calledNumbers.length), voiceMode);
  }, [hasActiveRound, isGameFinished, voiceMode]);

  // Animate brief 3-dot pre-game loader matching the video before entering GameBoardView
  useEffect(() => {
    if (!isStartingGame) return;

    const timer = window.setTimeout(() => {
      setIsStartingGame(false);
      setHasActiveRound(true);
    }, 850);

    return () => window.clearTimeout(timer);
  }, [isStartingGame]);

  const handleCopyUserId = async () => {
    try {
      await navigator.clipboard.writeText(settings.userId);
    } catch {
      // Clipboard fallback ignored cleanly in restricted iframes
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleToggleCard = (cardNumber: number) => {
    if (selectedCardNumbers.includes(cardNumber)) {
      onChangeSelectedCards(selectedCardNumbers.filter((n) => n !== cardNumber));
    } else {
      onChangeSelectedCards([...selectedCardNumbers, cardNumber]);
    }
  };

  const handleStepBet = (delta: number) => {
    onUpdateSettings({ stakeAmount: Math.max(0, settings.stakeAmount + delta) });
  };

  const handleStartGame = async () => {
    if (isAuthorizingStart) return;
    if (selectedCardNumbers.length < 3) {
      setStartError(
        `Please select at least 3 cards to start the game (${selectedCardNumbers.length}/3 selected).`
      );
      return;
    }

    unlockCallerAudio();

    if (onAuthorizeRoundStart) {
      setIsAuthorizingStart(true);
      setStartError(null);
      try {
        const authResult = await onAuthorizeRoundStart({
          cardCount: selectedCardNumbers.length,
          stakeAmount: settings.stakeAmount,
          commissionPercent: settings.commissionPercent,
        });
        if (!authResult.ok) {
          setStartError(authResult.error || 'Unable to start game. Check your account balance or status.');
          return;
        }
      } catch {
        setStartError('Failed to verify account balance. Please try again.');
        return;
      } finally {
        setIsAuthorizingStart(false);
      }
    }

    const freshQueue = createShuffledBalls();
    const nextGameNum = gamesPlayed + 1;
    const roundCards = [...selectedCardNumbers];
    const startedAt = new Date().toISOString();
    const roundId = `game-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    roundStartedAtRef.current = startedAt;
    roundIdRef.current = roundId;
    committedCountRef.current = 0;
    hasRecordedCurrentRoundRef.current = true;

    // Record profit & accounting immediately when Start Game is pressed (without waiting for Finish)
    onRecordGame({
      id: roundId,
      playedAt: startedAt,
      cartelaCount: roundCards.length,
      stakeAmount: settings.stakeAmount,
      commissionPercent: settings.commissionPercent,
      calledCount: 0,
      winnerCardNumber: null,
    });

    setActiveGameNumber(nextGameNum);
    setRoundSelectedCards(roundCards);
    setBallQueue(freshQueue);
    prefetchUpcomingCalls(freshQueue.slice(0, 12), voiceMode);
    warmAllBallCalls(freshQueue.slice(12), voiceMode);

    saveActiveGameSession(operatorUserId, {
      roundId,
      gameNumber: nextGameNum,
      selectedCardNumbers: roundCards,
      calledNumbers: [],
      committedCalledCount: 0,
      ballQueue: freshQueue,
      voiceMode,
      isAutoCalling: false,
      bonusNumberInput,
      evenOddPick,
      startedAt,
    });

    setStartError(null);
    setCalledNumbers([]);
    setIsAutoCalling(false);
    setIsGameFinished(false);
    setIsStartingGame(true);
  };

  const handleFinishGame = (declaredWinnerCardNumber?: number) => {
    stopCallerAudio();
    clearActiveGameSession(operatorUserId);
    setIsAutoCalling(false);
    setIsGameFinished(true);

    const finalCalledCount = Math.max(calledNumbers.length, committedCountRef.current);
    const winnerCardNumber =
      typeof declaredWinnerCardNumber === 'number'
        ? declaredWinnerCardNumber
        : (roundSelectedCards[0] ?? selectedCardNumbers[0] ?? null);

    if (hasRecordedCurrentRoundRef.current && roundIdRef.current) {
      onUpdateGame(roundIdRef.current, {
        calledCount: finalCalledCount,
        winnerCardNumber,
      });
    } else if (!hasRecordedCurrentRoundRef.current) {
      const fallbackId = `game-${Date.now()}`;
      roundIdRef.current = fallbackId;
      hasRecordedCurrentRoundRef.current = true;
      onRecordGame({
        id: fallbackId,
        playedAt: new Date().toISOString(),
        cartelaCount: roundSelectedCards.length || selectedCardNumbers.length,
        stakeAmount: settings.stakeAmount,
        commissionPercent: settings.commissionPercent,
        calledCount: finalCalledCount,
        winnerCardNumber,
      });
    }
  };

  const handleCreateNewGame = () => {
    clearActiveGameSession(operatorUserId);
    setIsReturningToSetup(true);
    window.setTimeout(() => {
      const finalCalledCount = Math.max(calledNumbers.length, committedCountRef.current);
      if (hasRecordedCurrentRoundRef.current && roundIdRef.current && !isGameFinished) {
        onUpdateGame(roundIdRef.current, {
          calledCount: finalCalledCount,
        });
      } else if (!hasRecordedCurrentRoundRef.current) {
        hasRecordedCurrentRoundRef.current = true;
        onRecordGame({
          id: `game-${Date.now()}`,
          playedAt: new Date().toISOString(),
          cartelaCount: roundSelectedCards.length || selectedCardNumbers.length,
          stakeAmount: settings.stakeAmount,
          commissionPercent: settings.commissionPercent,
          calledCount: finalCalledCount,
          winnerCardNumber: roundSelectedCards[0] ?? selectedCardNumbers[0] ?? null,
        });
      }

      roundIdRef.current = null;
      committedCountRef.current = 0;
      hasRecordedCurrentRoundRef.current = false;
      setIsReturningToSetup(false);
      setIsGameFinished(false);
      setHasActiveRound(false);
      setCalledNumbers([]);
      setRoundSelectedCards([]);
    }, 650);
  };

  const handleFastIdSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFastIdError(null);
    const num = Number(fastIdInput.trim());
    if (!fastIdInput.trim() || Number.isNaN(num) || num <= 0) {
      setFastIdError('Enter a valid card number.');
      return;
    }

    const exists = cartelas.some((c) => c.cardNumber === num);
    if (!exists) {
      setFastIdError(`Card #${num} is not in Card List yet. Add it in Add Card first.`);
      return;
    }

    if (!selectedCardNumbers.includes(num)) {
      onChangeSelectedCards([...selectedCardNumbers, num]);
    }
    setFastIdInput('');
    setIsFastIdOpen(false);
  };

  const checkedCard = useMemo(() => {
    const num = Number(checkInput.trim());
    if (!checkInput.trim() || Number.isNaN(num)) return null;
    return cartelas.find((c) => c.cardNumber === num) ?? null;
  }, [cartelas, checkInput]);

  const checkedCardHasBingo = checkedCard
    ? checkCardMatchesWinnerType(checkedCard, calledSet, settings.winnerType)
    : false;

  const activePatternLabel = useMemo(
    () => WINNER_PATTERNS.find((p) => p.id === settings.winnerType)?.label ?? '1 Pattern',
    [settings.winnerType]
  );

  const getBallNumberClass = (num: number) => {
    const digits = String(num).length;
    if (digits >= 4) return 'text-[13px] sm:text-[16px] md:text-[18px]';
    if (digits === 3) return 'text-[15px] sm:text-[19px] md:text-[21px]';
    return 'text-[18px] sm:text-[22px] md:text-[25px]';
  };

  if (isStartingGame) {
    const dotDelays = ['[animation-delay:0ms]', '[animation-delay:140ms]', '[animation-delay:280ms]'];
    return (
      <section className="bg-white border border-slate-200 rounded-xl min-h-[380px] flex flex-col items-center justify-center gap-4 shadow-sm">
        <div className="flex items-center gap-2.5" aria-label="Starting Bingo game">
          {dotDelays.map((delayClass, idx) => (
            <span
              key={idx}
              className={`w-3.5 h-3.5 rounded-full bg-[#e11d48] animate-bounce [animation-duration:650ms] ${delayClass}`}
            />
          ))}
        </div>
        <p className="text-xs text-slate-500 font-medium">
          Starting Game #{gamesPlayed + 1}...
        </p>
      </section>
    );
  }

  if (isReturningToSetup) {
    const dotDelays = ['[animation-delay:0ms]', '[animation-delay:140ms]', '[animation-delay:280ms]'];
    return (
      <section className="bg-white border border-slate-200 rounded-xl min-h-[380px] flex items-center justify-center shadow-sm">
        <div className="flex items-center gap-2.5" aria-label="Creating new game">
          {dotDelays.map((delayClass, idx) => (
            <span
              key={idx}
              className={`w-3 h-3 rounded-full bg-[#e11d48] animate-bounce [animation-duration:650ms] ${delayClass}`}
            />
          ))}
        </div>
      </section>
    );
  }

  if (hasActiveRound) {
    const activeCards =
      roundSelectedCards.length > 0 ? roundSelectedCards : selectedCardNumbers;

    return (
      <GameBoardView
        gameNumber={activeGameNumber}
        cartelas={cartelas}
        selectedCardNumbers={activeCards}
        calledNumbers={calledNumbers}
        upcomingBalls={upcomingBalls}
        voiceMode={voiceMode}
        onChangeVoiceMode={(nextMode) => {
          unlockCallerAudio();
          if (nextMode === 'muted') stopCallerAudio();
          setVoiceMode(nextMode);
          onUpdateSettings({ soundEnabled: nextMode !== 'muted' });
        }}
        settings={settings}
        isAutoCalling={isAutoCalling}
        isGameFinished={isGameFinished}
        isResumed={Boolean(restoredSession)}
        onToggleAutoCall={() => {
          unlockCallerAudio();
          setIsAutoCalling((prev) => !prev);
        }}
        onNextBall={() => {
          void drawNextNumber();
        }}
        onShuffleDeck={handleShuffleDeck}
        onFinish={handleFinishGame}
        onCreateNewGame={handleCreateNewGame}
        onChangeInterval={(seconds) => onUpdateSettings({ callIntervalSeconds: seconds })}
      />
    );
  }

  return (
    <div className="play-bingo-pane">
      {/* Fixed Top Play Setup Panel (User ID through Start Game & Selected Cards header) */}
      <section className="play-bingo-fixed-top px-2.5 sm:px-3 md:pl-3 md:pr-2 pt-2 sm:pt-3 pb-2 space-y-2 sm:space-y-2.5">
        {/* 1. User ID & Copy Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm min-w-0">
            <span className="text-slate-600 font-medium whitespace-nowrap">Your User ID:</span>
            <span className="font-mono-num text-[12px] sm:text-sm font-semibold text-[#2563eb] break-all">
              {settings.userId}
            </span>
          </div>

          <button
            type="button"
            onClick={handleCopyUserId}
            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-600" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        {/* 2. Realtime Collection Checkbox */}
        <div>
          <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.realtimeCollection}
              onChange={(e) => onUpdateSettings({ realtimeCollection: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300 accent-[#2563eb] cursor-pointer"
            />
            <span>Realtime Collection (optional)</span>
          </label>
        </div>

        {/* 3. Selected Card Black Balls (reserved space between Realtime Collection and Games Played) */}
        <div className="play-bingo-balls-row" aria-live="polite">
          {recentSelectedBalls.map((num) => (
            <div key={num} className="play-bingo-ball">
              <span className={`play-bingo-ball-num ${getBallNumberClass(num)}`}>
                {num}
              </span>
            </div>
          ))}
        </div>

        {/* 4. Games Played & Bonus Played */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-900">Games Played:</span>
            <span className="font-mono-num font-bold text-[#2563eb]">{gamesPlayed}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-900">Bonus Played:</span>
            <span className="font-mono-num font-bold text-emerald-600">{bonusPlayed}</span>
          </div>
        </div>

        {/* 5 & 6. Combined Bet/Win/House & Action Buttons Row (single line on desktop, compact matching video) */}
        <div className="play-bingo-controls-row text-xs sm:text-[13px]">
          <div className="play-bingo-bet-group">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-700 font-medium whitespace-nowrap">Bet Birr:</span>
              <div className="inline-flex items-center rounded-md border border-slate-300 bg-white overflow-hidden">
                <button
                  type="button"
                  aria-label="Decrease Bet Birr"
                  onClick={() => handleStepBet(-5)}
                  className="w-7 h-7 sm:w-8 sm:h-8 bg-slate-100 hover:bg-slate-200 text-red-600 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" strokeWidth={2.5} />
                </button>
                <input
                  type="number"
                  min={0}
                  aria-label="Bet Birr amount"
                  value={settings.stakeAmount}
                  onChange={(e) =>
                    onUpdateSettings({ stakeAmount: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-11 sm:w-12 h-7 sm:h-8 bg-white text-center font-mono-num text-xs sm:text-[13px] font-bold text-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="Increase Bet Birr"
                  onClick={() => handleStepBet(5)}
                  className="w-7 h-7 sm:w-8 sm:h-8 bg-slate-100 hover:bg-slate-200 text-emerald-600 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                </button>
              </div>
            </div>

            {!settings.hideWinAmount && (
              <div className="flex items-center gap-1.5">
                <span className="text-slate-700 font-medium whitespace-nowrap">Win Birr:</span>
                <div className="min-w-[60px] sm:min-w-[68px] h-7 sm:h-8 px-2 rounded-md bg-emerald-50 border border-emerald-200 font-mono-num text-xs sm:text-[13px] font-bold text-emerald-700 flex items-center justify-center">
                  {winBirr.toFixed(2)}
                </div>
              </div>
            )}

            <div className="flex items-center gap-1">
              <span className="text-slate-700 font-medium whitespace-nowrap">House</span>
              <button
                type="button"
                onClick={() => setShowHouseDetails((prev) => !prev)}
                aria-label={showHouseDetails ? 'Hide house commission' : 'Show house commission'}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-md hover:bg-slate-100 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
              >
                {showHouseDetails ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
              {showHouseDetails && (
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="House commission percentage"
                    value={settings.commissionPercent}
                    onChange={(e) =>
                      onUpdateSettings({ commissionPercent: Number(e.target.value) })
                    }
                    className="h-7 px-1.5 rounded-md bg-white border border-amber-400 font-mono-num text-xs font-semibold text-amber-700 focus:outline-none cursor-pointer"
                  >
                    {[0, 10, 15, 20, 25, 30].map((pct) => (
                      <option key={pct} value={pct} className="bg-white text-slate-900">
                        {pct}%
                      </option>
                    ))}
                  </select>
                  <span className="font-mono-num text-xs font-semibold text-amber-700">
                    {houseAmount.toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            {settings.showBonusNumberInput && (
              <div className="flex items-center gap-1.5">
                <label htmlFor="bonus-number-input" className="text-slate-700 font-medium whitespace-nowrap">
                  Bonus #:
                </label>
                <input
                  id="bonus-number-input"
                  type="number"
                  min={1}
                  max={75}
                  placeholder="1-75"
                  value={bonusNumberInput}
                  onChange={(e) => setBonusNumberInput(e.target.value)}
                  className="w-16 h-7 sm:h-8 px-2 rounded-md bg-white border border-slate-300 text-center font-mono-num text-xs font-bold text-amber-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            {settings.evenOddPlay && (
              <div className="flex items-center gap-1.5">
                <span className="text-slate-700 font-medium whitespace-nowrap">Even/Odd:</span>
                <div className="inline-flex rounded-md border border-slate-300 bg-slate-100 p-0.5">
                  {(['none', 'even', 'odd'] as const).map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      onClick={() => setEvenOddPick(choice)}
                      className={`px-2 py-0.5 rounded text-xs font-semibold capitalize transition-colors cursor-pointer ${
                        evenOddPick === choice
                          ? 'bg-[#2563eb] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {choice === 'none' ? 'Off' : choice}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="play-bingo-actions-group">
            <button
              type="button"
              onClick={() => {
                setCheckInput(selectedCardNumbers[0] ? String(selectedCardNumbers[0]) : '');
                setIsCheckOpen(true);
              }}
              className="play-bingo-action-btn bg-[#2563eb] hover:bg-[#1d4ed8] transition-colors"
            >
              <span>Cartela Check</span>
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                setFastIdError(null);
                setIsFastIdOpen(true);
              }}
              className="play-bingo-action-btn bg-[#2563eb] hover:bg-[#1d4ed8] transition-colors"
            >
              Enter ID (Fast)
            </button>

            <button
              type="button"
              onClick={() => void handleStartGame()}
              disabled={isAuthorizingStart}
              className="play-bingo-action-btn bg-[#16a34a] hover:bg-[#15803d] disabled:opacity-60 transition-colors"
            >
              {isAuthorizingStart ? 'Checking...' : 'Start Game'}
            </button>
          </div>
        </div>

        {startError && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-red-700"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{startError}</span>
          </div>
        )}

        {/* 7. Selected Cards Header & Remember Selection */}
        <div className="pt-1.5 border-t border-slate-200 space-y-0.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Selected Cards(
              <span className="font-mono-num text-[#2563eb]">{selectedCardNumbers.length}</span>)
            </h2>

            <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={settings.rememberSelection}
                onChange={(e) => onUpdateSettings({ rememberSelection: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 accent-[#2563eb] cursor-pointer"
              />
              <span>Remember Selection</span>
            </label>
          </div>

          <p className="text-[11px] sm:text-xs text-slate-500">
            Toggle realtime collection to sync with collectors
          </p>
        </div>
      </section>

      {/* 8. Independently Scrollable 25-Column Card Numbers Box (border ends flush at column 25) */}
      <div className="play-bingo-cards-scroll">
        {savedSortedCartelas.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center space-y-2.5 mr-1">
            <p className="text-xs sm:text-sm text-slate-600">
              No cards saved yet. Cards saved in Add Card will appear here.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('add-card')}
              className="min-h-[38px] px-4 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
            >
              Go to Add Card
            </button>
          </div>
        ) : (
          <div className="play-bingo-cards-box">
            <div className="play-bingo-cards-grid">
              {savedSortedCartelas.map((card) => {
                const isSelected = selectedCardNumbers.includes(card.cardNumber);
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleToggleCard(card.cardNumber)}
                    className={`play-bingo-card-btn transition-colors ${
                      isSelected
                        ? 'bg-[#2563eb] text-white border border-[#2563eb]'
                        : 'bg-[#f3f4f6] text-slate-700 border border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {card.cardNumber}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Enter ID (Fast) Modal */}
      {isFastIdOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="fast-id-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleFastIdSubmit}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xl text-slate-900"
          >
            <div className="flex items-center justify-between">
              <h2 id="fast-id-title" className="font-display text-lg font-bold text-slate-900">
                Enter ID (Fast)
              </h2>
              <button
                type="button"
                onClick={() => setIsFastIdOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="fast-card-input" className="block text-xs text-slate-600">
                Saved Card Number
              </label>
              <input
                id="fast-card-input"
                type="number"
                autoFocus
                min={1}
                value={fastIdInput}
                onChange={(e) => setFastIdInput(e.target.value)}
                placeholder="e.g. 12"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-white border border-slate-300 font-mono-num text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {fastIdError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {fastIdError}
              </p>
            )}

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsFastIdOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-sm font-semibold text-white cursor-pointer"
              >
                Select Card
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cartela Check Modal */}
      {isCheckOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cartela-check-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xl text-slate-900">
            <div className="flex items-center justify-between">
              <h2 id="cartela-check-title" className="font-display text-lg font-bold text-slate-900">
                Cartela Check
              </h2>
              <button
                type="button"
                onClick={() => setIsCheckOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="check-card-input" className="block text-xs text-slate-600">
                Enter Card Number to Verify
              </label>
              <input
                id="check-card-input"
                type="number"
                autoFocus
                min={1}
                value={checkInput}
                onChange={(e) => setCheckInput(e.target.value)}
                placeholder="Enter card #"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-white border border-slate-300 font-mono-num text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>

            {checkedCard ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono-num text-sm font-bold text-slate-900">
                      Cartela #{checkedCard.cardNumber}
                    </span>
                    <p className="text-[11px] text-slate-500 truncate max-w-[220px]">
                      {activePatternLabel}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-bold whitespace-nowrap ${
                      checkedCardHasBingo ? 'text-emerald-600' : 'text-slate-500'
                    }`}
                  >
                    {checkedCardHasBingo ? 'BINGO MATCH!' : 'No winning pattern yet'}
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {LETTERS.map((letter) => (
                    <div
                      key={letter}
                      className="h-8 rounded bg-[#2563eb] text-white font-display font-bold text-xs flex items-center justify-center"
                    >
                      {letter}
                    </div>
                  ))}
                  {Array.from({ length: 5 }, (_, rowIdx) =>
                    Array.from({ length: 5 }, (_, colIdx) => {
                      const num = checkedCard.columns[colIdx][rowIdx];
                      const isFree = colIdx === 2 && rowIdx === 2;
                      const isHit = isFree || calledSet.has(num);
                      return (
                        <div
                          key={`${colIdx}-${rowIdx}`}
                          className={`h-9 rounded font-mono-num text-xs font-bold flex items-center justify-center ${
                            isHit
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-800 border border-slate-200'
                          }`}
                        >
                          {isFree ? 'FREE' : num}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-2">
                {checkInput.trim()
                  ? `Card #${checkInput} was not found in your saved Card List.`
                  : 'Type a saved card number to inspect its matched numbers.'}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setIsCheckOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Share2, X } from 'lucide-react';
import { CartelaCard } from '../types/bingo';
import { CARTELAS_STORE, openBingoDb } from '../utils/bingoDb';
import { PWAInstallButton } from './PWAInstallButton';
import { ShareCardsAppModal } from './ShareCardsAppModal';

const LETTERS = ['B', 'I', 'N', 'G', 'O'] as const;

interface PublicCardsPayload {
  brandName?: string;
  username?: string;
  cartelas?: CartelaCard[];
}

const LAST_USER_KEY = 'sky1_cards_last_user';

function readUsernameFromUrl(): string {
  if (typeof window === 'undefined') return 'sky';
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('u')?.trim().toLowerCase() ?? '';
    if (/^[a-z0-9_.-]{2,32}$/.test(fromQuery)) {
      window.localStorage.setItem(LAST_USER_KEY, fromQuery);
      return fromQuery;
    }
    const parts = window.location.pathname.split('/').filter(Boolean);
    if (parts[0] === 'cards' && parts[1]) {
      const fromPath = decodeURIComponent(parts[1]).trim().toLowerCase();
      if (/^[a-z0-9_.-]{2,32}$/.test(fromPath)) {
        window.localStorage.setItem(LAST_USER_KEY, fromPath);
        return fromPath;
      }
    }
    const savedUser = window.localStorage.getItem(LAST_USER_KEY)?.trim().toLowerCase() ?? '';
    if (/^[a-z0-9_.-]{2,32}$/.test(savedUser)) {
      return savedUser;
    }
  } catch {
    // Fallback to default sky
  }
  return 'sky';
}

function padCardNumber(num: number): string {
  return num < 10 ? `0${num}` : String(num);
}

interface StoredCardsState {
  activeIds: number[];
  marks: Record<number, Record<string, boolean>>;
}

async function readPublicCardsFromIdb(username: string): Promise<CartelaCard[]> {
  const db = await openBingoDb(`public_cards_${username}`);
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CARTELAS_STORE, 'readonly');
      const req = tx.objectStore(CARTELAS_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as CartelaCard[]) : [];
        db.close();
        resolve(rows.sort((a, b) => a.cardNumber - b.cardNumber));
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

async function writePublicCardsToIdb(username: string, cards: CartelaCard[]): Promise<void> {
  const db = await openBingoDb(`public_cards_${username}`);
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CARTELAS_STORE, 'readwrite');
      const store = tx.objectStore(CARTELAS_STORE);
      store.clear();
      for (const card of cards) {
        store.put(card);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function CardsPlayerApp() {
  const [targetUsername] = useState<string>(() => readUsernameFromUrl());
  const cacheKey = `sky1_public_cards_cache_${targetUsername}`;
  const stateKey = `sky1_public_cards_state_${targetUsername}`;

  const [brandName, setBrandName] = useState<string>(() => {
    try {
      const raw = window.localStorage.getItem(cacheKey);
      if (!raw) return 'Sky1';
      const parsed = JSON.parse(raw) as { brandName?: string };
      return parsed.brandName?.trim() || 'Sky1';
    } catch {
      return 'Sky1';
    }
  });
  const [cartelas, setCartelas] = useState<CartelaCard[]>(() => {
    try {
      const raw = window.localStorage.getItem(cacheKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as { cartelas?: CartelaCard[] };
      return Array.isArray(parsed.cartelas) ? parsed.cartelas : [];
    } catch {
      return [];
    }
  });
  const cartelasCountRef = useRef(cartelas.length);
  cartelasCountRef.current = cartelas.length;
  const [loading, setLoading] = useState<boolean>(() => cartelas.length === 0);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeIds, setActiveIds] = useState<number[]>(() => {
    try {
      const raw = window.localStorage.getItem(stateKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Partial<StoredCardsState>;
      return Array.isArray(parsed.activeIds)
        ? parsed.activeIds.filter((n): n is number => typeof n === 'number' && n > 0)
        : [];
    } catch {
      return [];
    }
  });

  const [marks, setMarks] = useState<Record<number, Record<string, boolean>>>(() => {
    try {
      const raw = window.localStorage.getItem(stateKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Partial<StoredCardsState>;
      return parsed.marks && typeof parsed.marks === 'object' ? parsed.marks : {};
    } catch {
      return {};
    }
  });

  const [cardIdInput, setCardIdInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isShareOpen, setIsShareOpen] = useState(false);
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

  useEffect(() => {
    const title = `${brandName} cards`;
    document.title = title;
    const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (manifestLink && !manifestLink.href.endsWith('/cards.webmanifest')) {
      manifestLink.href = '/cards.webmanifest';
    }
    const appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (appleIcon && !appleIcon.href.endsWith('/cards-apple-touch-icon.png')) {
      appleIcon.href = '/cards-apple-touch-icon.png';
    }
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.content = '#1c1c1c';
    }
  }, [brandName]);

  const fetchAndCacheCards = useCallback(async () => {
    try {
      const res = await fetch(`/api/public/cards/${encodeURIComponent(targetUsername)}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error('Could not load saved cards.');
      }
      const data = (await res.json()) as PublicCardsPayload;
      const list = Array.isArray(data.cartelas) ? data.cartelas : [];
      const nextBrand = (data.brandName || 'Sky1').trim();
      setBrandName(nextBrand);
      setCartelas(list);
      setLoadError(null);
      void writePublicCardsToIdb(targetUsername, list);
      try {
        window.localStorage.setItem(
          cacheKey,
          JSON.stringify({ brandName: nextBrand, cartelas: list })
        );
      } catch {
        // IndexedDB still stores full list even if localStorage quota is full
      }
    } catch {
      if (cartelasCountRef.current === 0) {
        const idbCards = await readPublicCardsFromIdb(targetUsername);
        if (idbCards.length > 0) {
          setCartelas(idbCards);
          setLoadError(null);
        } else {
          setLoadError('Unable to load cards offline yet. Open once with internet to save them.');
        }
      }
    } finally {
      setLoading(false);
    }
  }, [targetUsername, cacheKey]);

  useEffect(() => {
    let active = true;
    // Hydrate from IndexedDB immediately if localStorage had no cards
    if (cartelasCountRef.current === 0) {
      void readPublicCardsFromIdb(targetUsername).then((idbCards) => {
        if (active && idbCards.length > 0 && cartelasCountRef.current === 0) {
          setCartelas(idbCards);
          setLoading(false);
        }
      });
    }
    void fetchAndCacheCards();

    const handleReconnect = () => {
      void fetchAndCacheCards();
    };
    window.addEventListener('online', handleReconnect);
    return () => {
      active = false;
      window.removeEventListener('online', handleReconnect);
    };
  }, [targetUsername, fetchAndCacheCards]);

  useEffect(() => {
    try {
      const payload: StoredCardsState = { activeIds, marks };
      window.localStorage.setItem(stateKey, JSON.stringify(payload));
    } catch {
      // Ignore quota error
    }
  }, [activeIds, marks, stateKey]);

  const cardByNumber = useMemo(() => {
    const map = new Map<number, CartelaCard>();
    for (const card of cartelas) {
      map.set(card.cardNumber, card);
    }
    return map;
  }, [cartelas]);

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = cardIdInput.replace(/\D/g, '');
    if (!digits) {
      setStatusMsg('Please enter a Card ID.');
      return;
    }
    const num = Number(digits);
    if (!cardByNumber.has(num)) {
      setStatusMsg(`Card #${num} is not in the saved card list.`);
      return;
    }
    setActiveIds((prev) => (prev.includes(num) ? prev : [num, ...prev]));
    setStatusMsg(null);
    setCardIdInput('');
  };

  const toggleCellMark = (cardNum: number, cellKey: string) => {
    setMarks((prev) => {
      const cardMarks = { ...(prev[cardNum] ?? {}) };
      if (cardMarks[cellKey]) {
        delete cardMarks[cellKey];
      } else {
        cardMarks[cellKey] = true;
      }
      return { ...prev, [cardNum]: cardMarks };
    });
  };

  const removeActiveCard = (cardNum: number) => {
    setActiveIds((prev) => prev.filter((id) => id !== cardNum));
    setMarks((prev) => {
      const next = { ...prev };
      delete next[cardNum];
      return next;
    });
  };

  const handleResetMarks = () => {
    setMarks({});
  };

  const titleText = `${brandName} cards`;

  return (
    <div className="min-h-screen bg-[#f3f3f3] text-[#111111] flex flex-col">
      {/* Dark top bar with share button, phone install button and green star matching screenshot */}
      <header className="sticky top-0 z-30 h-14 bg-[#1c1c1c] text-white px-4 sm:px-5 flex items-center justify-between gap-2.5">
        <span className="text-lg sm:text-xl font-semibold tracking-tight truncate">{titleText}</span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsShareOpen(true)}
            title={`Share ${titleText}`}
            aria-label={`Share ${titleText}`}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 active:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Share2 className="w-4 h-4" />
          </button>
          <PWAInstallButton
            variant="compact"
            mode="phone"
            appStyle="cards"
            appLabel={titleText}
            targetPath={`/cards?u=${encodeURIComponent(targetUsername)}`}
          />
          <svg className="w-6 h-6 sm:w-7 sm:h-7 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#74c938"
              stroke="#74c938"
              strokeWidth="1.5"
              strokeLinejoin="round"
              d="M12 2.5l2.8 5.7 6.3.9-4.55 4.43 1.07 6.27L12 16.84 6.38 19.8l1.07-6.27L2.9 9.1l6.3-.9z"
            />
          </svg>
        </div>
      </header>

      {/* Red CLASSIC BINGO banner matching screenshot */}
      <section className="bg-[#ef4444] text-white text-center py-3.5 px-4 shadow-md">
        <h1 className="text-2xl font-extrabold tracking-[0.08em] uppercase drop-shadow-xs">
          CLASSIC BINGO
        </h1>
      </section>

      <main className="w-full max-w-md mx-auto px-4 pt-5 pb-24 flex flex-col gap-5 flex-1">
        {loading && activeIds.length === 0 ? (
          <div className="text-center text-sm font-semibold text-neutral-600 py-8">
            Loading cards...
          </div>
        ) : loadError && cartelas.length === 0 ? (
          <div className="text-center text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-md px-4 py-3">
            {loadError}
          </div>
        ) : activeIds.length === 0 ? (
          <div className="text-center text-sm font-semibold text-neutral-600 py-6">
            {cartelas.length > 0
              ? 'Enter a Card ID below and tap ADD.'
              : 'No saved cards found for this account.'}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-5">
            {activeIds.map((cardNum) => {
              const card = cardByNumber.get(cardNum);
              if (!card) return null;
              const cardMarks = marks[cardNum] ?? {};
              return (
                <div
                  key={cardNum}
                  className="w-full max-w-[290px] bg-white shadow-xs"
                >
                  <table className="w-full border-collapse table-fixed border-[1.5px] border-[#111111]">
                    <thead>
                      <tr>
                        {LETTERS.map((letter) => (
                          <th
                            key={letter}
                            className="bg-[#ef4444] text-white text-xl font-extrabold py-3.5 border border-[#111111] text-center"
                          >
                            {letter}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[0, 1, 2, 3, 4].map((rowIdx) => (
                        <tr key={rowIdx}>
                          {[0, 1, 2, 3, 4].map((colIdx) => {
                            const isFree = colIdx === 2 && rowIdx === 2;
                            const num = card.columns[colIdx][rowIdx];
                            const cellKey = `${colIdx}-${rowIdx}`;
                            const isMarked = Boolean(cardMarks[cellKey]);
                            return (
                              <td
                                key={cellKey}
                                className="border border-[#111111] p-0 h-[54px]"
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleCellMark(cardNum, cellKey)}
                                  className={`w-full h-full flex items-center justify-center font-extrabold transition-colors cursor-pointer select-none ${
                                    isMarked
                                      ? 'bg-[#4a0a0a] text-white'
                                      : isFree
                                        ? 'bg-white text-[#ef4444] text-base'
                                        : 'bg-white text-[#111111] text-xl'
                                  }`}
                                >
                                  {isFree ? 'FREE' : num}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="relative bg-white text-[#111111] text-center py-2.5 text-[15px] font-extrabold tracking-wide border border-t-0 border-neutral-200">
                    <span>CARD #{padCardNumber(cardNum)}</span>
                    <button
                      type="button"
                      onClick={() => removeActiveCard(cardNum)}
                      aria-label={`Remove Card ${cardNum}`}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-neutral-100 active:bg-red-100 text-neutral-500 active:text-red-600 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Red top/bottom bordered Enter Card ID + ADD form matching screenshot */}
        <form
          onSubmit={handleAddCard}
          className="bg-white border-t-2 border-b-2 border-[#ef4444] py-4 px-5 space-y-2.5"
        >
          <div className="flex items-center justify-center gap-3">
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={cardIdInput}
              onChange={(e) => {
                setCardIdInput(e.target.value);
                if (statusMsg) setStatusMsg(null);
              }}
              placeholder="Enter Card ID"
              aria-label="Enter Card ID"
              className="flex-1 min-w-0 max-w-[210px] h-11 px-3 border-[1.5px] border-[#ef4444] rounded-[2px] text-base font-semibold text-[#111111] placeholder:text-neutral-500 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-red-200"
            />
            <button
              type="submit"
              className="h-11 min-w-[82px] px-4 rounded-[2px] bg-[#ef4444] hover:bg-[#dc2626] active:bg-[#b91c1c] text-white text-[15px] font-extrabold uppercase tracking-wider cursor-pointer"
            >
              ADD
            </button>
          </div>
          {statusMsg && (
            <p role="alert" className="text-xs font-semibold text-red-700 text-center">
              {statusMsg}
            </p>
          )}
        </form>
      </main>

      {/* Offline indicator when using cached cards without internet */}
      {!isOnline && (
        <div
          role="status"
          className="fixed left-4 bottom-6 z-40 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg"
        >
          <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
          <span>Offline — cached cards active</span>
        </div>
      )}

      {/* Floating circular red reset button matching screenshot */}
      <button
        type="button"
        onClick={handleResetMarks}
        title="Clear all marks"
        aria-label="Clear all marks"
        className="fixed right-5 bottom-6 z-40 w-14 h-14 rounded-full bg-[#ef4444] hover:bg-[#dc2626] active:scale-95 text-white shadow-lg flex items-center justify-center transition-all cursor-pointer"
      >
        <RefreshCw className="w-6 h-6" strokeWidth={2.4} />
      </button>

      <ShareCardsAppModal
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
        brandName={brandName}
        username={targetUsername}
        cartelas={cartelas}
      />
    </div>
  );
}

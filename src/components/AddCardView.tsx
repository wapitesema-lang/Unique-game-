import { useRef, useState } from 'react';
import { CartelaCard } from '../types/bingo';
import { generateBingoColumns } from '../utils/bingo';

interface AddCardViewProps {
  existingNumbers: number[];
  onAddCard: (
    card: CartelaCard
  ) => Promise<{ ok: boolean; syncedToServer?: boolean; error?: string }>;
}

const LETTERS = ['B', 'I', 'N', 'G', 'O'] as const;

const COLUMN_RANGES: Array<{ letter: (typeof LETTERS)[number]; min: number; max: number }> = [
  { letter: 'B', min: 1, max: 15 },
  { letter: 'I', min: 16, max: 30 },
  { letter: 'N', min: 31, max: 45 },
  { letter: 'G', min: 46, max: 60 },
  { letter: 'O', min: 61, max: 75 },
];

function createEmptyGrid(): string[][] {
  return Array.from({ length: 5 }, (_, colIndex) =>
    Array.from({ length: 5 }, (__, rowIndex) =>
      colIndex === 2 && rowIndex === 2 ? 'FREE' : ''
    )
  );
}

function isValidPrefixForRange(digits: string, min: number, max: number): boolean {
  if (digits === '') return true;
  for (let n = min; n <= max; n++) {
    if (String(n).startsWith(digits)) {
      return true;
    }
  }
  return false;
}

export function AddCardView({ existingNumbers, onAddCard }: AddCardViewProps) {
  const [cardIdInput, setCardIdInput] = useState<string>('');
  const [gridValues, setGridValues] = useState<string[][]>(() => createEmptyGrid());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const cardIdRef = useRef<HTMLInputElement | null>(null);
  const submitButtonRef = useRef<HTMLButtonElement | null>(null);
  const cellRefs = useRef<Array<Array<HTMLInputElement | null>>>(
    Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => null))
  );

  const focusCell = (colIndex: number, rowIndex: number) => {
    const target = cellRefs.current[colIndex]?.[rowIndex];
    if (target) {
      target.focus();
      target.select();
    }
  };

  const moveNextDownward = (colIndex: number, rowIndex: number) => {
    let nextCol = colIndex;
    let nextRow = rowIndex + 1;

    if (nextCol === 2 && nextRow === 2) {
      nextRow = 3;
    }

    if (nextRow >= 5) {
      nextCol += 1;
      nextRow = 0;
    }

    if (nextCol < 5) {
      focusCell(nextCol, nextRow);
      return;
    }

    if (!cardIdInput.trim()) {
      cardIdRef.current?.focus();
    } else {
      submitButtonRef.current?.focus();
    }
  };

  const movePreviousUpward = (colIndex: number, rowIndex: number) => {
    let prevCol = colIndex;
    let prevRow = rowIndex - 1;

    if (prevCol === 2 && prevRow === 2) {
      prevRow = 1;
    }

    if (prevRow < 0) {
      prevCol -= 1;
      prevRow = 4;
    }

    if (prevCol >= 0) {
      focusCell(prevCol, prevRow);
      return;
    }

    cardIdRef.current?.focus();
  };

  const handleCardIdKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      focusCell(0, 0);
    }
  };

  const handleCellKeyDown = (
    colIndex: number,
    rowIndex: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      moveNextDownward(colIndex, rowIndex);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      movePreviousUpward(colIndex, rowIndex);
    }
  };

  const handleGenerate = () => {
    const generated = generateBingoColumns();
    setGridValues(
      generated.map((col, colIndex) =>
        col.map((num, rowIndex) =>
          colIndex === 2 && rowIndex === 2 ? 'FREE' : String(num)
        )
      )
    );
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const handleCellChange = (colIndex: number, rowIndex: number, rawValue: string) => {
    if (colIndex === 2 && rowIndex === 2) return;

    const digits = rawValue.replace(/\D/g, '').slice(0, 2);
    const { letter, min, max } = COLUMN_RANGES[colIndex];

    if (!isValidPrefixForRange(digits, min, max)) {
      setErrorMessage(`${letter} column only accepts numbers ${min}-${max}.`);
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setGridValues((prev) => {
      const next = prev.map((col) => [...col]);
      next[colIndex][rowIndex] = digits;
      return next;
    });
  };

  const handleCellBlur = (colIndex: number, rowIndex: number) => {
    if (colIndex === 2 && rowIndex === 2) return;
    const raw = gridValues[colIndex][rowIndex];
    if (!raw) return;

    const { letter, min, max } = COLUMN_RANGES[colIndex];
    const parsed = Number(raw);
    if (Number.isNaN(parsed) || parsed < min || parsed > max) {
      setErrorMessage(`${letter} column only accepts numbers ${min}-${max}.`);
      setGridValues((prev) => {
        const next = prev.map((col) => [...col]);
        next[colIndex][rowIndex] = '';
        return next;
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setStatusMessage(null);
    setErrorMessage(null);

    const parsedCardNumber = Number(cardIdInput.trim());
    if (!cardIdInput.trim() || !Number.isInteger(parsedCardNumber) || parsedCardNumber <= 0) {
      setErrorMessage('Please enter a valid positive Card ID.');
      cardIdRef.current?.focus();
      return;
    }

    if (existingNumbers.includes(parsedCardNumber)) {
      setErrorMessage(`Cartela #${parsedCardNumber} already exists in your Card List.`);
      cardIdRef.current?.focus();
      return;
    }

    const parsedColumns: [number[], number[], number[], number[], number[]] = [
      [],
      [],
      [],
      [],
      [],
    ];

    for (let colIndex = 0; colIndex < 5; colIndex++) {
      const { letter, min, max } = COLUMN_RANGES[colIndex];
      const seenInColumn = new Set<number>();

      for (let rowIndex = 0; rowIndex < 5; rowIndex++) {
        if (colIndex === 2 && rowIndex === 2) {
          parsedColumns[colIndex].push(0);
          continue;
        }

        const raw = gridValues[colIndex][rowIndex].trim();
        const num = Number(raw);
        if (!raw || !Number.isInteger(num) || num < min || num > max) {
          setErrorMessage(
            `Please enter a valid number (${min}-${max}) in ${letter}${rowIndex + 1}.`
          );
          focusCell(colIndex, rowIndex);
          return;
        }

        if (seenInColumn.has(num)) {
          setErrorMessage(
            `Duplicate number ${num} in column ${letter}. Each cell in ${letter} must be unique.`
          );
          focusCell(colIndex, rowIndex);
          return;
        }

        seenInColumn.add(num);
        parsedColumns[colIndex].push(num);
      }
    }

    const uniqueId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `card-${crypto.randomUUID()}`
        : `card-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const newCard: CartelaCard = {
      id: uniqueId,
      cardNumber: parsedCardNumber,
      columns: parsedColumns,
      createdAt: new Date().toISOString(),
    };

    setIsSaving(true);
    try {
      const result = await onAddCard(newCard);
      if (!result.ok) {
        setErrorMessage(result.error || `Failed to save Cartela #${parsedCardNumber}.`);
        cardIdRef.current?.focus();
        return;
      }

      setStatusMessage(
        result.syncedToServer
          ? `Cartela #${parsedCardNumber} saved to your account (synced across all devices).`
          : `Cartela #${parsedCardNumber} saved locally and will sync automatically when online.`
      );
      setCardIdInput('');
      setGridValues(createEmptyGrid());
      cardIdRef.current?.focus();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-white text-slate-900 rounded-xl border border-slate-200 p-6 sm:p-8 max-w-md mx-auto shadow-sm">
      <form onSubmit={handleSave} className="space-y-5">
        <h1 className="font-display text-2xl font-extrabold text-slate-900 tracking-tight">
          Add Cartela
        </h1>

        {/* Card ID Input */}
        <div>
          <input
            ref={cardIdRef}
            id="cartela-number"
            type="number"
            min={1}
            placeholder="Card ID"
            aria-label="Card ID"
            value={cardIdInput}
            onChange={(e) => {
              setCardIdInput(e.target.value);
              setErrorMessage(null);
              setStatusMessage(null);
            }}
            onKeyDown={handleCardIdKeyDown}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 font-mono-num text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#6366f1] focus:border-transparent"
          />
        </div>

        {/* 5x5 B I N G O Grid */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-5 gap-2.5">
            {LETTERS.map((letter) => (
              <div
                key={letter}
                className="text-center font-display font-extrabold text-base sm:text-lg text-slate-900"
              >
                {letter}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-5 gap-2.5">
            {Array.from({ length: 5 }, (_, rowIndex) =>
              Array.from({ length: 5 }, (_, colIndex) => {
                const isFree = colIndex === 2 && rowIndex === 2;
                const { letter, min, max } = COLUMN_RANGES[colIndex];
                const placeholder = `${letter.toLowerCase()}${rowIndex + 1}`;

                if (isFree) {
                  return (
                    <div
                      key={`${colIndex}-${rowIndex}`}
                      className="h-11 rounded-md border border-slate-300 bg-white text-slate-900 text-xs sm:text-sm font-bold flex items-center justify-center select-none"
                    >
                      FREE
                    </div>
                  );
                }

                return (
                  <input
                    key={`${colIndex}-${rowIndex}`}
                    ref={(el) => {
                      cellRefs.current[colIndex][rowIndex] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    enterKeyHint={colIndex === 4 && rowIndex === 4 ? 'done' : 'next'}
                    maxLength={2}
                    placeholder={placeholder}
                    aria-label={`${letter}${rowIndex + 1} (${min} to ${max})`}
                    value={gridValues[colIndex][rowIndex]}
                    onChange={(e) => handleCellChange(colIndex, rowIndex, e.target.value)}
                    onKeyDown={(e) => handleCellKeyDown(colIndex, rowIndex, e)}
                    onBlur={() => handleCellBlur(colIndex, rowIndex)}
                    className="h-11 w-full rounded-md bg-white border border-slate-300 px-2 text-center font-mono-num text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#6366f1] focus:border-transparent"
                  />
                );
              })
            )}
          </div>
        </div>

        {errorMessage && (
          <p
            role="alert"
            className="text-xs sm:text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 font-medium"
          >
            {errorMessage}
          </p>
        )}

        {statusMessage && (
          <p
            role="status"
            className="text-xs sm:text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 font-medium"
          >
            {statusMessage}
          </p>
        )}

        {/* Generate & Add Cartela Buttons */}
        <div className="flex items-center justify-center gap-4 pt-1">
          <button
            type="button"
            onClick={handleGenerate}
            className="min-h-[42px] px-6 py-2 rounded-md bg-[#6366f1] hover:bg-[#4f46e5] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            Generate
          </button>

          <button
            ref={submitButtonRef}
            type="submit"
            disabled={isSaving}
            className="min-h-[42px] px-6 py-2 rounded-md bg-[#22c55e] hover:bg-[#16a34a] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            {isSaving ? 'Saving...' : 'Add Cartela'}
          </button>
        </div>
      </form>
    </div>
  );
}

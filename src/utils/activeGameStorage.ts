import { normalizeVoiceMode, VoiceMode } from './callerAudio';

function getActiveGameKey(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `sky1_u_${safeId}_active_game_v1`;
}

export interface ActiveGameSession {
  roundId?: string;
  gameNumber: number;
  selectedCardNumbers: number[];
  calledNumbers: number[];
  committedCalledCount?: number;
  ballQueue: number[];
  voiceMode: VoiceMode;
  isAutoCalling: boolean;
  bonusNumberInput: string;
  evenOddPick: 'none' | 'even' | 'odd';
  startedAt: string;
}

export function readActiveGameSession(userId: string): ActiveGameSession | null {
  if (!userId) return null;
  try {
    const raw = window.localStorage.getItem(getActiveGameKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveGameSession>;
    if (
      !parsed ||
      !Array.isArray(parsed.calledNumbers) ||
      !Array.isArray(parsed.ballQueue) ||
      parsed.ballQueue.length !== 75 ||
      !Array.isArray(parsed.selectedCardNumbers)
    ) {
      return null;
    }

    return {
      roundId: typeof parsed.roundId === 'string' && parsed.roundId ? parsed.roundId : undefined,
      gameNumber: typeof parsed.gameNumber === 'number' ? parsed.gameNumber : 1,
      selectedCardNumbers: parsed.selectedCardNumbers,
      calledNumbers: parsed.calledNumbers,
      committedCalledCount:
        typeof parsed.committedCalledCount === 'number'
          ? Math.max(parsed.committedCalledCount, parsed.calledNumbers.length)
          : parsed.calledNumbers.length,
      ballQueue: parsed.ballQueue,
      voiceMode: normalizeVoiceMode(parsed.voiceMode),
      isAutoCalling: Boolean(parsed.isAutoCalling),
      bonusNumberInput: typeof parsed.bonusNumberInput === 'string' ? parsed.bonusNumberInput : '',
      evenOddPick:
        parsed.evenOddPick === 'even' || parsed.evenOddPick === 'odd'
          ? parsed.evenOddPick
          : 'none',
      startedAt: typeof parsed.startedAt === 'string' ? parsed.startedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveActiveGameSession(userId: string, session: ActiveGameSession): void {
  if (!userId) return;
  try {
    window.localStorage.setItem(getActiveGameKey(userId), JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearActiveGameSession(userId: string): void {
  if (!userId) return;
  try {
    window.localStorage.removeItem(getActiveGameKey(userId));
  } catch {
    // Ignore storage removal errors
  }
}

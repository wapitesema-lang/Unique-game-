import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const isStandaloneOffline =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __SKY1_OFFLINE_MODE__?: boolean }).__SKY1_OFFLINE_MODE__);

  if (isStandaloneOffline || isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-[65] flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      <span>Offline Mode — Cached app data active</span>
    </div>
  );
}

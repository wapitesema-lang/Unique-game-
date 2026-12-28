import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowLeftRight,
  Ban,
  Check,
  CheckCircle2,
  ClipboardList,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Files,
  Hash,
  Home,
  KeyRound,
  Link2,
  Lock,
  Mail,
  Menu,
  Minus,
  Pencil,
  PieChart,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import { GameHistoryEntry } from '../types/bingo';
import {
  AccountTransaction,
  GameControlState,
  ManagerSummary,
  SafeManagedUser,
} from '../types/manager';
import {
  adjustBalanceInCloud,
  CloudOperatorAccount,
  createOrEnsureOperatorInCloud,
  deleteOperatorInCloud,
  fetchOperatorLedgerFromCloud,
  fetchOperatorTransactionsFromCloud,
  saveGameConfigInCloud,
  subscribeAllOperatorsInCloud,
  subscribeGameConfigInCloud,
  syncLocalUsersToCloud,
  updateOperatorFieldsInCloud,
} from '../utils/cloudLedger';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  formatGoogleAuthError,
  isAdminEmail,
  signInWithGooglePopup,
  signOutFirebase,
} from '../utils/firebase';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';

type ManagerTab =
  | 'dashboard'
  | 'weekly-reports'
  | 'shops'
  | 'admin-pkg'
  | 'transactions'
  | 'settings';
type SettingsSection = 'user-control' | 'copy-cards' | 'shop-id' | 'analytics' | 'download-app' | null;
type UserFilter = 'all' | 'active' | 'blocked';

interface OverviewPayload {
  users: SafeManagedUser[];
  transactions: AccountTransaction[];
  history: GameHistoryEntry[];
  gameControl: GameControlState;
  settings: {
    stakeAmount?: number;
    commissionPercent?: number;
  };
  summary: ManagerSummary;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const MANAGER_TOKEN_SESSION_KEY = 'sky1_manager_token_v1';
const MANAGER_BALANCE_GUARD_KEY = 'sky1_manager_balance_guard_v1';

function isBlankWipedUser(user: SafeManagedUser | null | undefined): boolean {
  if (!user) return true;
  return (
    Number(user.balance ?? 0) === 0 &&
    Number(user.totalCredited ?? 0) === 0 &&
    Number(user.totalDeducted ?? 0) === 0 &&
    Number(user.totalGameFees ?? 0) === 0 &&
    Number(user.gamesCount ?? 0) === 0
  );
}

function readManagerBalanceGuard(): Record<string, SafeManagedUser> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(MANAGER_BALANCE_GUARD_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SafeManagedUser> | null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeManagerBalanceGuard(users: SafeManagedUser[]): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readManagerBalanceGuard();
    let changed = false;
    for (const u of users) {
      if (!u || !u.username || isBlankWipedUser(u)) continue;
      const key = u.username.toLowerCase();
      const prev = existing[key];
      if (
        !prev ||
        prev.balance !== u.balance ||
        prev.totalCredited !== u.totalCredited ||
        prev.totalDeducted !== u.totalDeducted ||
        prev.totalGameFees !== u.totalGameFees ||
        prev.gamesCount !== u.gamesCount ||
        prev.status !== u.status ||
        prev.ownerEmail !== u.ownerEmail
      ) {
        existing[key] = u;
        changed = true;
      }
    }
    if (changed) {
      window.localStorage.setItem(MANAGER_BALANCE_GUARD_KEY, JSON.stringify(existing));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function AccountManagerApp() {
  const [authStatus, setAuthStatus] = useState<{
    loading: boolean;
    configured: boolean;
    envManaged: boolean;
  }>({ loading: true, configured: true, envManaged: false });
  const [managerToken, setManagerTokenState] = useState<string | null>(() => {
    try {
      return window.sessionStorage.getItem(MANAGER_TOKEN_SESSION_KEY);
    } catch {
      return null;
    }
  });
  const setManagerToken = useCallback((token: string | null) => {
    setManagerTokenState(token);
    try {
      if (token) {
        window.sessionStorage.setItem(MANAGER_TOKEN_SESSION_KEY, token);
      } else {
        window.sessionStorage.removeItem(MANAGER_TOKEN_SESSION_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<ManagerTab>('dashboard');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [copySourceId, setCopySourceId] = useState('');
  const [copyTargetId, setCopyTargetId] = useState('');
  const [copyMode, setCopyMode] = useState<'merge' | 'replace'>('merge');
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copyResult, setCopyResult] = useState<{
    sourceUsername: string;
    targetUsername: string;
    sourceCardCount: number;
    copiedCount: number;
    skippedCount: number;
    totalTargetCards: number;
    mode: 'merge' | 'replace';
  } | null>(null);
  const [copiedShopId, setCopiedShopId] = useState<string | null>(null);
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [isLoadingOverview, setIsLoadingOverview] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [selectedReportUser, setSelectedReportUser] = useState<string>('all');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedGameLink, setCopiedGameLink] = useState(false);
  const [copiedUserLinkId, setCopiedUserLinkId] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [fullDownloadBusy, setFullDownloadBusy] = useState<
    'zip' | 'html' | 'online-zip' | 'handoff' | null
  >(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const isAlreadyOfflineBundle =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __SKY1_OFFLINE_MODE__?: boolean }).__SKY1_OFFLINE_MODE__);

  // Cloud Sync (Firebase Auth + Firestore)
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudConnecting, setCloudConnecting] = useState(false);
  const [cloudSyncingUsers, setCloudSyncingUsers] = useState(false);
  const [cloudUsers, setCloudUsers] = useState<CloudOperatorAccount[] | null>(null);
  const autoMigratedUsernamesRef = useRef<Set<string>>(new Set());
  const [cloudTransactions, setCloudTransactions] = useState<AccountTransaction[]>([]);
  const [cloudHistory, setCloudHistory] = useState<GameHistoryEntry[]>([]);
  const [cloudGameControl, setCloudGameControl] = useState<
    (GameControlState & { stakeAmount?: number; commissionPercent?: number }) | null
  >(null);
  const cloudConfigHydratedRef = useRef(false);
  const isCloudAdmin = Boolean(
    firebaseUser && firebaseUser.emailVerified && isAdminEmail(firebaseUser.email)
  );
  const isCloudNonAdmin = Boolean(
    firebaseUser && !isAdminEmail(firebaseUser.email)
  );

  // Create User Modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newInitialBalance, setNewInitialBalance] = useState('0');
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdAccount, setCreatedAccount] = useState<{
    username: string;
    password: string;
    balance: number;
    ownerEmail?: string;
  } | null>(null);
  const [copiedCreatedCreds, setCopiedCreatedCreds] = useState(false);

  // Assign Google Email Modal
  const [emailModalUser, setEmailModalUser] = useState<SafeManagedUser | null>(null);
  const [editOwnerEmail, setEditOwnerEmail] = useState('');
  const [emailModalError, setEmailModalError] = useState<string | null>(null);
  const [emailModalSubmitting, setEmailModalSubmitting] = useState(false);

  // Balance Top-Up / Deduct Modal
  const [balanceModal, setBalanceModal] = useState<{
    user: SafeManagedUser;
    action: 'credit' | 'deduct';
  } | null>(null);
  const [balanceAmount, setBalanceAmount] = useState('');
  const [balanceNote, setBalanceNote] = useState('');
  const [balanceSubmitting, setBalanceSubmitting] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);

  // Reset Password Modal
  const [passwordModalUser, setPasswordModalUser] = useState<SafeManagedUser | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetPasswordError, setResetPasswordError] = useState<string | null>(null);
  const [resetPasswordSubmitting, setResetPasswordSubmitting] = useState(false);

  // Delete Confirmation Modal
  const [deleteTargetUser, setDeleteTargetUser] = useState<SafeManagedUser | null>(null);

  // Remote Game Settings Controls
  const [remoteStakeInput, setRemoteStakeInput] = useState('10');
  const [remoteCommissionInput, setRemoteCommissionInput] = useState('20');
  const [lockNoticeInput, setLockNoticeInput] = useState('');
  const [savingControl, setSavingControl] = useState(false);

  // Change Manager Password Modal
  const [isManagerPwModalOpen, setIsManagerPwModalOpen] = useState(false);
  const [mgrCurrentPassword, setMgrCurrentPassword] = useState('');
  const [mgrNewPassword, setMgrNewPassword] = useState('');
  const [mgrConfirmPassword, setMgrConfirmPassword] = useState('');
  const [showMgrPw, setShowMgrPw] = useState(false);
  const [mgrPwError, setMgrPwError] = useState<string | null>(null);
  const [mgrPwSubmitting, setMgrPwSubmitting] = useState(false);

  const showSuccess = (msg: string) => {
    setActionSuccess(msg);
    window.setTimeout(() => setActionSuccess((cur) => (cur === msg ? null : cur)), 3200);
  };

  useEffect(() => {
    document.title = 'SKY1 Manager';
    const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (manifestLink && !manifestLink.href.endsWith('/manager.webmanifest')) {
      manifestLink.href = '/manager.webmanifest';
    }
    const appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (appleIcon && !appleIcon.href.endsWith('/manager-apple-touch-icon.png')) {
      appleIcon.href = '/manager-apple-touch-icon.png';
    }
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.content = '#2563eb';
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/manager/auth/status', { cache: 'no-store' })
      .then(async (res) => {
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          const msg =
            res.status === 404
              ? 'Manager API not found (HTTP 404). Make sure the latest Vercel API files are deployed.'
              : res.status === 503
                ? 'Database temporarily unavailable (HTTP 503). Connect DATABASE_URL on Vercel.'
                : `Manager API error (HTTP ${res.status}).`;
          throw new Error(msg);
        }
        return res.json();
      })
      .then((data: { configured?: boolean; envManaged?: boolean }) => {
        if (!cancelled) {
          setAuthStatus({
            loading: false,
            configured: Boolean(data.configured),
            envManaged: Boolean(data.envManaged),
          });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setAuthStatus({ loading: false, configured: true, envManaged: false });
          if (err instanceof Error && err.message) {
            setAuthError(err.message);
          }
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadOverview = useCallback(
    async (
      tokenOverride?: string,
      options?: { silent?: boolean; syncControls?: boolean }
    ) => {
      const token = tokenOverride ?? managerToken;
      if (!token) return;
      const silent = Boolean(options?.silent);
      const syncControls = options?.syncControls ?? !silent;
      if (!silent) {
        setIsLoadingOverview(true);
        setActionError(null);
      }
      try {
        const res = await fetch('/api/manager/overview', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          setManagerToken(null);
          setOverview(null);
          return;
        }
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || 'Failed to load manager data.');
        }
        const data = (await res.json()) as OverviewPayload;
        setOverview(data);
        if (syncControls) {
          setRemoteStakeInput(String(data.settings?.stakeAmount ?? 10));
          setRemoteCommissionInput(String(data.settings?.commissionPercent ?? 20));
          setLockNoticeInput(data.gameControl?.notice ?? '');
        }
      } catch (err) {
        if (!silent) {
          setActionError(err instanceof Error ? err.message : 'Failed to load data.');
        }
      } finally {
        if (!silent) {
          setIsLoadingOverview(false);
        }
      }
    },
    [managerToken]
  );

  useEffect(() => {
    try {
      return onAuthStateChanged(auth, (user) => {
        setFirebaseUser(user);
        if (!user || !isAdminEmail(user.email)) {
          setCloudUsers(null);
          setCloudTransactions([]);
          setCloudHistory([]);
          setCloudGameControl(null);
          cloudConfigHydratedRef.current = false;
        }
      });
    } catch {
      return undefined;
    }
  }, []);

  const refreshCloudLedger = useCallback(
    async (operatorList?: CloudOperatorAccount[]) => {
      if (!isCloudAdmin) return;
      const list = operatorList ?? cloudUsers ?? [];
      if (list.length === 0) {
        setCloudTransactions([]);
        setCloudHistory([]);
        return;
      }
      try {
        const txBatches = await Promise.all(
          list.map((u) => fetchOperatorTransactionsFromCloud(u.username, 60).catch(() => []))
        );
        const mergedTx = txBatches
          .flat()
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .slice(0, 300);
        setCloudTransactions(mergedTx);

        const ledgerBatches = await Promise.all(
          list.map((u) =>
            fetchOperatorLedgerFromCloud(u.username).catch(() => ({
              history: [] as GameHistoryEntry[],
              dailyLedger: {},
            }))
          )
        );
        const mergedHistMap = new Map<string, GameHistoryEntry>();
        for (const batch of ledgerBatches) {
          for (const entry of batch.history) {
            const prev = mergedHistMap.get(entry.id);
            if (!prev || (entry.calledCount ?? 0) >= (prev.calledCount ?? 0)) {
              mergedHistMap.set(entry.id, entry);
            }
          }
        }
        const mergedHist = Array.from(mergedHistMap.values()).sort(
          (a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt)
        );
        setCloudHistory(mergedHist);
      } catch {
        // Non-fatal transient cloud fetch error
      }
    },
    [isCloudAdmin, cloudUsers]
  );

  useEffect(() => {
    if (!isCloudAdmin) return;
    const unsubOps = subscribeAllOperatorsInCloud(
      (ops) => {
        setCloudUsers(ops);
        writeManagerBalanceGuard(ops);
      },
      () => {
        setActionError('Cloud database listener failed. Check your Google Admin sign-in.');
      }
    );
    const unsubCfg = subscribeGameConfigInCloud((cfg) => {
      setCloudGameControl(cfg);
      if (!cloudConfigHydratedRef.current) {
        cloudConfigHydratedRef.current = true;
        if (typeof cfg.stakeAmount === 'number') setRemoteStakeInput(String(cfg.stakeAmount));
        if (typeof cfg.commissionPercent === 'number') {
          setRemoteCommissionInput(String(cfg.commissionPercent));
        }
        setLockNoticeInput(cfg.notice ?? '');
      }
    });
    return () => {
      unsubOps();
      unsubCfg();
    };
  }, [isCloudAdmin]);

  const cloudUserKey = useMemo(
    () =>
      cloudUsers
        ? cloudUsers
            .map((u) => `${u.username}:${u.balance}:${u.gamesCount}`)
            .sort()
            .join('|')
        : '',
    [cloudUsers]
  );

  useEffect(() => {
    if (!isCloudAdmin || !cloudUsers) return;
    void refreshCloudLedger(cloudUsers);
  }, [isCloudAdmin, cloudUserKey, activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Automatically preserve any local users with positive balance/history in Cloud Database
  useEffect(() => {
    if (!isCloudAdmin || cloudUsers === null || !overview?.users?.length) return;
    const cloudSet = new Set(cloudUsers.map((u) => u.username.toLowerCase()));
    const toAutoMigrate = overview.users.filter(
      (u) =>
        !cloudSet.has(u.username.toLowerCase()) &&
        !isBlankWipedUser(u) &&
        !autoMigratedUsernamesRef.current.has(u.username.toLowerCase())
    );
    if (toAutoMigrate.length === 0) return;
    for (const u of toAutoMigrate) {
      autoMigratedUsernamesRef.current.add(u.username.toLowerCase());
    }
    void syncLocalUsersToCloud(toAutoMigrate)
      .then((count) => {
        if (count > 0) {
          showSuccess(`Automatically saved ${count} local account balance(s) to Cloud Database.`);
        }
      })
      .catch(() => {
        // Ignore transient auto-migration error; user can retry via Sync button
      });
  }, [isCloudAdmin, cloudUsers, overview?.users]);

  const handleConnectCloudGoogle = async () => {
    setAuthError(null);
    setActionError(null);
    setCloudConnecting(true);
    try {
      const cred = await signInWithGooglePopup();
      if (!isAdminEmail(cred.user.email)) {
        const msg = `Signed in as ${cred.user.email}. Use ${BOOTSTRAPPED_ADMIN_EMAIL} for Cloud Admin access.`;
        setActionError(msg);
        setAuthError(msg);
      } else {
        showSuccess(`Cloud Database connected (${cred.user.email}). Balances stay synced across updates & devices.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      if (!msg.includes('popup-closed-by-user') && code !== 'auth/popup-closed-by-user') {
        const friendly = formatGoogleAuthError(err);
        setActionError(friendly);
        setAuthError(friendly);
      }
    } finally {
      setCloudConnecting(false);
    }
  };

  const handleDisconnectCloudGoogle = async () => {
    try {
      await signOutFirebase();
      showSuccess('Disconnected Google Cloud Sync.');
    } catch {
      // Ignore sign-out errors
    }
  };

  const handleSyncLocalUsers = async () => {
    if (!isCloudAdmin || !overview?.users?.length) return;
    setCloudSyncingUsers(true);
    setActionError(null);
    try {
      const count = await syncLocalUsersToCloud(overview.users);
      showSuccess(
        count > 0
          ? `Synced ${count} local account(s) into Cloud Database.`
          : 'All local accounts are already in Cloud Database.'
      );
      await refreshCloudLedger();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to sync local accounts to cloud.'
      );
    } finally {
      setCloudSyncingUsers(false);
    }
  };

  useEffect(() => {
    if (!managerToken) return;
    void loadOverview(managerToken, { silent: false, syncControls: !isCloudAdmin });

    const refreshSilently = () => {
      if (document.visibilityState === 'visible') {
        void loadOverview(managerToken, { silent: true, syncControls: false });
      }
    };
    const interval = window.setInterval(refreshSilently, 4000);
    window.addEventListener('focus', refreshSilently);
    window.addEventListener('online', refreshSilently);
    document.addEventListener('visibilitychange', refreshSilently);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshSilently);
      window.removeEventListener('online', refreshSilently);
      document.removeEventListener('visibilitychange', refreshSilently);
    };
  }, [managerToken, loadOverview, isCloudAdmin]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!authStatus.configured) {
      if (authPassword.length < 4) {
        setAuthError('Password must be at least 4 characters.');
        return;
      }
      if (authPassword !== authConfirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    }

    setAuthSubmitting(true);
    try {
      const endpoint = authStatus.configured
        ? '/api/manager/auth/login'
        : '/api/manager/auth/setup';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: authPassword }),
      });
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json().catch(() => ({}))) as { token?: string; error?: string })
        : {};
      if (!res.ok || !data.token) {
        if (res.status === 409 && authStatus.configured) {
          setAuthStatus((prev) => ({ ...prev, configured: false }));
          setAuthError('No manager password is set yet. Create your new password below.');
          return;
        }
        const fallbackMsg =
          res.status === 404
            ? 'Manager API not found (HTTP 404). Make sure vercel.json and api/index.js are pushed to GitHub & deployed.'
            : res.status === 503
              ? 'Database unavailable (HTTP 503). Add DATABASE_URL in Vercel Settings and redeploy.'
              : !contentType.includes('application/json')
                ? `Server returned an unexpected response (HTTP ${res.status}).`
                : 'Authentication failed.';
        setAuthError(data.error || fallbackMsg);
        return;
      }
      setAuthStatus((prev) => ({ ...prev, configured: true }));
      setAuthPassword('');
      setAuthConfirmPassword('');
      setManagerToken(data.token);
    } catch {
      setAuthError('Network error. Please try again.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleChangeManagerPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managerToken) return;
    setMgrPwError(null);
    if (mgrNewPassword.length < 4) {
      setMgrPwError('New password must be at least 4 characters.');
      return;
    }
    if (mgrNewPassword !== mgrConfirmPassword) {
      setMgrPwError('New passwords do not match.');
      return;
    }
    setMgrPwSubmitting(true);
    try {
      const res = await fetch('/api/manager/auth/password', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerToken}`,
        },
        body: JSON.stringify({
          currentPassword: mgrCurrentPassword,
          newPassword: mgrNewPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMgrPwError(data.error || 'Failed to update manager password.');
        return;
      }
      setIsManagerPwModalOpen(false);
      setMgrCurrentPassword('');
      setMgrNewPassword('');
      setMgrConfirmPassword('');
      showSuccess('Manager password updated.');
    } catch {
      setMgrPwError('Network error while updating password.');
    } finally {
      setMgrPwSubmitting(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managerToken && !isCloudAdmin) return;
    setCreateError(null);
    const normalizedUsername = newUsername.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{2,32}$/.test(normalizedUsername)) {
      setCreateError('Username must be 2-32 characters using letters, numbers, _, ., or - (no spaces).');
      return;
    }
    const trimmedOwnerEmail = newOwnerEmail.trim().toLowerCase();
    if (trimmedOwnerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedOwnerEmail)) {
      setCreateError('Enter a valid Google email address or leave it blank.');
      return;
    }
    const rawBalanceText = newInitialBalance.replace(/[,\s]/g, '');
    const parsedInitialBalance = rawBalanceText === '' ? 0 : Number(rawBalanceText);
    if (!Number.isFinite(parsedInitialBalance) || parsedInitialBalance < 0) {
      setCreateError('Enter a valid starting balance (0 or more).');
      return;
    }
    const submittedPassword = newPassword;
    if (managerToken && submittedPassword.length > 0 && submittedPassword.length < 4) {
      setCreateError('Password must be at least 4 characters.');
      return;
    }
    if (!isCloudAdmin && submittedPassword.length < 4) {
      setCreateError('Password must be at least 4 characters.');
      return;
    }
    setCreateSubmitting(true);

    try {
      let createdUser: SafeManagedUser | null = null;

      if (isCloudAdmin) {
        createdUser = await createOrEnsureOperatorInCloud({
          username: normalizedUsername,
          displayName: newDisplayName.trim(),
          ownerEmail: trimmedOwnerEmail,
          initialBalance: parsedInitialBalance,
        });
      }

      if (managerToken && submittedPassword.length >= 4) {
        const res = await fetch('/api/manager/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${managerToken}`,
          },
          body: JSON.stringify({
            username: normalizedUsername,
            displayName: newDisplayName.trim(),
            password: submittedPassword,
            initialBalance: parsedInitialBalance,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          user?: SafeManagedUser;
          error?: string;
        };
        if (!res.ok) {
          if (!isCloudAdmin) {
            setCreateError(data.error || 'Failed to create user.');
            return;
          }
        } else if (!createdUser && data.user) {
          createdUser = data.user;
        }
      }

      setIsCreateOpen(false);
      setNewUsername('');
      setNewDisplayName('');
      setNewOwnerEmail('');
      setNewPassword('');
      setNewInitialBalance('0');
      setCopiedCreatedCreds(false);
      if (createdUser) {
        setCreatedAccount({
          username: createdUser.username,
          password: submittedPassword,
          balance: createdUser.balance,
          ownerEmail: createdUser.ownerEmail,
        });
      }
      showSuccess(
        isCloudAdmin
          ? `User "${normalizedUsername}" saved permanently in Cloud Database.`
          : `User "${createdUser?.username}" created and ready to log in on the Game.`
      );
      if (managerToken) await loadOverview(undefined, { silent: true, syncControls: false });
      if (isCloudAdmin) await refreshCloudLedger();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Network error while creating user.');
    } finally {
      setCreateSubmitting(false);
    }
  };

  const handleBalanceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!managerToken && !isCloudAdmin) || !balanceModal) return;
    setBalanceError(null);
    const normalizedAmount = balanceAmount.replace(/[,\s]/g, '');
    const amount = Number(normalizedAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setBalanceError('Enter a valid amount greater than 0.');
      return;
    }

    setBalanceSubmitting(true);
    try {
      const targetUser = balanceModal.user;
      const action = balanceModal.action;
      const note = balanceNote.trim();
      let updatedBalance: number | null = null;

      if (isCloudAdmin) {
        const result = await adjustBalanceInCloud({
          username: targetUser.username,
          action,
          amount,
          note,
        });
        updatedBalance = result.user.balance;
        writeManagerBalanceGuard([result.user]);
        setCloudTransactions((prev) => [result.transaction, ...prev].slice(0, 300));
        setCloudUsers((prev) =>
          prev
            ? prev.map((u) => (u.username === result.user.username ? result.user : u))
            : [result.user]
        );
      }

      if (managerToken) {
        const res = await fetch(`/api/manager/users/${targetUser.id}/balance`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${managerToken}`,
          },
          body: JSON.stringify({ action, amount, note }),
        }).catch(() => null);
        if (res && res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            user?: SafeManagedUser;
            transaction?: AccountTransaction;
          };
          if (!isCloudAdmin && data.user) {
            updatedBalance = data.user.balance;
            const updatedUser = data.user;
            writeManagerBalanceGuard([updatedUser]);
            const addedTx = data.transaction;
            setOverview((prev) => {
              if (!prev) return prev;
              const nextUsers = prev.users.map((u) =>
                u.id === updatedUser.id ? { ...updatedUser, cardsCount: u.cardsCount } : u
              );
              const nextTransactions = addedTx
                ? [addedTx, ...prev.transactions].slice(0, 500)
                : prev.transactions;
              const totalBalance =
                Math.round(nextUsers.reduce((s, u) => s + u.balance, 0) * 100) / 100;
              const totalCredited =
                Math.round(nextUsers.reduce((s, u) => s + u.totalCredited, 0) * 100) / 100;
              const totalDeducted =
                Math.round(nextUsers.reduce((s, u) => s + u.totalDeducted, 0) * 100) / 100;
              return {
                ...prev,
                users: nextUsers,
                transactions: nextTransactions,
                summary: { ...prev.summary, totalBalance, totalCredited, totalDeducted },
              };
            });
          }
        } else if (!isCloudAdmin) {
          const errData = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {};
          setBalanceError(errData.error || 'Balance update failed.');
          return;
        }
      }

      const verb = action === 'credit' ? 'Topped up' : 'Deducted';
      setBalanceModal(null);
      setBalanceAmount('');
      setBalanceNote('');
      const newBalText = updatedBalance !== null ? ` New balance: ${updatedBalance.toFixed(2)} Br.` : '';
      showSuccess(`${verb} ${amount.toFixed(2)} Birr for ${targetUser.username}.${newBalText}`);
      if (managerToken) await loadOverview(undefined, { silent: true, syncControls: false });
    } catch (err) {
      setBalanceError(
        err instanceof Error ? err.message : 'Network error while updating balance.'
      );
    } finally {
      setBalanceSubmitting(false);
    }
  };

  const handleToggleUserStatus = async (user: SafeManagedUser) => {
    if (!managerToken && !isCloudAdmin) return;
    const nextStatus = user.status === 'active' ? 'blocked' : 'active';
    setActionError(null);
    try {
      if (isCloudAdmin) {
        await updateOperatorFieldsInCloud(user.username, { status: nextStatus });
      }
      if (managerToken) {
        const res = await fetch(`/api/manager/users/${user.id}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${managerToken}`,
          },
          body: JSON.stringify({ status: nextStatus }),
        }).catch(() => null);
        if (!isCloudAdmin && (!res || !res.ok)) {
          const data = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {};
          setActionError(data.error || 'Failed to update status.');
          return;
        }
      }
      showSuccess(
        nextStatus === 'blocked'
          ? `${user.username} is now blocked from the game.`
          : `${user.username} has been granted permission.`
      );
      if (managerToken) await loadOverview(undefined, { silent: true, syncControls: false });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Network error while updating status.');
    }
  };

  const handleSaveOwnerEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCloudAdmin || !emailModalUser) return;
    setEmailModalError(null);
    const cleaned = editOwnerEmail.trim().toLowerCase();
    if (cleaned && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setEmailModalError('Enter a valid Google email address or leave empty to unlink.');
      return;
    }
    setEmailModalSubmitting(true);
    try {
      await updateOperatorFieldsInCloud(emailModalUser.username, { ownerEmail: cleaned });
      showSuccess(
        cleaned
          ? `Linked ${cleaned} to "${emailModalUser.username}".`
          : `Removed Google email link from "${emailModalUser.username}".`
      );
      setEmailModalUser(null);
      setEditOwnerEmail('');
    } catch (err) {
      setEmailModalError(err instanceof Error ? err.message : 'Failed to update Google email.');
    } finally {
      setEmailModalSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managerToken || !passwordModalUser) return;
    setResetPasswordError(null);
    if (resetPasswordInput.length < 4) {
      setResetPasswordError('Password must be at least 4 characters.');
      return;
    }

    setResetPasswordSubmitting(true);
    try {
      const res = await fetch(`/api/manager/users/${passwordModalUser.id}/password`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerToken}`,
        },
        body: JSON.stringify({ password: resetPasswordInput }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setResetPasswordError(data.error || 'Failed to update password.');
        return;
      }
      const targetName = passwordModalUser.username;
      setPasswordModalUser(null);
      setResetPasswordInput('');
      showSuccess(`Password updated for ${targetName}.`);
    } catch {
      setResetPasswordError('Network error while resetting password.');
    } finally {
      setResetPasswordSubmitting(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if ((!managerToken && !isCloudAdmin) || !deleteTargetUser) return;
    const target = deleteTargetUser;
    setDeleteTargetUser(null);
    try {
      if (isCloudAdmin) {
        await deleteOperatorInCloud(target.username);
      }
      if (managerToken) {
        const res = await fetch(`/api/manager/users/${target.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${managerToken}` },
        }).catch(() => null);
        if (!isCloudAdmin && (!res || !res.ok)) {
          setActionError('Failed to remove user.');
          return;
        }
      }
      showSuccess(`Removed user ${target.username}.`);
      if (managerToken) await loadOverview(undefined, { silent: true, syncControls: false });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Network error while deleting user.');
    }
  };

  const handleSaveGameControls = async (nextLocked?: boolean) => {
    if (!managerToken && !isCloudAdmin) return;
    const currentLocked = isCloudAdmin
      ? Boolean(cloudGameControl?.globalLocked ?? overview?.gameControl?.globalLocked)
      : Boolean(overview?.gameControl?.globalLocked);
    const desiredLocked = nextLocked !== undefined ? nextLocked : currentLocked;
    setSavingControl(true);
    setActionError(null);
    try {
      const parsedStake = Number(remoteStakeInput);
      const parsedCommission = Number(remoteCommissionInput);
      const stake = Number.isFinite(parsedStake) && parsedStake >= 1 ? parsedStake : 10;
      const commission = Number.isFinite(parsedCommission)
        ? Math.min(100, Math.max(0, parsedCommission))
        : 20;

      if (isCloudAdmin) {
        await saveGameConfigInCloud({
          globalLocked: desiredLocked,
          notice: lockNoticeInput.trim(),
          stakeAmount: stake,
          commissionPercent: commission,
        });
      }

      if (managerToken) {
        const res = await fetch('/api/manager/control', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${managerToken}`,
          },
          body: JSON.stringify({
            globalLocked: desiredLocked,
            notice: lockNoticeInput.trim(),
            settings: { stakeAmount: stake, commissionPercent: commission },
          }),
        }).catch(() => null);
        if (!isCloudAdmin && (!res || !res.ok)) {
          setActionError('Failed to update remote game controls.');
          return;
        }
      }
      showSuccess('Remote game settings updated.');
      if (managerToken) await loadOverview(undefined, { silent: true, syncControls: !isCloudAdmin });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Network error while saving game controls.'
      );
    } finally {
      setSavingControl(false);
    }
  };

  const handleCopyManagerLink = async () => {
    const url = `${window.location.origin}/m`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleCopyGameLink = async () => {
    const url = `${window.location.origin}/play`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedGameLink(true);
    window.setTimeout(() => setCopiedGameLink(false), 1800);
  };

  const handleCopyUserLoginLink = async (user: SafeManagedUser) => {
    const url = `${window.location.origin}/play?u=${encodeURIComponent(user.username)}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedUserLinkId(user.id);
    showSuccess(`Login link copied for "${user.username}". Open it on any mobile or PC.`);
    window.setTimeout(
      () => setCopiedUserLinkId((cur) => (cur === user.id ? null : cur)),
      2000
    );
  };

  const handleExportBackup = async () => {
    if (!managerToken) return;
    setBackupBusy(true);
    setActionError(null);
    try {
      const res = await fetch('/api/manager/backup', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${managerToken}` },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Failed to export backup.');
      }
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `sky1-manager-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      showSuccess('Manager backup downloaded.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to export backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleDownloadFullOfflineApp = async (
    format: 'zip' | 'html' | 'online-zip' | 'handoff'
  ) => {
    if (!managerToken) {
      setActionError('Sign in with your Manager password first to download.');
      return;
    }
    setFullDownloadBusy(format);
    setActionError(null);
    try {
      const endpoint =
        format === 'handoff'
          ? '/api/manager/project-handoff'
          : format === 'online-zip'
            ? '/api/manager/online-full-zip'
            : format === 'zip'
              ? '/api/manager/offline-full-zip'
              : '/api/manager/offline-full-html';
      const res = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${managerToken}` },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Failed to download file.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        format === 'handoff'
          ? 'PROJECT_HANDOFF.md'
          : format === 'online-zip'
            ? 'SKY1-Bingo-Online-Full.zip'
            : format === 'zip'
              ? 'SKY1-Bingo-Full-App.zip'
              : 'SKY1-Bingo-Full.html';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showSuccess(
        format === 'handoff'
          ? 'PROJECT_HANDOFF.md downloaded.'
          : format === 'online-zip'
            ? 'Online full application ZIP downloaded (source code + backup + audio).'
            : format === 'zip'
              ? 'Full offline app ZIP downloaded (Game + Manager + Cards).'
              : 'Full offline HTML downloaded (Game + Manager + Cards).'
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to download file.');
    } finally {
      setFullDownloadBusy(null);
    }
  };

  const handleRestoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !managerToken) return;
    setBackupBusy(true);
    setActionError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const res = await fetch('/api/manager/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerToken}`,
        },
        body: JSON.stringify(parsed),
      });
      const data = (await res.json().catch(() => ({}))) as {
        restoredUsers?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to restore backup.');
      }
      showSuccess(`Restored ${data.restoredUsers ?? 0} user account(s).`);
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Invalid backup file.');
    } finally {
      setBackupBusy(false);
    }
  };

  const effectiveOverview = useMemo<OverviewPayload | null>(() => {
    if (isCloudAdmin && cloudUsers !== null) {
      const localCardMap = new Map<string, number>();
      const localDisplayIdMap = new Map<string, string>();
      for (const lu of overview?.users ?? []) {
        const key = lu.username.toLowerCase();
        if (typeof lu.cardsCount === 'number') {
          localCardMap.set(key, lu.cardsCount);
        }
        if (lu.displayUserId) {
          localDisplayIdMap.set(key, lu.displayUserId);
        }
      }
      const mergedUsers: SafeManagedUser[] = cloudUsers.map((cu) => ({
        ...cu,
        displayUserId: localDisplayIdMap.get(cu.username.toLowerCase()) ?? cu.displayUserId,
        cardsCount: localCardMap.get(cu.username.toLowerCase()) ?? 0,
      }));
      const histMap = new Map<string, GameHistoryEntry>();
      for (const h of overview?.history ?? []) {
        histMap.set(h.id, h);
      }
      for (const h of cloudHistory) {
        const prev = histMap.get(h.id);
        if (!prev || (h.calledCount ?? 0) >= (prev.calledCount ?? 0)) {
          histMap.set(h.id, h);
        }
      }
      const mergedHistory = Array.from(histMap.values()).sort(
        (a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt)
      );

      const round2 = (n: number) => Math.round(n * 100) / 100;
      const totalBalance = round2(mergedUsers.reduce((s, u) => s + u.balance, 0));
      const totalCredited = round2(mergedUsers.reduce((s, u) => s + u.totalCredited, 0));
      const totalDeducted = round2(mergedUsers.reduce((s, u) => s + u.totalDeducted, 0));
      const totalGameFees = round2(mergedUsers.reduce((s, u) => s + u.totalGameFees, 0));
      const totalGames = Math.max(
        mergedUsers.reduce((s, u) => s + u.gamesCount, 0),
        mergedHistory.length
      );
      const historyBet = round2(
        mergedHistory.reduce((s, h) => s + h.cartelaCount * h.stakeAmount, 0)
      );
      const historyProfit = round2(
        mergedHistory.reduce(
          (s, h) => s + (h.cartelaCount * h.stakeAmount * h.commissionPercent) / 100,
          0
        )
      );
      const totalPlayersBet = Math.max(
        round2(mergedUsers.reduce((s, u) => s + u.totalBetHandled, 0)),
        historyBet
      );
      const totalHouseProfit = Math.max(totalGameFees, historyProfit);

      return {
        users: mergedUsers,
        transactions: cloudTransactions,
        history: mergedHistory,
        gameControl: cloudGameControl ??
          overview?.gameControl ?? { globalLocked: false, notice: '', updatedAt: new Date().toISOString() },
        settings: {
          stakeAmount: cloudGameControl?.stakeAmount ?? overview?.settings?.stakeAmount ?? 10,
          commissionPercent:
            cloudGameControl?.commissionPercent ?? overview?.settings?.commissionPercent ?? 20,
        },
        summary: {
          totalUsers: mergedUsers.length,
          activeUsers: mergedUsers.filter((u) => u.status === 'active').length,
          blockedUsers: mergedUsers.filter((u) => u.status === 'blocked').length,
          totalBalance,
          totalCredited,
          totalDeducted,
          totalGameFees,
          totalGames,
          totalPlayersBet,
          totalHouseProfit,
        },
      };
    }
    // Wait for Cloud users when signed in as Cloud Admin instead of flashing wiped local 0.00
    if (isCloudAdmin && cloudUsers === null) {
      return null;
    }
    if (!overview) return null;
    // Protect against ephemeral server restarts wiping data/users.json back to all zeros
    const guardMap = readManagerBalanceGuard();
    writeManagerBalanceGuard(overview.users);
    const protectedUsers = overview.users.map((u) => {
      if (!isBlankWipedUser(u)) return u;
      const saved = guardMap[u.username.toLowerCase()];
      if (!saved || isBlankWipedUser(saved)) return u;
      return {
        ...u,
        balance: saved.balance,
        totalCredited: saved.totalCredited,
        totalDeducted: saved.totalDeducted,
        totalGameFees: saved.totalGameFees,
        totalBetHandled: saved.totalBetHandled,
        gamesCount: saved.gamesCount,
        ownerEmail: saved.ownerEmail ?? u.ownerEmail,
      };
    });
    const round2 = (n: number) => Math.round(n * 100) / 100;
    return {
      ...overview,
      users: protectedUsers,
      summary: {
        ...overview.summary,
        totalBalance: round2(protectedUsers.reduce((s, u) => s + u.balance, 0)),
        totalCredited: round2(protectedUsers.reduce((s, u) => s + u.totalCredited, 0)),
        totalDeducted: round2(protectedUsers.reduce((s, u) => s + u.totalDeducted, 0)),
        totalGameFees: round2(protectedUsers.reduce((s, u) => s + u.totalGameFees, 0)),
      },
    };
  }, [isCloudAdmin, cloudUsers, cloudTransactions, cloudHistory, cloudGameControl, overview]);

  const missingLocalUsersCount = useMemo(() => {
    if (!isCloudAdmin || !cloudUsers || !overview?.users?.length) return 0;
    const cloudSet = new Set(cloudUsers.map((u) => u.username.toLowerCase()));
    return overview.users.filter((u) => !cloudSet.has(u.username.toLowerCase())).length;
  }, [isCloudAdmin, cloudUsers, overview?.users]);

  const filteredUsers = useMemo(() => {
    const users = effectiveOverview?.users ?? [];
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (userFilter !== 'all' && u.status !== userFilter) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        (u.ownerEmail ?? '').toLowerCase().includes(q)
      );
    });
  }, [effectiveOverview?.users, searchQuery, userFilter]);

  const filteredTransactions = useMemo(() => {
    const list = effectiveOverview?.transactions ?? [];
    if (selectedReportUser === 'all') return list;
    return list.filter((tx) => tx.username === selectedReportUser);
  }, [effectiveOverview?.transactions, selectedReportUser]);

  const filteredHistory = useMemo(() => {
    const list = effectiveOverview?.history ?? [];
    if (selectedReportUser === 'all') return list;
    return list.filter((entry) => entry.username === selectedReportUser);
  }, [effectiveOverview?.history, selectedReportUser]);

  const weeklyReportData = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayBuckets: Array<{
      key: string;
      label: string;
      games: number;
      bet: number;
      win: number;
      profit: number;
    }> = [];
    const bucketMap = new Map<string, (typeof dayBuckets)[number]>();

    for (let i = 0; i < 7; i += 1) {
      const d = new Date(todayStart - i * 24 * 60 * 60 * 1000);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const key = `${y}-${m}-${day}`;
      const label =
        i === 0
          ? 'Today'
          : i === 1
            ? 'Yesterday'
            : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
      const row = { key, label, games: 0, bet: 0, win: 0, profit: 0 };
      dayBuckets.push(row);
      bucketMap.set(key, row);
    }

    let totalGames = 0;
    let totalBet = 0;
    let totalWin = 0;
    let totalProfit = 0;

    for (const entry of filteredHistory) {
      if (!entry?.playedAt) continue;
      const dt = new Date(entry.playedAt);
      if (Number.isNaN(dt.getTime())) continue;
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const day = String(dt.getDate()).padStart(2, '0');
      const key = `${y}-${m}-${day}`;
      const bucket = bucketMap.get(key);
      if (!bucket) continue;

      const bet = Math.round(entry.cartelaCount * entry.stakeAmount * 100) / 100;
      const profit = Math.round(bet * (entry.commissionPercent / 100) * 100) / 100;
      const win = Math.max(0, Math.round((bet - profit) * 100) / 100);

      bucket.games += 1;
      bucket.bet = Math.round((bucket.bet + bet) * 100) / 100;
      bucket.win = Math.round((bucket.win + win) * 100) / 100;
      bucket.profit = Math.round((bucket.profit + profit) * 100) / 100;

      totalGames += 1;
      totalBet = Math.round((totalBet + bet) * 100) / 100;
      totalWin = Math.round((totalWin + win) * 100) / 100;
      totalProfit = Math.round((totalProfit + profit) * 100) / 100;
    }

    return { rows: dayBuckets, totalGames, totalBet, totalWin, totalProfit };
  }, [filteredHistory]);

  const handleManagerSignOut = () => {
    setIsDrawerOpen(false);
    setManagerToken(null);
    setOverview(null);
    if (firebaseUser) {
      void signOutFirebase();
    }
  };

  const handleSelectManagerTab = (tab: ManagerTab) => {
    setActiveTab(tab);
    if (tab === 'settings') {
      setSettingsSection(null);
    }
    setIsDrawerOpen(false);
  };

  const handleCopyCartelas = async (e: React.FormEvent) => {
    e.preventDefault();
    setCopyError(null);
    setCopyResult(null);
    if (!managerToken) {
      setCopyError('Sign in with your Manager Password to copy cards between accounts.');
      return;
    }
    const sourceUserId = copySourceId.trim();
    const targetUserId = copyTargetId.trim();
    if (!sourceUserId || !targetUserId) {
      setCopyError('Enter both source User ID and target User ID.');
      return;
    }
    if (sourceUserId.toLowerCase() === targetUserId.toLowerCase()) {
      setCopyError('Source and target User IDs must be different.');
      return;
    }
    setCopyBusy(true);
    try {
      const res = await fetch('/api/manager/copy-cartelas', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerToken}`,
        },
        body: JSON.stringify({
          sourceUserId,
          targetUserId,
          mode: copyMode,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        sourceUsername?: string;
        targetUsername?: string;
        sourceCardCount?: number;
        copiedCount?: number;
        skippedCount?: number;
        totalTargetCards?: number;
        mode?: 'merge' | 'replace';
        error?: string;
      };
      if (!res.ok) {
        setCopyError(data.error || 'Failed to copy cards.');
        return;
      }
      const resultPayload = {
        sourceUsername: data.sourceUsername ?? sourceUserId,
        targetUsername: data.targetUsername ?? targetUserId,
        sourceCardCount: data.sourceCardCount ?? 0,
        copiedCount: data.copiedCount ?? 0,
        skippedCount: data.skippedCount ?? 0,
        totalTargetCards: data.totalTargetCards ?? 0,
        mode: data.mode ?? copyMode,
      };
      setCopyResult(resultPayload);
      showSuccess(
        `Copied ${resultPayload.copiedCount} card(s) from "${resultPayload.sourceUsername}" to "${resultPayload.targetUsername}".`
      );
      await loadOverview(undefined, { silent: true, syncControls: false });
    } catch {
      setCopyError('Network error while copying cards.');
    } finally {
      setCopyBusy(false);
    }
  };

  const handleCopyShopDisplayId = async (value: string, rowId: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedShopId(rowId);
    showSuccess(`Copied User ID: ${value}`);
    window.setTimeout(() => setCopiedShopId((cur) => (cur === rowId ? null : cur)), 1800);
  };

  const analyticsByShop = useMemo(() => {
    const map = new Map<
      string,
      { username: string; games: number; bet: number; win: number; profit: number }
    >();
    const historyList = effectiveOverview?.history ?? [];
    for (const entry of historyList) {
      const key = (entry.username || 'unknown').toLowerCase();
      const prev = map.get(key) ?? {
        username: entry.username || 'unknown',
        games: 0,
        bet: 0,
        win: 0,
        profit: 0,
      };
      const bet = Math.round(entry.cartelaCount * entry.stakeAmount * 100) / 100;
      const profit = Math.round(bet * (entry.commissionPercent / 100) * 100) / 100;
      const win = Math.max(0, Math.round((bet - profit) * 100) / 100);
      prev.games += 1;
      prev.bet = Math.round((prev.bet + bet) * 100) / 100;
      prev.win = Math.round((prev.win + win) * 100) / 100;
      prev.profit = Math.round((prev.profit + profit) * 100) / 100;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.profit - a.profit);
  }, [effectiveOverview?.history]);

  if (authStatus.loading) {
    return (
      <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-500">Loading Account Manager...</div>
      </div>
    );
  }

  if (!managerToken && !isCloudAdmin) {
    return (
      <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#2563eb]">
              <ShieldCheck className="w-4 h-4" />
              <span>SKY1 Manager Mobile Portal</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {authStatus.configured ? 'Account Manager Sign In' : 'Create Manager Password'}
            </h1>
            <p className="text-sm text-slate-600">
              {authStatus.configured
                ? 'Enter your manager password to manage user accounts, balances, and game access.'
                : 'Set the administrator password to protect this standalone Account Manager.'}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="manager-password" className="block text-xs font-semibold text-slate-700">
                {authStatus.configured ? 'Manager Password' : 'New Manager Password'}
              </label>
              <div className="relative">
                <input
                  id="manager-password"
                  type={showAuthPassword ? 'text' : 'password'}
                  autoFocus
                  required
                  minLength={4}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Enter password (min 4 characters)"
                  className="w-full min-h-[46px] pl-3.5 pr-11 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowAuthPassword((prev) => !prev)}
                  aria-label={showAuthPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showAuthPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {!authStatus.configured && (
              <div className="space-y-1.5">
                <label
                  htmlFor="manager-password-confirm"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Confirm Manager Password
                </label>
                <input
                  id="manager-password-confirm"
                  type={showAuthPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={authConfirmPassword}
                  onChange={(e) => setAuthConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full min-h-[46px] px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700"
              >
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full min-h-[46px] px-4 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {authSubmitting
                ? 'Verifying...'
                : authStatus.configured
                  ? 'Sign In to Manager'
                  : 'Save Password & Continue'}
            </button>
          </form>

          <div className="pt-2 border-t border-slate-200 space-y-2">
            <button
              type="button"
              disabled={cloudConnecting}
              onClick={() => void handleConnectCloudGoogle()}
              className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Cloud className="w-4 h-4 text-[#2563eb]" />
              <span>
                {cloudConnecting ? 'Connecting Google...' : 'Sign in with Google (Cloud Admin)'}
              </span>
            </button>
            {isCloudNonAdmin && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                <span className="truncate">
                  {firebaseUser?.email} is not Cloud Admin.
                </span>
                <button
                  type="button"
                  onClick={() => void handleDisconnectCloudGoogle()}
                  className="font-bold underline shrink-0 cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-200">
            <PWAInstallButton variant="card" mode="phone" targetPath="/manager" />
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  const summary = effectiveOverview?.summary;
  const users = effectiveOverview?.users ?? [];
  const gameControl = effectiveOverview?.gameControl;

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors ${
        activeTab === 'settings'
          ? 'bg-[#0b1437] text-white'
          : 'bg-[#f8fafc] text-slate-900'
      }`}
    >
      {/* Collapsible Back Office Drawer Overlay */}
      {isDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Back Office Menu"
        >
          {/* Drawer Panel */}
          <aside className="relative w-[272px] max-w-[82vw] h-full bg-[#0f1a3a] text-white flex flex-col shadow-2xl border-r border-white/10">
            <div className="px-6 py-6 flex items-center justify-between border-b border-white/10">
              <span className="font-display text-2xl font-bold tracking-tight text-white">
                Back Office
              </span>
              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                aria-label="Close Back Office menu"
                className="w-7 h-7 rounded-full bg-white text-[#0f1a3a] hover:bg-slate-200 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-1">
              {(
                [
                  { id: 'dashboard', label: 'Dashboard', icon: Home },
                  { id: 'weekly-reports', label: 'Weekly Reports', icon: ClipboardList },
                  { id: 'shops', label: 'Shops', icon: PieChart },
                  { id: 'admin-pkg', label: 'Admin PKG', icon: UserCog },
                  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
                  { id: 'settings', label: 'Settings', icon: Settings },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectManagerTab(item.id)}
                    className={`relative w-full flex items-center gap-4 px-4 py-3.5 rounded-lg text-[15px] font-semibold transition-colors cursor-pointer text-left ${
                      isActive
                        ? 'bg-white/10 text-white'
                        : 'text-slate-200 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>{item.label}</span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute right-0 top-2 bottom-2 w-1 rounded-full bg-[#6366f1]"
                      />
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleManagerSignOut}
                className="w-full flex items-center gap-4 px-4 py-3.5 rounded-lg text-[15px] font-semibold text-slate-200 hover:bg-white/5 hover:text-white transition-colors cursor-pointer text-left"
              >
                <Lock className="w-5 h-5 shrink-0" />
                <span>Sign Out</span>
              </button>
            </nav>
          </aside>

          {/* Backdrop */}
          <button
            type="button"
            aria-label="Dismiss menu backdrop"
            onClick={() => setIsDrawerOpen(false)}
            className="flex-1 h-full bg-[#060b1d]/75 cursor-default"
          />
        </div>
      )}

      {/* Dark Navy Top Header with 3-Line Menu Toggle */}
      <header className="sticky top-0 z-40 h-14 sm:h-16 bg-[#0d1633] border-b border-white/10 px-3.5 sm:px-6 flex items-center justify-between gap-3 shrink-0 text-white">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setIsDrawerOpen((prev) => !prev)}
            aria-label={isDrawerOpen ? 'Collapse menu' : 'Expand menu'}
            aria-expanded={isDrawerOpen}
            className="w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap block truncate">
              {activeTab === 'dashboard'
                ? 'Dashboard'
                : activeTab === 'weekly-reports'
                  ? 'Weekly Reports'
                  : activeTab === 'shops'
                    ? 'Shops'
                    : activeTab === 'admin-pkg'
                      ? 'Admin PKG'
                      : activeTab === 'transactions'
                        ? 'Transactions'
                        : 'Settings'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (managerToken) void loadOverview();
              if (isCloudAdmin) void refreshCloudLedger();
            }}
            disabled={isLoadingOverview}
            aria-label="Refresh manager data"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingOverview ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setIsCreateOpen(true);
            }}
            className="min-h-[36px] sm:min-h-[40px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span className="max-[420px]:hidden">Create User</span>
            <span className="hidden max-[420px]:inline">Add</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 pt-4 sm:pt-6 pb-10 space-y-5 sm:space-y-6">
        {/* Feedback Banners */}
        {(actionError || actionSuccess) && (
          <div className="space-y-2">
            {actionError && (
              <div
                role="alert"
                className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm font-medium text-red-700 flex items-center justify-between gap-3"
              >
                <span>{actionError}</span>
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  className="text-red-500 hover:text-red-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {actionSuccess && (
              <div
                role="status"
                className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-medium text-emerald-700 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{actionSuccess}</span>
              </div>
            )}
          </div>
        )}

        {/* Cloud Database Sync Control Bar (Dashboard & Settings -> User control) */}
        {(activeTab === 'dashboard' || (activeTab === 'settings' && settingsSection === 'user-control')) && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
            isCloudAdmin
              ? 'bg-blue-50/70 border-blue-200'
              : 'bg-amber-50/70 border-amber-200'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0 text-xs sm:text-sm">
            <Cloud
              className={`w-4 h-4 shrink-0 ${isCloudAdmin ? 'text-[#2563eb]' : 'text-amber-700'}`}
            />
            {isCloudAdmin ? (
              <span className="font-semibold text-slate-900 truncate">
                Cloud Database Synced ({firebaseUser?.email})
              </span>
            ) : (
              <span className="font-semibold text-amber-900">
                Connect Google Cloud Sync so balances never reset on updates, devices, or browsers.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isCloudAdmin ? (
              <>
                {missingLocalUsersCount > 0 && (
                  <button
                    type="button"
                    disabled={cloudSyncingUsers}
                    onClick={() => void handleSyncLocalUsers()}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {cloudSyncingUsers
                        ? 'Syncing...'
                        : `Sync ${missingLocalUsersCount} Local User${missingLocalUsersCount > 1 ? 's' : ''}`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleDisconnectCloudGoogle()}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={cloudConnecting}
                onClick={() => void handleConnectCloudGoogle()}
                className="min-h-[34px] px-3.5 py-1 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{cloudConnecting ? 'Connecting...' : 'Connect Cloud Sync (Google)'}</span>
              </button>
            )}
          </div>
        </div>
        )}

        {/* Settings Tab: Dark Navy Controls Hub matching screenshot */}
        {activeTab === 'settings' && (
          <section className="space-y-7 pt-1">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-300/80">Pages/Settings</p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
                Settings
              </h1>
            </div>

            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-slate-300/90">Controls</h2>
                {settingsSection && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsSection(null);
                      setCopyError(null);
                      setCopyResult(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300 hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>All Controls</span>
                  </button>
                )}
              </div>

              {/* 5 Blue Rounded-Square Tiles (3 on top, 2 centered below — exact match) */}
              <div className="max-w-lg mx-auto space-y-6">
                <div className="grid grid-cols-3 gap-4 sm:gap-6">
                  <button
                    type="button"
                    onClick={() =>
                      setSettingsSection((cur) => (cur === 'user-control' ? null : 'user-control'))
                    }
                    className="group flex flex-col items-center gap-2.5 cursor-pointer focus:outline-none"
                  >
                    <span
                      className={`w-24 h-24 sm:w-28 sm:h-28 rounded-xl bg-[#2752ad] hover:bg-[#2f60c7] border transition-all flex items-center justify-center shadow-lg ${
                        settingsSection === 'user-control'
                          ? 'border-white ring-2 ring-blue-300 scale-[1.03]'
                          : 'border-white/25'
                      }`}
                    >
                      <PlusCircle className="w-10 h-10 sm:w-11 sm:h-11 text-white stroke-[2]" />
                    </span>
                    <span className="text-sm font-medium text-white text-center leading-tight">
                      User control
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCreateError(null);
                      setIsCreateOpen(true);
                    }}
                    className="group flex flex-col items-center gap-2.5 cursor-pointer focus:outline-none"
                  >
                    <span className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl bg-[#2752ad] hover:bg-[#2f60c7] border border-white/25 transition-all flex items-center justify-center shadow-lg">
                      <Pencil className="w-9 h-9 sm:w-10 sm:h-10 text-white fill-white/90" />
                    </span>
                    <span className="text-sm font-medium text-white text-center leading-tight">
                      Create
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCopyError(null);
                      setCopyResult(null);
                      setSettingsSection((cur) => (cur === 'copy-cards' ? null : 'copy-cards'));
                    }}
                    className="group flex flex-col items-center gap-2.5 cursor-pointer focus:outline-none"
                  >
                    <span
                      className={`w-24 h-24 sm:w-28 sm:h-28 rounded-xl bg-[#2752ad] hover:bg-[#2f60c7] border transition-all flex items-center justify-center shadow-lg ${
                        settingsSection === 'copy-cards'
                          ? 'border-white ring-2 ring-blue-300 scale-[1.03]'
                          : 'border-white/25'
                      }`}
                    >
                      <Files className="w-10 h-10 sm:w-11 sm:h-11 text-white stroke-[2]" />
                    </span>
                    <span className="text-sm font-medium text-white text-center leading-tight">
                      Copy Cards
                    </span>
                  </button>
                </div>

                <div className="flex items-start justify-center gap-6 sm:gap-10">
                  <button
                    type="button"
                    onClick={() =>
                      setSettingsSection((cur) => (cur === 'shop-id' ? null : 'shop-id'))
                    }
                    className="group flex flex-col items-center gap-2.5 cursor-pointer focus:outline-none"
                  >
                    <span
                      className={`w-24 h-24 sm:w-28 sm:h-28 rounded-xl bg-[#2752ad] hover:bg-[#2f60c7] border transition-all flex items-center justify-center shadow-lg ${
                        settingsSection === 'shop-id'
                          ? 'border-white ring-2 ring-blue-300 scale-[1.03]'
                          : 'border-white/25'
                      }`}
                    >
                      <Hash className="w-10 h-10 sm:w-11 sm:h-11 text-white stroke-[2.5]" />
                    </span>
                    <span className="text-sm font-medium text-white text-center leading-tight">
                      Shop ID
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setSettingsSection((cur) => (cur === 'analytics' ? null : 'analytics'))
                    }
                    className="group flex flex-col items-center gap-2.5 cursor-pointer focus:outline-none"
                  >
                    <span
                      className={`w-24 h-24 sm:w-28 sm:h-28 rounded-xl bg-[#2752ad] hover:bg-[#2f60c7] border transition-all flex items-center justify-center shadow-lg ${
                        settingsSection === 'analytics'
                          ? 'border-white ring-2 ring-blue-300 scale-[1.03]'
                          : 'border-white/25'
                      }`}
                    >
                      <Hash className="w-10 h-10 sm:w-11 sm:h-11 text-white stroke-[2.5]" />
                    </span>
                    <span className="text-sm font-medium text-white text-center leading-tight">
                      Game Analytics
                    </span>
                  </button>

                  {!isAlreadyOfflineBundle && (
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsSection((cur) =>
                          cur === 'download-app' ? null : 'download-app'
                        )
                      }
                      className="group flex flex-col items-center gap-2.5 cursor-pointer focus:outline-none"
                    >
                      <span
                        className={`w-24 h-24 sm:w-28 sm:h-28 rounded-xl bg-[#2752ad] hover:bg-[#2f60c7] border transition-all flex items-center justify-center shadow-lg ${
                          settingsSection === 'download-app'
                            ? 'border-white ring-2 ring-blue-300 scale-[1.03]'
                            : 'border-white/25'
                        }`}
                      >
                        <Download className="w-10 h-10 sm:w-11 sm:h-11 text-white stroke-[2]" />
                      </span>
                      <span className="text-sm font-medium text-white text-center leading-tight">
                        Download App
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Settings -> Download Full App Panel (Offline & Online side by side) */}
            {settingsSection === 'download-app' && !isAlreadyOfflineBundle && (
              <div className="max-w-4xl mx-auto space-y-4">
                {!managerToken && (
                  <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5">
                    Sign in with your Manager password to export all accounts and cartelas.
                  </p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Card 1: Offline Full App */}
                  <div className="bg-white text-slate-900 border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-xl">
                    <div className="space-y-2.5">
                      <h2 className="font-display text-lg font-bold text-slate-900">
                        Offline Full App
                      </h2>
                      <p className="text-sm text-slate-600">
                        ኢንተርኔት ሳይኖር የሚሠራ ሙሉ አፕልኬሽን (ሁሉንም ተጠቃሚዎች፣ ማናጀር፣ ካርቴላዎች እና 76 የድምጽ ቅጂዎች የያዘ)።
                      </p>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1">
                        <p><strong>1.</strong> ZIP ፋይሉን Extract ያድርጉ።</p>
                        <p><strong>2.</strong> ጌም፡ <strong>Start-Game.bat</strong> / <strong>SKY1-Bingo-Full.html</strong></p>
                        <p><strong>3.</strong> ማናጀር፡ <strong>Start-Manager.bat</strong></p>
                        <p><strong>4.</strong> ካርቴላ ማየት፡ <strong>Start-Cards.bat</strong></p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={fullDownloadBusy !== null || !managerToken}
                        onClick={() => void handleDownloadFullOfflineApp('zip')}
                        className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>
                          {fullDownloadBusy === 'zip'
                            ? 'Preparing...'
                            : 'Offline Full (ZIP)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={fullDownloadBusy !== null || !managerToken}
                        onClick={() => void handleDownloadFullOfflineApp('html')}
                        className="min-h-[44px] px-3.5 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>
                          {fullDownloadBusy === 'html'
                            ? 'Preparing...'
                            : 'Single .html'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Card 2: Online Full App (Deployable Source + Backup) */}
                  <div className="bg-white text-slate-900 border border-emerald-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-xl">
                    <div className="space-y-2.5">
                      <h2 className="font-display text-lg font-bold text-slate-900">
                        Online Full App
                      </h2>
                      <p className="text-sm text-slate-600">
                        በ Online ሰርቨር (Render / VPS / Local Server) ላይ የሚጫን ሙሉው የጌሙ ፋይል — ሶርስ ኮድ፣ ዳታቤዝ ስኬማ፣ ማናጀር፣ ድምጾች እና የባካፕ ፋይል የያዘ።
                      </p>
                      <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-3 text-xs text-emerald-950 space-y-1">
                        <p><strong>•</strong> ሙሉ ፕሮጀክት፡ Game (/) + Manager (/m) + Cards (/cards)</p>
                        <p><strong>•</strong> 76 የድምጽ ቅጂዎች + 800 ካርቴላዎች + Server & DB</p>
                        <p><strong>•</strong> <strong>manager-backup.json</strong> (ሁሉም user፣ password እና ካርቴላዎች)</p>
                        <p><strong>•</strong> <strong>README-DEPLOY.txt</strong> + <strong>Start-Online-Server.bat</strong></p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={fullDownloadBusy !== null || !managerToken}
                        onClick={() => void handleDownloadFullOfflineApp('online-zip')}
                        className="min-h-[44px] px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>
                          {fullDownloadBusy === 'online-zip'
                            ? 'Preparing Online ZIP...'
                            : 'Online Full (ZIP)'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Card 3: Separate Project Handoff (.md) Download */}
                <div className="bg-white text-slate-900 border border-indigo-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-xl">
                  <div className="space-y-1">
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Project Handoff
                    </h2>
                    <p className="text-sm text-slate-600">
                      ስለ ፕሮጀክቱ ሙሉ መግለጫ (ፋይሎች፣ ዳታቤዝ፣ API፣ ቅንብሮች እና የ Render መመሪያ) የያዘውን <strong>PROJECT_HANDOFF.md</strong> ፋይል ለብቻው ያውርዱ።
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={fullDownloadBusy !== null || !managerToken}
                    onClick={() => void handleDownloadFullOfflineApp('handoff')}
                    className="min-h-[44px] px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {fullDownloadBusy === 'handoff'
                        ? 'Downloading...'
                        : 'Download Handoff (.md)'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Settings -> Copy Cards Panel (copy cards from one User ID to another) */}
            {settingsSection === 'copy-cards' && (
              <form
                onSubmit={handleCopyCartelas}
                className="max-w-2xl mx-auto bg-white text-slate-900 border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5 shadow-xl"
              >
                <div className="border-b border-slate-200 pb-3 flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Copy Cards Between Users
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Enter the Source User ID and Target User ID (or pick from the list) to copy all saved cartela cards.
                    </p>
                  </div>
                  <Files className="w-5 h-5 text-[#2563eb] shrink-0 mt-0.5" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="copy-source-id"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      From User ID (Source)
                    </label>
                    <input
                      id="copy-source-id"
                      type="text"
                      required
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={copySourceId}
                      onChange={(e) => setCopySourceId(e.target.value)}
                      placeholder="12-digit User ID or username"
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 font-mono-num text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {users.length > 0 && (
                      <select
                        aria-label="Pick source user"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) setCopySourceId(e.target.value);
                        }}
                        className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                      >
                        <option value="">Choose source shop...</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.displayUserId || u.username}>
                            {u.username} — {u.displayUserId || u.id} ({u.cardsCount ?? 0} cards)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="copy-target-id"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      To User ID (Target)
                    </label>
                    <input
                      id="copy-target-id"
                      type="text"
                      required
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={copyTargetId}
                      onChange={(e) => setCopyTargetId(e.target.value)}
                      placeholder="12-digit User ID or username"
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 font-mono-num text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {users.length > 0 && (
                      <select
                        aria-label="Pick target user"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) setCopyTargetId(e.target.value);
                        }}
                        className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                      >
                        <option value="">Choose target shop...</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.displayUserId || u.username}>
                            {u.username} — {u.displayUserId || u.id} ({u.cardsCount ?? 0} cards)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-slate-700">Copy Mode</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                        copyMode === 'merge'
                          ? 'bg-blue-50 border-[#2563eb]'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="radio"
                        name="copy-mode"
                        checked={copyMode === 'merge'}
                        onChange={() => setCopyMode('merge')}
                        className="mt-0.5 accent-[#2563eb]"
                      />
                      <span className="text-xs">
                        <strong className="block text-slate-900">Merge (Keep Existing)</strong>
                        <span className="text-slate-500">Adds missing card numbers without deleting target cards.</span>
                      </span>
                    </label>
                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                        copyMode === 'replace'
                          ? 'bg-amber-50 border-amber-500'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="radio"
                        name="copy-mode"
                        checked={copyMode === 'replace'}
                        onChange={() => setCopyMode('replace')}
                        className="mt-0.5 accent-amber-600"
                      />
                      <span className="text-xs">
                        <strong className="block text-slate-900">Replace All Target Cards</strong>
                        <span className="text-slate-500">Replaces target user&apos;s cards with exact copies from source.</span>
                      </span>
                    </label>
                  </div>
                </div>

                {copyError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                  >
                    {copyError}
                  </div>
                )}

                {copyResult && (
                  <div
                    role="status"
                    className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-xs text-emerald-800 space-y-1"
                  >
                    <p className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Copied {copyResult.copiedCount} card(s) from {copyResult.sourceUsername} to{' '}
                        {copyResult.targetUsername}.
                      </span>
                    </p>
                    <p className="font-mono-num text-[11px] text-emerald-700">
                      Source: {copyResult.sourceCardCount} · Skipped: {copyResult.skippedCount} ·
                      Target total: {copyResult.totalTargetCards}
                    </p>
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCopySourceId('');
                      setCopyTargetId('');
                      setCopyError(null);
                      setCopyResult(null);
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs sm:text-sm font-medium text-slate-700 cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="submit"
                    disabled={copyBusy}
                    className="min-h-[40px] px-5 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Files className="w-4 h-4" />
                    <span>{copyBusy ? 'Copying...' : 'Copy Cards'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* Settings -> Shop ID Panel (list every user's unique 12-char User ID with Copy) */}
            {settingsSection === 'shop-id' && (
              <div className="max-w-3xl mx-auto bg-white text-slate-900 border border-slate-200 rounded-xl overflow-hidden shadow-xl">
                <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900">Shop IDs</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Each shop has its own unique 12-character User ID. Copy an ID to paste into Copy Cards.
                    </p>
                  </div>
                  <Hash className="w-5 h-5 text-[#2563eb] shrink-0" />
                </div>

                {users.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No shops created yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {users.map((u) => {
                      const displayId = u.displayUserId || u.id;
                      return (
                        <div
                          key={u.id}
                          className="p-4 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-sm text-slate-900">
                                {u.username}
                              </span>
                              <span className="text-[11px] font-mono-num text-slate-500">
                                {u.cardsCount ?? 0} cards
                              </span>
                            </div>
                            <p className="font-mono-num text-sm font-bold text-[#2563eb] mt-0.5 break-all">
                              {displayId}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleCopyShopDisplayId(displayId, u.id)}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563eb] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              {copiedShopId === u.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedShopId === u.id ? 'Copied' : 'Copy ID'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCopySourceId(displayId);
                                setCopyError(null);
                                setCopyResult(null);
                                setSettingsSection('copy-cards');
                              }}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                            >
                              Use Source
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCopyTargetId(displayId);
                                setCopyError(null);
                                setCopyResult(null);
                                setSettingsSection('copy-cards');
                              }}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                            >
                              Use Target
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Settings -> Game Analytics Panel */}
            {settingsSection === 'analytics' && (
              <div className="max-w-4xl mx-auto space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white text-slate-900 border border-slate-200 rounded-xl p-4 space-y-1">
                    <p className="text-xs font-medium text-slate-500">Total Games</p>
                    <p className="font-mono-num text-xl font-bold text-slate-900">
                      {summary?.totalGames ?? 0}
                    </p>
                  </div>
                  <div className="bg-white text-slate-900 border border-slate-200 rounded-xl p-4 space-y-1">
                    <p className="text-xs font-medium text-slate-500">Total Bet Pool</p>
                    <p className="font-mono-num text-xl font-bold text-slate-900">
                      {(summary?.totalPlayersBet ?? 0).toFixed(2)} Br
                    </p>
                  </div>
                  <div className="bg-white text-slate-900 border border-slate-200 rounded-xl p-4 space-y-1">
                    <p className="text-xs font-medium text-slate-500">House Profit</p>
                    <p className="font-mono-num text-xl font-bold text-emerald-700">
                      {(summary?.totalHouseProfit ?? 0).toFixed(2)} Br
                    </p>
                  </div>
                  <div className="bg-white text-slate-900 border border-slate-200 rounded-xl p-4 space-y-1">
                    <p className="text-xs font-medium text-slate-500">Active / Blocked</p>
                    <p className="font-mono-num text-xl font-bold text-[#2563eb]">
                      {summary?.activeUsers ?? 0} / {summary?.blockedUsers ?? 0}
                    </p>
                  </div>
                </div>

                <div className="bg-white text-slate-900 border border-slate-200 rounded-xl overflow-hidden shadow-xl">
                  <div className="p-5 border-b border-slate-200">
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Shop Performance Breakdown
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Recorded games, bet volume, player win pool, and profit per shop.
                    </p>
                  </div>
                  {analyticsByShop.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      No game analytics recorded yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-3 px-4">Shop</th>
                            <th className="py-3 px-4 text-right">Games</th>
                            <th className="py-3 px-4 text-right">Bet</th>
                            <th className="py-3 px-4 text-right">Win</th>
                            <th className="py-3 px-4 text-right">Profit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-sm">
                          {analyticsByShop.map((row) => (
                            <tr key={row.username} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4 font-semibold text-slate-900">
                                {row.username}
                              </td>
                              <td className="py-3 px-4 text-right font-mono-num text-slate-900">
                                {row.games}
                              </td>
                              <td className="py-3 px-4 text-right font-mono-num text-slate-900 whitespace-nowrap">
                                {row.bet.toFixed(2)} Br
                              </td>
                              <td className="py-3 px-4 text-right font-mono-num text-[#2563eb] whitespace-nowrap">
                                {row.win.toFixed(2)} Br
                              </td>
                              <td className="py-3 px-4 text-right font-mono-num font-bold text-emerald-700 whitespace-nowrap">
                                {row.profit.toFixed(2)} Br
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Settings -> User control Panel (App URLs, Backup/Restore, Password, PWA + Remote Control below) */}
            {settingsSection === 'user-control' && (
              <div className="space-y-4">
                <div className="bg-white text-slate-900 border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900">Game URL:</span>
                      <span className="font-mono-num text-[#2563eb] font-semibold">/play</span>
                    </div>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900">Manager URL:</span>
                      <span className="font-mono-num text-slate-700 font-semibold">/m</span>
                    </div>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900">Cards URL:</span>
                      <span className="font-mono-num text-emerald-700 font-semibold">/cards</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyGameLink}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 hover:bg-blue-100 text-xs font-semibold text-[#2563eb] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      {copiedGameLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5" />}
                      <span>{copiedGameLink ? 'Game URL Copied' : 'Copy Game URL'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyManagerLink}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? 'Manager URL Copied' : 'Copy Manager URL'}</span>
                    </button>

                    {managerToken && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleExportBackup()}
                          disabled={backupBusy}
                          title="Download all accounts, passwords, balances & cards"
                          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Backup</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => restoreInputRef.current?.click()}
                          disabled={backupBusy}
                          title="Restore accounts from backup file"
                          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Restore</span>
                        </button>
                        <input
                          ref={restoreInputRef}
                          type="file"
                          accept="application/json,.json"
                          onChange={(e) => void handleRestoreBackupFile(e)}
                          className="hidden"
                        />
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (managerToken) void loadOverview();
                        if (isCloudAdmin) void refreshCloudLedger();
                      }}
                      disabled={isLoadingOverview}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOverview ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                <div className="bg-white text-slate-900 border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      Security & App Install
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Update your Manager login password or install SKY1 Manager on your device.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {managerToken && (
                      <button
                        type="button"
                        onClick={() => {
                          setMgrPwError(null);
                          setMgrCurrentPassword('');
                          setMgrNewPassword('');
                          setMgrConfirmPassword('');
                          setIsManagerPwModalOpen(true);
                        }}
                        className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0f1a3a] hover:bg-[#1a2954] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>Change Manager Password</span>
                      </button>
                    )}
                    <PWAInstallButton variant="compact" mode="phone" targetPath="/manager" />
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* 4-Column Financial KPI Row (Dashboard only) */}
        {activeTab === 'dashboard' && (isLoadingOverview && !effectiveOverview ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-1">
              <p className="text-[11px] sm:text-xs font-medium text-slate-500">Total Balances</p>
              <p className="font-mono-num text-lg sm:text-2xl font-bold text-slate-900">
                {(summary?.totalBalance ?? 0).toFixed(2)} Br
              </p>
              <p className="text-[11px] sm:text-xs text-slate-500 font-mono-num">
                {summary?.totalUsers ?? 0} total accounts
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-1">
              <p className="text-[11px] sm:text-xs font-medium text-slate-500">House Profit</p>
              <p className="font-mono-num text-lg sm:text-2xl font-bold text-emerald-700">
                {(summary?.totalHouseProfit ?? 0).toFixed(2)} Br
              </p>
              <p className="text-[11px] sm:text-xs text-slate-500 font-mono-num">
                {summary?.totalGames ?? 0} games · {(summary?.totalPlayersBet ?? 0).toFixed(0)} Br bet
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-1">
              <p className="text-[11px] sm:text-xs font-medium text-slate-500">Total Credits</p>
              <p className="font-mono-num text-lg sm:text-2xl font-bold text-slate-900">
                {(summary?.totalCredited ?? 0).toFixed(2)} Br
              </p>
              <p className="text-[11px] sm:text-xs text-slate-500 font-mono-num">
                Ded {(summary?.totalDeducted ?? 0).toFixed(0)} · Fees {(summary?.totalGameFees ?? 0).toFixed(0)}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-1">
              <p className="text-[11px] sm:text-xs font-medium text-slate-500">Access State</p>
              <p
                className={`text-lg sm:text-2xl font-bold ${
                  gameControl?.globalLocked ? 'text-red-600' : 'text-emerald-700'
                }`}
              >
                {gameControl?.globalLocked ? 'Paused' : 'Active'}
              </p>
              <p className="text-[11px] sm:text-xs text-slate-500 font-mono-num">
                {summary?.activeUsers ?? 0} active · {summary?.blockedUsers ?? 0} blocked
              </p>
            </div>
          </section>
        ))}

        {/* Remote Game Control Panel (Dashboard & Settings -> User control) */}
        {(activeTab === 'dashboard' || (activeTab === 'settings' && settingsSection === 'user-control')) && (
          <section className="bg-white text-slate-900 border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Remote Game Control
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Control game access, bet price, and house cut remotely without opening the game menu.
                </p>
              </div>

              <button
                type="button"
                disabled={savingControl}
                onClick={() => void handleSaveGameControls(!gameControl?.globalLocked)}
                className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                  gameControl?.globalLocked
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
              >
                {gameControl?.globalLocked ? (
                  <>
                    <Unlock className="w-4 h-4" />
                    <span>Resume All Games</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Pause All Games</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="remote-stake" className="block text-xs font-semibold text-slate-700">
                  Default Bet Amount (Birr)
                </label>
                <input
                  id="remote-stake"
                  type="number"
                  min={1}
                  value={remoteStakeInput}
                  onChange={(e) => setRemoteStakeInput(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 font-mono-num text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="remote-commission"
                  className="block text-xs font-semibold text-slate-700"
                >
                  House Cut (%)
                </label>
                <input
                  id="remote-commission"
                  type="number"
                  min={0}
                  max={100}
                  value={remoteCommissionInput}
                  onChange={(e) => setRemoteCommissionInput(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 font-mono-num text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="lock-notice" className="block text-xs font-semibold text-slate-700">
                  Pause Notice (Optional)
                </label>
                <div className="flex gap-2">
                  <input
                    id="lock-notice"
                    type="text"
                    value={lockNoticeInput}
                    onChange={(e) => setLockNoticeInput(e.target.value)}
                    placeholder="Reason when paused..."
                    className="flex-1 min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    disabled={savingControl}
                    onClick={() => void handleSaveGameControls()}
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Shops / Users & Balances Section (Dashboard & Shops tab) */}
        {(activeTab === 'dashboard' || activeTab === 'shops') && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  User Accounts & Balances
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Create credentials, top up or deduct Birr balance, block users, and grant access.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search user..."
                    aria-label="Search users"
                    className="min-h-[38px] pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'active', label: 'Active' },
                      { id: 'blocked', label: 'Blocked' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setUserFilter(f.id)}
                      className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        userFilter === f.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {users.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-medium text-slate-700">
                  No operator accounts created yet.
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Create a username and password here to control game access, balance credits, and permissions.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCreateError(null);
                    setIsCreateOpen(true);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Create First User</span>
                </button>
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No users match your search filter.
              </div>
            ) : (
              <>
                {/* Phone Card List */}
                <div className="md:hidden divide-y divide-slate-200">
                  {filteredUsers.map((user) => (
                    <div key={user.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-base text-slate-900 truncate">
                              {user.username}
                            </span>
                            {user.status === 'active' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                                <CheckCircle2 className="w-3 h-3" />
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 bg-red-50 px-2 py-0.5 rounded-md">
                                <Ban className="w-3 h-3" />
                                Blocked
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {user.displayName !== user.username ? user.displayName : 'Operator account'}
                            {' · '}
                            {user.cardsCount ?? 0} cards · {user.gamesCount} games
                          </p>
                          {user.ownerEmail && (
                            <p className="text-[11px] text-[#2563eb] mt-0.5 truncate">
                              {user.ownerEmail}
                            </p>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-mono-num text-lg font-bold text-slate-900">
                            {user.balance.toFixed(2)} Br
                          </div>
                          <div className="font-mono-num text-[11px] text-slate-500">
                            {user.totalGameFees.toFixed(0)} Br fees
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-6 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setBalanceError(null);
                            setBalanceAmount('');
                            setBalanceNote('');
                            setBalanceModal({ user, action: 'credit' });
                          }}
                          className="col-span-2 min-h-[40px] px-2.5 py-2 rounded-lg bg-emerald-50 active:bg-emerald-100 text-emerald-700 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Top Up</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setBalanceError(null);
                            setBalanceAmount('');
                            setBalanceNote('');
                            setBalanceModal({ user, action: 'deduct' });
                          }}
                          aria-label={`Deduct balance from ${user.username}`}
                          className="col-span-1 min-h-[40px] px-2 py-2 rounded-lg bg-amber-50 active:bg-amber-100 text-amber-800 text-xs font-bold inline-flex items-center justify-center gap-0.5 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleUserStatus(user)}
                          className={`col-span-1 min-h-[40px] px-2 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center cursor-pointer ${
                            user.status === 'active'
                              ? 'bg-red-50 active:bg-red-100 text-red-700'
                              : 'bg-blue-50 active:bg-blue-100 text-blue-700'
                          }`}
                          aria-label={user.status === 'active' ? `Block ${user.username}` : `Grant access to ${user.username}`}
                        >
                          {user.status === 'active' ? <Ban className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleCopyUserLoginLink(user)}
                          aria-label={`Copy game login link for ${user.username}`}
                          title="Copy game login link for mobile or PC"
                          className="col-span-1 min-h-[40px] rounded-lg bg-blue-50 active:bg-blue-100 text-[#2563eb] flex items-center justify-center cursor-pointer"
                        >
                          {copiedUserLinkId === user.id ? (
                            <Check className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Link2 className="w-4 h-4" />
                          )}
                        </button>

                        <div className="col-span-1 flex gap-1">
                          {isCloudAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setEmailModalError(null);
                                setEditOwnerEmail(user.ownerEmail ?? '');
                                setEmailModalUser(user);
                              }}
                              aria-label={`Assign Google email for ${user.username}`}
                              className="flex-1 min-h-[40px] rounded-lg bg-slate-100 active:bg-blue-50 text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              <Mail className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {managerToken && (
                            <button
                              type="button"
                              onClick={() => {
                                setResetPasswordError(null);
                                setResetPasswordInput('');
                                setPasswordModalUser(user);
                              }}
                              aria-label={`Reset password for ${user.username}`}
                              className="flex-1 min-h-[40px] rounded-lg bg-slate-100 active:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTargetUser(user)}
                            aria-label={`Delete ${user.username}`}
                            className="flex-1 min-h-[40px] rounded-lg bg-slate-100 active:bg-red-50 text-slate-500 hover:text-red-600 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">User / Branch</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Balance</th>
                        <th className="py-3 px-4 text-right">Fees / Bet</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {filteredUsers.map((user) => (
                        <tr key={user.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-900">{user.username}</div>
                            <div className="text-xs text-slate-500">
                              {user.displayName !== user.username ? user.displayName : 'Operator account'}
                            </div>
                            {user.ownerEmail && (
                              <div className="text-[11px] text-[#2563eb] mt-0.5 truncate max-w-[200px]">
                                {user.ownerEmail}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            {user.status === 'active' ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Active</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600">
                                <Ban className="w-3.5 h-3.5" />
                                <span>Blocked</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-num font-bold text-slate-900">
                            {user.balance.toFixed(2)} Br
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-num text-xs text-slate-600">
                            <div>{user.totalGameFees.toFixed(2)} Br fees</div>
                            <div className="text-slate-400">
                              {user.cardsCount ?? 0} cards · {user.gamesCount} games ·{' '}
                              {user.totalBetHandled.toFixed(0)} Br
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setBalanceError(null);
                                  setBalanceAmount('');
                                  setBalanceNote('');
                                  setBalanceModal({ user, action: 'credit' });
                                }}
                                className="min-h-[34px] px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Top Up</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setBalanceError(null);
                                  setBalanceAmount('');
                                  setBalanceNote('');
                                  setBalanceModal({ user, action: 'deduct' });
                                }}
                                className="min-h-[34px] px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                                <span>Deduct</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleToggleUserStatus(user)}
                                className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                                  user.status === 'active'
                                    ? 'bg-red-50 hover:bg-red-100 text-red-700'
                                    : 'bg-blue-50 hover:bg-blue-100 text-blue-700'
                                }`}
                              >
                                {user.status === 'active' ? (
                                  <>
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>Block</span>
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Grant Access</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleCopyUserLoginLink(user)}
                                aria-label={`Copy game login link for ${user.username}`}
                                title="Copy login link to send to any mobile or PC"
                                className="min-h-[34px] px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-[#2563eb] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                {copiedUserLinkId === user.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Link2 className="w-3.5 h-3.5" />
                                )}
                                <span>{copiedUserLinkId === user.id ? 'Copied' : 'Login Link'}</span>
                              </button>

                              {isCloudAdmin && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEmailModalError(null);
                                    setEditOwnerEmail(user.ownerEmail ?? '');
                                    setEmailModalUser(user);
                                  }}
                                  aria-label={`Assign Google email for ${user.username}`}
                                  title="Link Google email for cross-device Cloud Sync login"
                                  className="min-h-[34px] px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#2563eb] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Mail className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {managerToken && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetPasswordError(null);
                                    setResetPasswordInput('');
                                    setPasswordModalUser(user);
                                  }}
                                  aria-label={`Reset password for ${user.username}`}
                                  className="min-h-[34px] px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setDeleteTargetUser(user)}
                                aria-label={`Delete ${user.username}`}
                                className="min-h-[34px] px-2 py-1 rounded-md bg-slate-100 hover:bg-red-50 text-slate-500 hover:text-red-600 text-xs font-semibold inline-flex items-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}

        {/* Admin PKG Tab (Package & Credit Summary per Shop) */}
        {activeTab === 'admin-pkg' && (
          <section className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs font-medium text-slate-500">Total Credits Issued</p>
                <p className="font-mono-num text-xl font-bold text-slate-900">
                  {(summary?.totalCredited ?? 0).toFixed(2)} Br
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs font-medium text-slate-500">Total Game Fees</p>
                <p className="font-mono-num text-xl font-bold text-emerald-700">
                  {(summary?.totalGameFees ?? 0).toFixed(2)} Br
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs font-medium text-slate-500">Total Deducted</p>
                <p className="font-mono-num text-xl font-bold text-amber-700">
                  {(summary?.totalDeducted ?? 0).toFixed(2)} Br
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs font-medium text-slate-500">Remaining Shop Balance</p>
                <p className="font-mono-num text-xl font-bold text-[#2563eb]">
                  {(summary?.totalBalance ?? 0).toFixed(2)} Br
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs font-medium text-slate-500">Active Shops</p>
                <p className="font-mono-num text-xl font-bold text-emerald-700">
                  {summary?.activeUsers ?? 0}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs font-medium text-slate-500">Blocked Shops</p>
                <p className="font-mono-num text-xl font-bold text-red-600">
                  {summary?.blockedUsers ?? 0}
                </p>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Shop Package & Balance Summary
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manage credit packages, game fees, and remaining balances for each shop.
                </p>
              </div>
              {users.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">No shops created yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">Shop</th>
                        <th className="py-3 px-4 text-right">Balance</th>
                        <th className="py-3 px-4 text-right">Credited</th>
                        <th className="py-3 px-4 text-right">Deducted</th>
                        <th className="py-3 px-4 text-right">Fees</th>
                        <th className="py-3 px-4 text-right">PKG Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {users.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{u.username}</div>
                            <div className="font-mono-num text-[11px] text-slate-500">
                              {u.gamesCount} games · {u.status}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                            {u.balance.toFixed(2)} Br
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-emerald-700 whitespace-nowrap">
                            {u.totalCredited.toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-amber-700 whitespace-nowrap">
                            {u.totalDeducted.toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-slate-700 whitespace-nowrap">
                            {u.totalGameFees.toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setBalanceError(null);
                                  setBalanceAmount('');
                                  setBalanceNote('Package top up');
                                  setBalanceModal({ user: u, action: 'credit' });
                                }}
                                className="min-h-[32px] px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Add</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setBalanceError(null);
                                  setBalanceAmount('');
                                  setBalanceNote('Package deduction');
                                  setBalanceModal({ user: u, action: 'deduct' });
                                }}
                                className="min-h-[32px] px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                                <span>Deduct</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Transactions Tab (Dashboard & Transactions tab) */}
        {(activeTab === 'dashboard' || activeTab === 'transactions') && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Accounting & Balance Ledger
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every deposit, balance deduction, and automatic round fee across all users.
                </p>
              </div>

              {users.length > 0 && (
                <select
                  aria-label="Filter transactions by user"
                  value={selectedReportUser}
                  onChange={(e) => setSelectedReportUser(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="all">All Users</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.username}>
                      {u.username}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No balance transactions recorded yet.
              </div>
            ) : (
              <>
                {/* Phone Card List */}
                <div className="md:hidden divide-y divide-slate-200">
                  {filteredTransactions.slice(0, activeTab === 'dashboard' ? 12 : 200).map((tx) => (
                    <div key={tx.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-slate-900">{tx.username}</span>
                          <span
                            className={`text-[11px] font-semibold ${
                              tx.type === 'credit'
                                ? 'text-emerald-700'
                                : tx.type === 'deduct'
                                  ? 'text-amber-700'
                                  : 'text-blue-700'
                            }`}
                          >
                            {tx.type === 'credit' ? 'Top Up' : tx.type === 'deduct' ? 'Deduct' : 'Game Fee'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 truncate mt-0.5">{tx.note}</p>
                        <p className="font-mono-num text-[11px] text-slate-400 mt-0.5">
                          {formatDateTime(tx.createdAt)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`font-mono-num text-sm font-bold ${
                            tx.type === 'credit' ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {tx.type === 'credit' ? '+' : '-'}
                          {tx.amount.toFixed(2)} Br
                        </div>
                        <div className="font-mono-num text-[11px] text-slate-500">
                          Bal: {tx.balanceAfter.toFixed(2)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">Time</th>
                        <th className="py-3 px-4">User</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                        <th className="py-3 px-4 text-right">Balance After</th>
                        <th className="py-3 px-4">Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {filteredTransactions.slice(0, activeTab === 'dashboard' ? 12 : 200).map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono-num text-xs text-slate-500 whitespace-nowrap">
                            {formatDateTime(tx.createdAt)}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900">{tx.username}</td>
                          <td className="py-3 px-4 text-xs font-semibold">
                            {tx.type === 'credit' ? (
                              <span className="text-emerald-700">Top Up</span>
                            ) : tx.type === 'deduct' ? (
                              <span className="text-amber-700">Deduct</span>
                            ) : (
                              <span className="text-blue-700">Game Fee</span>
                            )}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono-num font-bold whitespace-nowrap ${
                              tx.type === 'credit' ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {tx.type === 'credit' ? '+' : '-'}
                            {tx.amount.toFixed(2)} Br
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                            {tx.balanceAfter.toFixed(2)} Br
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                            {tx.note}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}

        {/* Weekly Reports Tab */}
        {activeTab === 'weekly-reports' && (
          <section className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs font-medium text-slate-500">7-Day Games</p>
                <p className="font-mono-num text-xl font-bold text-slate-900">
                  {weeklyReportData.totalGames}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs font-medium text-slate-500">7-Day Total Bet</p>
                <p className="font-mono-num text-xl font-bold text-slate-900">
                  {weeklyReportData.totalBet.toFixed(2)} Br
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs font-medium text-slate-500">7-Day Players Win</p>
                <p className="font-mono-num text-xl font-bold text-[#2563eb]">
                  {weeklyReportData.totalWin.toFixed(2)} Br
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs font-medium text-slate-500">7-Day Profit</p>
                <p className="font-mono-num text-xl font-bold text-emerald-700">
                  {weeklyReportData.totalProfit.toFixed(2)} Br
                </p>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Weekly Breakdown (Last 7 Days)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Daily totals for games played, total bet, player win pool, and house profit.
                  </p>
                </div>
                {users.length > 0 && (
                  <select
                    aria-label="Filter weekly reports by shop"
                    value={selectedReportUser}
                    onChange={(e) => setSelectedReportUser(e.target.value)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  >
                    <option value="all">All Shops</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.username}>
                        {u.username}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#1d4ed8] text-white text-xs font-semibold">
                      <th className="py-3 px-4">Day</th>
                      <th className="py-3 px-4 text-right">Games</th>
                      <th className="py-3 px-4 text-right">Bet</th>
                      <th className="py-3 px-4 text-right">WIN</th>
                      <th className="py-3 px-4 text-right">PROFIT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {weeklyReportData.rows.map((row) => (
                      <tr key={row.key} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                          {row.label}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-900">
                          {row.games}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-900 whitespace-nowrap">
                          {row.bet.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#2563eb] whitespace-nowrap">
                          {row.win.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-emerald-700 whitespace-nowrap">
                          {row.profit.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Game Round Financial History
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Live record of completed rounds, bet pools, and house profit.
                </p>
              </div>

              {users.length > 0 && (
                <select
                  aria-label="Filter game reports by operator"
                  value={selectedReportUser}
                  onChange={(e) => setSelectedReportUser(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="all">All Operators</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.username}>
                      {u.username}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {filteredHistory.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No completed games recorded yet.
              </div>
            ) : (
              <>
                {/* Phone Card List */}
                <div className="md:hidden divide-y divide-slate-200">
                  {filteredHistory.map((entry) => {
                    const bet = entry.cartelaCount * entry.stakeAmount;
                    const profit = (bet * entry.commissionPercent) / 100;
                    return (
                      <div key={entry.id} className="p-4 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-900">
                              {entry.username || '—'}
                            </span>
                            {entry.winnerCardNumber && (
                              <span className="font-mono-num text-[11px] font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                                #{entry.winnerCardNumber}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                            {entry.cartelaCount} cards · {bet.toFixed(0)} Br bet
                          </p>
                          <p className="font-mono-num text-[11px] text-slate-400 mt-0.5">
                            {formatDateTime(entry.playedAt)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono-num text-sm font-bold text-emerald-700">
                            +{profit.toFixed(2)} Br
                          </div>
                          <div className="text-[11px] text-slate-500">House profit</div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">Played At</th>
                        <th className="py-3 px-4">Operator</th>
                        <th className="py-3 px-4 text-right">Cartelas</th>
                        <th className="py-3 px-4 text-right">Players Bet</th>
                        <th className="py-3 px-4 text-right">House Profit</th>
                        <th className="py-3 px-4 text-right">Winner Card</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {filteredHistory.map((entry) => {
                        const bet = entry.cartelaCount * entry.stakeAmount;
                        const profit = (bet * entry.commissionPercent) / 100;
                        return (
                          <tr key={entry.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-mono-num text-xs text-slate-500 whitespace-nowrap">
                              {formatDateTime(entry.playedAt)}
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-900">
                              {entry.username || '—'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-slate-900">
                              {entry.cartelaCount}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900">
                              {bet.toFixed(2)} Br
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-bold text-emerald-700">
                              {profit.toFixed(2)} Br
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                              {entry.winnerCardNumber ? `#${entry.winnerCardNumber}` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
          </section>
        )}
      </main>

      <OfflineIndicator />

      {/* Create User Modal */}
      {isCreateOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCreateUser}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="create-user-title" className="font-display text-lg font-bold text-slate-900">
                Create Operator Account
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="new-username" className="block text-xs font-semibold text-slate-700">
                  Username
                </label>
                <input
                  id="new-username"
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  autoFocus
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="e.g. bole_shop1"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-[11px] text-slate-500">
                  Lowercase letters, numbers, _, ., - only (no spaces).
                </p>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="new-display-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Branch / Display Name (Optional)
                </label>
                <input
                  id="new-display-name"
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="e.g. Bole Hall"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="new-owner-email"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Assigned Google Email (Optional)
                </label>
                <input
                  id="new-owner-email"
                  type="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={newOwnerEmail}
                  onChange={(e) => setNewOwnerEmail(e.target.value)}
                  placeholder="e.g. operator@gmail.com"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-[11px] text-slate-500">
                  Allows this operator to sign in on any device or browser with live cloud balance.
                </p>
              </div>

              <div className="space-y-1">
                <label htmlFor="new-password" className="block text-xs font-semibold text-slate-700">
                  Password {isCloudAdmin && !managerToken ? '(Optional for Cloud-only)' : ''}
                </label>
                <div className="relative">
                  <input
                    id="new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required={!isCloudAdmin}
                    minLength={isCloudAdmin ? undefined : 4}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 4 characters"
                    className="w-full min-h-[42px] pl-3 pr-10 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="new-initial-balance"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Starting Balance (Birr)
                </label>
                <input
                  id="new-initial-balance"
                  type="text"
                  inputMode="decimal"
                  value={newInitialBalance}
                  onChange={(e) => setNewInitialBalance(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 font-mono-num text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {createError && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {createError}
              </p>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createSubmitting}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-sm font-semibold text-white cursor-pointer"
              >
                {createSubmitting ? 'Creating...' : 'Create Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Top Up / Deduct Balance Modal */}
      {balanceModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="balance-modal-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleBalanceSubmit}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="balance-modal-title" className="font-display text-lg font-bold text-slate-900">
                {balanceModal.action === 'credit' ? 'Top Up Balance' : 'Deduct Balance'}
              </h2>
              <button
                type="button"
                onClick={() => setBalanceModal(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-600">
              Account: <span className="font-semibold text-slate-900">{balanceModal.user.username}</span>
              <span className="mx-1.5">·</span>
              Current:{' '}
              <span className="font-mono-num font-bold text-slate-900">
                {balanceModal.user.balance.toFixed(2)} Br
              </span>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="balance-amount" className="block text-xs font-semibold text-slate-700">
                  Amount (Birr)
                </label>
                <input
                  id="balance-amount"
                  type="text"
                  inputMode="decimal"
                  required
                  autoFocus
                  value={balanceAmount}
                  onChange={(e) => setBalanceAmount(e.target.value)}
                  placeholder="e.g. 500 or 1,000"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 font-mono-num text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="balance-note" className="block text-xs font-semibold text-slate-700">
                  Note (Optional)
                </label>
                <input
                  id="balance-note"
                  type="text"
                  value={balanceNote}
                  onChange={(e) => setBalanceNote(e.target.value)}
                  placeholder={balanceModal.action === 'credit' ? 'Cash deposit' : 'Settlement'}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {balanceError && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {balanceError}
              </p>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setBalanceModal(null)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={balanceSubmitting}
                className={`min-h-[40px] px-4 py-2 rounded-lg text-sm font-semibold text-white cursor-pointer ${
                  balanceModal.action === 'credit'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {balanceSubmitting
                  ? 'Saving...'
                  : balanceModal.action === 'credit'
                    ? 'Add Balance'
                    : 'Deduct Balance'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset User Password Modal */}
      {passwordModalUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-pw-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="reset-pw-title" className="font-display text-lg font-bold text-slate-900">
                Reset Password
              </h2>
              <button
                type="button"
                onClick={() => setPasswordModalUser(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Set a new password for{' '}
              <span className="font-semibold text-slate-900">{passwordModalUser.username}</span>.
            </p>

            <div className="relative">
              <input
                type={showResetPassword ? 'text' : 'password'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                autoFocus
                minLength={4}
                value={resetPasswordInput}
                onChange={(e) => setResetPasswordInput(e.target.value)}
                placeholder="New password (min 4 characters)"
                className="w-full min-h-[42px] pl-3 pr-10 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowResetPassword((prev) => !prev)}
                aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {resetPasswordError && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {resetPasswordError}
              </p>
            )}

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPasswordModalUser(null)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetPasswordSubmitting}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-sm font-semibold text-white cursor-pointer"
              >
                {resetPasswordSubmitting ? 'Saving...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete User Modal */}
      {deleteTargetUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-user-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 id="delete-user-title" className="font-display text-lg font-bold text-slate-900">
              Delete User Account
            </h2>
            <p className="text-sm text-slate-600">
              Remove <span className="font-semibold text-slate-900">{deleteTargetUser.username}</span>?
              This permanently revokes their game login access.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteUser()}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-sm font-semibold text-white cursor-pointer"
              >
                Delete User
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Change Manager Password Modal */}
      {isManagerPwModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="change-mgr-pw-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleChangeManagerPassword}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="change-mgr-pw-title" className="font-display text-lg font-bold text-slate-900">
                Change Manager Password
              </h2>
              <button
                type="button"
                onClick={() => setIsManagerPwModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="mgr-cur-pw" className="block text-xs font-semibold text-slate-700">
                  Current Password
                </label>
                <div className="relative">
                  <input
                    id="mgr-cur-pw"
                    type={showMgrPw ? 'text' : 'password'}
                    required
                    autoFocus
                    value={mgrCurrentPassword}
                    onChange={(e) => setMgrCurrentPassword(e.target.value)}
                    className="w-full min-h-[42px] pl-3 pr-10 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMgrPw((prev) => !prev)}
                    aria-label={showMgrPw ? 'Hide passwords' : 'Show passwords'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showMgrPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="mgr-new-pw" className="block text-xs font-semibold text-slate-700">
                  New Password
                </label>
                <input
                  id="mgr-new-pw"
                  type={showMgrPw ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={mgrNewPassword}
                  onChange={(e) => setMgrNewPassword(e.target.value)}
                  placeholder="Min 4 characters"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="mgr-confirm-pw" className="block text-xs font-semibold text-slate-700">
                  Confirm New Password
                </label>
                <input
                  id="mgr-confirm-pw"
                  type={showMgrPw ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={mgrConfirmPassword}
                  onChange={(e) => setMgrConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {mgrPwError && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {mgrPwError}
              </p>
            )}

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsManagerPwModalOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={mgrPwSubmitting}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-sm font-semibold text-white cursor-pointer"
              >
                {mgrPwSubmitting ? 'Saving...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Newly Created Account Login Details Modal */}
      {createdAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="created-account-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <h2 id="created-account-title" className="font-display text-lg font-bold text-slate-900">
                  Account Ready
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCreatedAccount(null)}
                aria-label="Close account details"
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-medium">Username</span>
                <span className="font-mono-num font-bold text-slate-900">{createdAccount.username}</span>
              </div>
              {createdAccount.password && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-medium">Password</span>
                  <span className="font-mono-num font-bold text-slate-900">{createdAccount.password}</span>
                </div>
              )}
              {createdAccount.ownerEmail && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-medium">Google Email</span>
                  <span className="font-semibold text-[#2563eb] truncate">{createdAccount.ownerEmail}</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-medium">Starting Balance</span>
                <span className="font-mono-num font-bold text-emerald-700">
                  {createdAccount.balance.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  Br
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={async () => {
                  const loginUrl = `${window.location.origin}/play?u=${encodeURIComponent(createdAccount.username)}`;
                  const balanceText = createdAccount.balance.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  });
                  const text = `SKY1 Game Login\nLink: ${loginUrl}\nUsername: ${createdAccount.username}\nPassword: ${createdAccount.password}\nBalance: ${balanceText} Br`;
                  try {
                    await navigator.clipboard.writeText(text);
                  } catch {
                    // Clipboard fallback ignored
                  }
                  setCopiedCreatedCreds(true);
                  window.setTimeout(() => setCopiedCreatedCreds(false), 2000);
                }}
                className="w-full min-h-[42px] px-4 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {copiedCreatedCreds ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedCreatedCreds ? 'Login Details Copied' : 'Copy Game Login Details'}</span>
              </button>

              <a
                href={`/play?u=${encodeURIComponent(createdAccount.username)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[40px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Game Login</span>
              </a>
            </div>
          </div>
        </div>
      )}
      {/* Assign Google Email Modal */}
      {emailModalUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="assign-email-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveOwnerEmail}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="assign-email-title" className="font-display text-lg font-bold text-slate-900">
                Link Google Email
              </h2>
              <button
                type="button"
                onClick={() => setEmailModalUser(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Assign a verified Google email for{' '}
              <span className="font-semibold text-slate-900">{emailModalUser.username}</span> so they
              can play with their live cloud balance on any device or browser.
            </p>

            <input
              type="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              value={editOwnerEmail}
              onChange={(e) => setEditOwnerEmail(e.target.value)}
              placeholder="operator@gmail.com (blank to unlink)"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />

            {emailModalError && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {emailModalError}
              </p>
            )}

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEmailModalUser(null)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={emailModalSubmitting}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-sm font-semibold text-white cursor-pointer"
              >
                {emailModalSubmitting ? 'Saving...' : 'Save Email'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

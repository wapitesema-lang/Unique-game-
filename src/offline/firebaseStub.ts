export const db = null;
export const auth = null;
export const app = null;
export const googleProvider = null;

export const BOOTSTRAPPED_ADMIN_EMAIL = '';

export function isAdminEmail(): boolean {
  return false;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export function handleFirestoreError(
  error: unknown,
  _operationType: OperationType,
  _path: string | null
): never {
  throw error instanceof Error ? error : new Error(String(error ?? 'Offline mode'));
}

export function isPermissionDeniedFirestoreError(): boolean {
  return false;
}

export async function testConnection(): Promise<void> {}

export function formatGoogleAuthError(): string {
  return 'Cloud sync is available only in the online link version.';
}

export async function signInWithGooglePopup(): Promise<never> {
  throw new Error('Cloud sync is available only in the online link version.');
}

export async function signOutFirebase(): Promise<void> {}

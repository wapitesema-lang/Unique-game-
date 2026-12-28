export interface User {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export function onAuthStateChanged(
  _auth: unknown,
  callback: (user: User | null) => void
): () => void {
  callback(null);
  return () => {};
}

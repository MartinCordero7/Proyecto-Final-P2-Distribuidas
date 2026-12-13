import type { UserRecord } from 'firebase-admin/auth';

type AdminAction = 'grant' | 'revoke';
type RoleAccount = Pick<UserRecord, 'uid' | 'customClaims'>;
type RoleAdmin = {
  getUser(uid: string): Promise<RoleAccount>;
  getUserByEmail(email: string): Promise<RoleAccount>;
  setCustomUserClaims(uid: string, claims: Record<string, unknown>): Promise<void>;
  revokeRefreshTokens(uid: string): Promise<void>;
};

export async function changeAdminRole(auth: RoleAdmin, action: AdminAction, identifier: string) {
  let account;
  if (identifier.startsWith('email:')) account = await auth.getUserByEmail(identifier.slice(6));
  else if (identifier.startsWith('uid:')) account = await auth.getUser(identifier.slice(4));
  else throw new Error('Identificador inválido.');

  const claims = { ...account.customClaims };
  if (action === 'grant') claims.admin = true;
  else delete claims.admin;
  await auth.setCustomUserClaims(account.uid, claims);
  if (action === 'grant') return 'granted';
  try {
    await auth.revokeRefreshTokens(account.uid);
    return 'revoked';
  } catch {
    // El guard consulta el claim vigente. Repetir revoke vuelve a pedir el cierre de sesiones.
    return 'claim_removed_pending_revocation';
  }
}

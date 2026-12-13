import type { RequestHandler } from 'express';
import type { AdminAccountReader, TokenVerifier, VerifiedIdToken } from './auth-contract.js';
import { errorCode } from './dependency-failure.js';
import { forbidden, unauthenticated } from './errors.js';

export type Role = 'USER' | 'ADMIN';
export const roleFor = (claim: unknown): Role => claim === true ? 'ADMIN' : 'USER';

export type Identity = {
  uid: string;
  email: string | null;
  name: string | null;
  emailVerified: boolean;
  provider: string;
  role: Role;
};

const rejectedTokens = new Set([
  'auth/argument-error', 'auth/invalid-argument', 'auth/invalid-id-token', 'auth/id-token-expired',
  'auth/id-token-revoked', 'auth/user-disabled', 'auth/user-not-found', 'auth/tenant-id-mismatch',
]);

function identityFrom(token: VerifiedIdToken): Identity {
  return {
    uid: token.uid,
    email: token.email ?? null,
    name: typeof token.name === 'string' ? token.name : null,
    emailVerified: token.email_verified === true,
    provider: token.firebase.sign_in_provider,
    role: roleFor(token.admin),
  };
}

export function authenticate(verifier: TokenVerifier): RequestHandler {
  return async (req, res, next) => {
    const match = /^Bearer ([^\s,]+)$/i.exec(req.get('Authorization') ?? '');
    if (!match) throw unauthenticated();

    try {
      res.locals.identity = identityFrom(await verifier.verifyIdToken(match[1], true));
    } catch (error) {
      if (rejectedTokens.has(errorCode(error) ?? '')) throw unauthenticated();
      throw error;
    }
    next();
  };
}

export function requireAdmin(accounts: AdminAccountReader): RequestHandler {
  return async (_req, res, next) => {
    const identity: Identity = res.locals.identity;
    if (identity.role !== 'ADMIN') throw forbidden();
    let account;
    try {
      account = await accounts.getUser(identity.uid);
    } catch (error) {
      if (errorCode(error) === 'auth/user-not-found') throw unauthenticated();
      throw error;
    }
    if (account.disabled || roleFor(account.customClaims?.admin) !== 'ADMIN') throw forbidden();
    next();
  };
}

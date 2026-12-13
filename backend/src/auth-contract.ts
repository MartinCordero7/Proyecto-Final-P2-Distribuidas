export type VerifiedIdToken = {
  readonly uid: string;
  readonly email?: string;
  readonly name?: unknown;
  readonly email_verified?: boolean;
  readonly firebase: { readonly sign_in_provider: string };
  readonly admin?: unknown;
};

export interface TokenVerifier {
  verifyIdToken(token: string, checkRevoked: true): Promise<VerifiedIdToken>;
}

export interface AdminAccountReader {
  getUser(uid: string): Promise<{
    readonly disabled: boolean;
    readonly customClaims?: Readonly<Record<string, unknown>>;
  }>;
}

type ListedUser = {
  readonly uid: string;
  readonly email?: string;
  readonly displayName?: string;
  readonly disabled: boolean;
  readonly customClaims?: Readonly<Record<string, unknown>>;
  readonly metadata: { readonly creationTime: string };
};

export interface UserLister {
  listUsers(maxResults?: number, pageToken?: string): Promise<{
    readonly users: readonly ListedUser[];
    readonly pageToken?: string;
  }>;
}

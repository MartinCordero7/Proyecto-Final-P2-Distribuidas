import { readFileSync } from 'node:fs';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { SpanKind } from '@opentelemetry/api';
import type { AdminAccountReader, TokenVerifier, UserLister } from './auth-contract.js';
import { DependencyFailure, errorCause, errorCode, isTransientNetworkCode } from './dependency-failure.js';
import { observedOperation } from './telemetry/business.js';

type ApiAuth = TokenVerifier & AdminAccountReader & UserLister;

// La traducción se limita a señales de transporte o respuestas explícitas del proveedor.
// Los códigos de token, cursor, permisos y configuración conservan su significado original.
export function firebaseAuthBoundary(auth: ApiAuth, emulatorHost?: string): ApiAuth {
  // Compose retira el nombre del emulador de su DNS durante una parada.
  const composeEmulator = /^firebase:[0-9]+$/.test(emulatorHost ?? '');
  return {
    verifyIdToken: (token, checkRevoked) => observedOperation('firebase.verify_token', SpanKind.CLIENT,
      () => callFirebase(() => auth.verifyIdToken(token, checkRevoked), composeEmulator)),
    getUser: uid => observedOperation('firebase.lookup_user', SpanKind.CLIENT,
      () => callFirebase(() => auth.getUser(uid), composeEmulator)),
    listUsers: (limit, cursor) => observedOperation('firebase.list_users', SpanKind.CLIENT,
      () => callFirebase(() => auth.listUsers(limit, cursor), composeEmulator)),
  };
}

async function callFirebase<T>(operation: () => Promise<T>, composeEmulator: boolean): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    const code = errorCode(error);
    const networkCode = errorCode(errorCause(error));
    const response = error && typeof error === 'object' && 'httpResponse' in error ? error.httpResponse : undefined;
    const status = response && typeof response === 'object' && 'status' in response ? response.status : undefined;
    if (code === 'app/network-timeout' ||
        (code === 'app/network-error' && (isTransientNetworkCode(networkCode) || (composeEmulator && networkCode === 'ENOTFOUND'))) ||
        (code === 'auth/internal-error' && (status === 502 || status === 503 || status === 504))) {
      throw new DependencyFailure('firebase', 'unavailable', error);
    }
    throw error;
  }
}

export function readFirebaseConfig(env: NodeJS.ProcessEnv = process.env) {
  const mode = env.AUTH_MODE;
  const projectId = env.FIREBASE_PROJECT_ID;
  const emulator = env.FIREBASE_AUTH_EMULATOR_HOST;
  const credentials = env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!projectId || !/^[a-z][a-z0-9-]{4,29}$/.test(projectId)) {
    throw new Error('Configura un FIREBASE_PROJECT_ID válido.');
  }
  const localEmulator = /^(?:firebase|localhost|127\.0\.0\.1):([1-9][0-9]{0,4})$/.exec(emulator ?? '');
  if (mode === 'emulator' && projectId.startsWith('demo-') && emulator &&
      localEmulator && Number(localEmulator[1]) <= 65535 && !credentials) {
    return { mode, projectId } as const;
  }
  if (mode === 'real' && !projectId.startsWith('demo-') && emulator === undefined && credentials) {
    return { mode, projectId, credentials } as const;
  }
  throw new Error('La configuración de Firebase no coincide con AUTH_MODE.');
}

export function initializeFirebase() {
  const config = readFirebaseConfig();
  if (config.mode === 'emulator') return getAuth(initializeApp({ projectId: config.projectId }));

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(readFileSync(config.credentials, 'utf8'));
    if (serviceAccount.type !== 'service_account' || serviceAccount.project_id !== config.projectId) {
      throw new Error();
    }
    return getAuth(initializeApp({ projectId: config.projectId, credential: cert(serviceAccount) }));
  } catch {
    throw new Error('Verifica el archivo privado de la cuenta de servicio y su proyecto.');
  }
}

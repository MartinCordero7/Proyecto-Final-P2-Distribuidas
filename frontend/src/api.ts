import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { ApiError, clearSessionSafely, readApiResponse } from './api-response';
import { endSession, useAccount, type Role } from './session';

export { ApiError } from './api-response';

export const statusLabels = { pending: 'Pendiente', in_progress: 'En progreso', completed: 'Completada' } as const;
export const priorityLabels = { low: 'Baja', medium: 'Media', high: 'Alta' } as const;

export interface TaskInput {
  title: string;
  description: string;
  status: keyof typeof statusLabels;
  priority: keyof typeof priorityLabels;
}

export interface Task extends TaskInput {
  id: string;
  ownerUid: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface TaskHistoryEvent {
  id: string;
  previousStatus: Task['status'];
  newStatus: Task['status'];
  changedAt: string;
  taskVersion: number;
}

export interface Profile {
  uid: string;
  email: string | null;
  name: string | null;
  emailVerified: boolean;
  provider: string;
  role: Role;
}

interface RequestOptions { method?: string; body?: unknown; signal?: AbortSignal }

export function isTaskVersionConflict(error: unknown) {
  return error instanceof ApiError && error.status === 409 && error.code === 'TASK_VERSION_CONFLICT';
}

export async function request<T>(user: User, path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal } = options;
  let token: string;
  try {
    token = await user.getIdToken();
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    if (code === 'auth/user-token-expired' || code === 'auth/user-disabled' || code === 'auth/invalid-user-token') {
      if (!signal?.aborted) await clearSessionSafely(() => endSession(user));
      throw new Error('Inicia sesión para continuar.');
    }
    if (code === 'auth/network-request-failed') {
      throw new Error('No se pudo conectar con el servicio de autenticación. Vuelve a intentarlo.');
    }
    throw new Error('No se pudo comprobar tu sesión. Vuelve a intentarlo.');
  }
  const payload = body === undefined ? undefined : JSON.stringify(body);
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: payload,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('No se pudo conectar con el servicio. Vuelve a intentarlo.');
  }
  return readApiResponse<T>(response, () => endSession(user), signal);
}

type Result<T> = { state: 'loading' } | { state: 'ready'; data: T } | { state: 'error'; message: string };

export function useApi<T>(path: string, revision = 0): Result<T> {
  const { user } = useAccount();
  const key = `${user.uid}:${path}:${revision}`;
  const [result, setResult] = useState<{ key: string; value: Result<T> }>({ key, value: { state: 'loading' } });
  useEffect(() => {
    const controller = new AbortController();
    request<T>(user, path, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setResult({ key, value: { state: 'ready', data } });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setResult({
        key, value: { state: 'error', message: error instanceof Error ? error.message : 'No se pudo cargar la información.' },
      });
    });
    return () => controller.abort();
  }, [key, path, user]);
  return result.key === key ? result.value : { state: 'loading' };
}

const dateFormat = new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium' });
export const formatDate = (date: string) => dateFormat.format(new Date(date));
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación.';

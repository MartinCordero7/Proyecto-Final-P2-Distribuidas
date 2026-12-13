import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { endSession, useAccount, type Role } from './session';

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

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export function isTaskVersionConflict(error: unknown) {
  return error instanceof ApiError && error.status === 409 && error.code === 'TASK_VERSION_CONFLICT';
}

export async function request<T>(user: User, path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal } = options;
  let token: string;
  try {
    token = await user.getIdToken();
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === 'auth/user-token-expired' || code === 'auth/user-disabled' || code === 'auth/invalid-user-token') {
      await endSession(user);
    }
    throw new Error('No se pudo comprobar tu sesión. Vuelve a intentarlo.');
  }
  const response = await fetch(`/api${path}`, {
    method,
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 401 && !signal?.aborted) await endSession(user);
  if (response.status === 204) return undefined as T;

  const result = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(result?.error?.fields?.[0]?.message ??
    result?.error?.message ?? 'El servicio no está disponible. Vuelve a intentarlo.', response.status, result?.error?.code);
  return result.data as T;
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

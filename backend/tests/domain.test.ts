import { describe, expect, it } from 'vitest';
import { readFirebaseConfig } from '../src/firebase.js';
import { roleFor } from '../src/auth.js';
import { createTask, updateTask } from '../src/task-input.js';

describe('validación de tareas', () => {
  it('normaliza el título y aplica valores predeterminados', () => {
    expect(createTask.parse({ title: '  Revisar clase  ' })).toEqual({
      title: 'Revisar clase', description: '', status: 'pending', priority: 'medium',
    });
  });

  it('rechaza propietario, campos desconocidos, estados inválidos y parches vacíos', () => {
    expect(createTask.safeParse({ title: 'Tarea', ownerUid: 'otro' }).success).toBe(false);
    expect(createTask.safeParse({ title: 'Tarea', status: 'archived' }).success).toBe(false);
    expect(updateTask.safeParse({}).success).toBe(false);
    expect(updateTask.safeParse({ version: 1 }).success).toBe(false);
    expect(updateTask.parse({ status: 'completed', version: 1 })).toEqual({ status: 'completed', version: 1 });
  });
});

describe('roles y entorno', () => {
  it('AUTH-CP16 limita el host del emulador y distingue el modo real', () => {
    const demo = { AUTH_MODE: 'emulator', FIREBASE_PROJECT_ID: 'demo-securetask' };
    for (const host of ['external.example:9199', 'firebase:0', 'firebase:65536']) {
      expect(() => readFirebaseConfig({ ...demo, FIREBASE_AUTH_EMULATOR_HOST: host })).toThrow();
    }
    expect(readFirebaseConfig({ ...demo, FIREBASE_AUTH_EMULATOR_HOST: 'firebase:9299' })).toMatchObject({ mode: 'emulator' });
    const real = { AUTH_MODE: 'real', FIREBASE_PROJECT_ID: 'securetask-123', GOOGLE_APPLICATION_CREDENTIALS: '/fixture' };
    expect(readFirebaseConfig(real)).toEqual({ mode: 'real', projectId: 'securetask-123', credentials: '/fixture' });
    expect(() => readFirebaseConfig({ ...real, FIREBASE_AUTH_EMULATOR_HOST: 'firebase:9299' })).toThrow();
  });

  it('otorga ADMIN únicamente al booleano verdadero', () => {
    expect(roleFor(true)).toBe('ADMIN');
    for (const value of [undefined, false, 'true', 1, { role: 'ADMIN' }]) {
      expect(roleFor(value)).toBe('USER');
    }
  });

  it('rechaza emulador con credenciales reales y con proyectos reales', () => {
    expect(() => readFirebaseConfig({
      AUTH_MODE: 'real', FIREBASE_PROJECT_ID: 'securetask-123', FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099',
    })).toThrow();
    expect(() => readFirebaseConfig({
      AUTH_MODE: 'emulator', FIREBASE_PROJECT_ID: 'securetask-123', FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099',
    })).toThrow();
    expect(() => readFirebaseConfig({
      AUTH_MODE: 'emulator', FIREBASE_PROJECT_ID: 'demo-securetask',
      FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099', GOOGLE_APPLICATION_CREDENTIALS: '/secret',
    })).toThrow();
    expect(readFirebaseConfig({
      AUTH_MODE: 'emulator', FIREBASE_PROJECT_ID: 'demo-securetask', FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099',
    })).toEqual({ mode: 'emulator', projectId: 'demo-securetask' });
  });
});

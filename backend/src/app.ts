import cors from 'cors';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { Auth } from 'firebase-admin/auth';
import helmet from 'helmet';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authenticate, requireAdmin, roleFor } from './auth.js';
import { handleError, HttpError, missing } from './errors.js';
import { taskPageQuery } from './task-input.js';
import { TaskRepository } from './task-repository.js';
import { tasksRouter } from './tasks.js';

type FirebaseAuth = Pick<Auth, 'verifyIdToken' | 'getUser' | 'listUsers'>;
type Dependencies = { db: Pick<Pool, 'query'>; auth: FirebaseAuth; origin: string; behindProxy?: boolean };
const pageSize = 25;
const userQuery = z.strictObject({ cursor: z.string().min(1).max(4096).optional() });

async function countUsers(auth: FirebaseAuth) {
  let total = 0;
  let cursor: string | undefined;
  do {
    const page = await auth.listUsers(1000, cursor);
    total += page.users.length;
    cursor = page.pageToken;
  } while (cursor);
  return total;
}

export function createApp({ db, auth, origin, behindProxy = false }: Dependencies) {
  const app = express();
  const tasks = new TaskRepository(db);
  const api = Router();
  if (behindProxy) app.set('trust proxy', 1);
  app.use(helmet());
  app.use('/api', api);
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.get('Origin') && req.get('Origin') !== origin) {
      throw new HttpError(403, 'ORIGIN_FORBIDDEN', 'El origen de la solicitud no está permitido.');
    }
    next();
  });
  api.use(cors({ origin, methods: ['GET', 'POST', 'PATCH', 'DELETE'], allowedHeaders: ['Authorization', 'Content-Type'] }));
  api.get('/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ data: { status: 'ok' } });
  });
  api.use(rateLimit({
    windowMs: 60_000,
    limit: 180,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new HttpError(429, 'RATE_LIMIT', 'Demasiadas solicitudes. Intenta en un minuto.')),
  }));
  api.use(authenticate(auth));
  api.use(express.json({ limit: '16kb' }));
  api.get('/auth/me', (_req, res) => res.json({ data: res.locals.identity }));
  api.use('/tasks', tasksRouter(tasks));

  const admin = Router();
  admin.use(requireAdmin(auth));
  admin.get('/users', async (req, res) => {
    const { cursor } = userQuery.parse(req.query);
    let page;
    try {
      page = await auth.listUsers(pageSize, cursor);
    } catch (error) {
      if ((error as { code?: string }).code === 'auth/invalid-page-token') {
        throw new HttpError(400, 'INVALID_CURSOR', 'El cursor de usuarios no es válido.');
      }
      throw error;
    }
    const items = page.users.map((user) => ({
      uid: user.uid,
      email: user.email ?? null,
      name: user.displayName ?? null,
      role: roleFor(user.customClaims?.admin),
      disabled: user.disabled,
      createdAt: user.metadata.creationTime,
    }));
    res.json({ data: { items, nextCursor: page.pageToken ?? null } });
  });
  admin.get('/tasks', async (req, res) => {
    const { page, ...filters } = taskPageQuery.parse(req.query);
    res.json({ data: await tasks.listSystem(page, pageSize, filters) });
  });
  admin.get('/stats', async (_req, res) => {
    const [users, taskCounts] = await Promise.all([countUsers(auth), tasks.countByStatus()]);
    res.json({ data: { users, tasks: taskCounts } });
  });
  api.use('/admin', admin);
  app.use(() => { throw missing(); });
  app.use(handleError);
  return app;
}

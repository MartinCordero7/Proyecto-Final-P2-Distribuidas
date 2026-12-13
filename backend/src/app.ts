import cors from 'cors';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { Auth } from 'firebase-admin/auth';
import helmet from 'helmet';
import type { Pool } from 'pg';
import { adminStats, listAdminTasks, listAdminUsers, type UserLister } from './admin-handlers.js';
import { authenticate, requireAdmin } from './auth.js';
import { handleError, HttpError, missing } from './errors.js';
import { TaskRepository } from './task-repository.js';
import { tasksRouter } from './tasks.js';

type FirebaseAuth = Pick<Auth, 'verifyIdToken' | 'getUser'> & UserLister;
type Dependencies = { db: Pick<Pool, 'query'>; auth: FirebaseAuth; origin: string; behindProxy?: boolean };
const pageSize = 25;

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
  admin.get('/users', listAdminUsers(auth, pageSize));
  admin.get('/tasks', listAdminTasks(tasks, pageSize));
  admin.get('/stats', adminStats(tasks, auth));
  api.use('/admin', admin);
  app.use(() => { throw missing(); });
  app.use(handleError);
  return app;
}

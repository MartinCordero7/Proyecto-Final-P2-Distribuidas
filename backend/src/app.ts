import cors from 'cors';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { adminStats, listAdminTasks, listAdminUsers } from './admin-handlers.js';
import type { AdminAccountReader, TokenVerifier, UserLister } from './auth-contract.js';
import { authenticate, requireAdmin } from './auth.js';
import { handleError, HttpError, missing } from './errors.js';
import type { AdminTaskReader, PersonalTaskRepository, TaskHistoryReader, TaskStatusReader } from './task-repository-contract.js';
import { tasksRouter } from './tasks.js';
import { observeHttp } from './telemetry/http.js';

export type AppDependencies = {
  tasks: PersonalTaskRepository;
  taskHistory: TaskHistoryReader;
  adminTasks: AdminTaskReader;
  taskStatus: TaskStatusReader;
  tokenVerifier: TokenVerifier;
  adminAccounts: AdminAccountReader;
  userLister: UserLister;
  checkHealth: () => Promise<void>;
  origin: string;
  behindProxy?: boolean;
};

const pageSize = 25;

// SOLID - DIP: Express usa contratos de tareas, identidad y salud.
// server.ts aporta las implementaciones concretas de PostgreSQL y Firebase.
export function createApp({
  tasks, taskHistory, adminTasks, taskStatus, tokenVerifier, adminAccounts, userLister, checkHealth, origin, behindProxy = false,
}: AppDependencies) {
  const app = express();
  const api = Router();
  if (behindProxy) app.set('trust proxy', 1);
  app.use(observeHttp);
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
    await checkHealth();
    res.json({ data: { status: 'ok' } });
  });
  api.use(rateLimit({
    windowMs: 60_000,
    limit: 180,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new HttpError(429, 'RATE_LIMIT', 'Demasiadas solicitudes. Intenta en un minuto.')),
  }));
  api.use(authenticate(tokenVerifier));
  api.use(express.json({ limit: '16kb' }));
  api.get('/auth/me', (_req, res) => res.json({ data: res.locals.identity }));
  api.use('/tasks', tasksRouter(tasks, taskHistory));

  const admin = Router();
  admin.use(requireAdmin(adminAccounts));
  admin.get('/users', listAdminUsers(userLister, pageSize));
  admin.get('/tasks', listAdminTasks(adminTasks, pageSize));
  admin.get('/stats', adminStats(taskStatus, userLister));
  api.use('/admin', admin);
  app.use(() => { throw missing(); });
  app.use(handleError);
  return app;
}

import type { RequestHandler } from 'express';
import { z } from 'zod';
import type { UserLister } from './auth-contract.js';
import { roleFor } from './auth.js';
import { errorCode } from './dependency-failure.js';
import { HttpError } from './errors.js';
import { taskPageQuery } from './task-input.js';
import type { AdminTaskReader, TaskStatusReader } from './task-repository-contract.js';

const userQuery = z.strictObject({ cursor: z.string().min(1).max(4096).optional() });

// SOLID - ISP: El recuento usa listUsers para recorrer las páginas.
// ISP-CP03 a ISP-CP05 lo prueban con esa única operación de Firebase.
export async function countUsers(users: UserLister) {
  let total = 0;
  let cursor: string | undefined;
  do {
    const page = await users.listUsers(1000, cursor);
    total += page.users.length;
    cursor = page.pageToken;
  } while (cursor);
  return total;
}

export function listAdminUsers(users: UserLister, pageSize: number): RequestHandler {
  return async (req, res) => {
    const { cursor } = userQuery.parse(req.query);
    let page;
    try {
      page = await users.listUsers(pageSize, cursor);
    } catch (error) {
      if (errorCode(error) === 'auth/invalid-page-token') {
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
  };
}

// SOLID - ISP: El listado usa listSystem y las estadísticas usan countByStatus
// y listUsers. ISP-CP06 aporta un doble por capacidad, sin CRUD personal.
export function listAdminTasks(tasks: AdminTaskReader, pageSize: number): RequestHandler {
  return async (req, res) => {
    const { page, ...filters } = taskPageQuery.parse(req.query);
    res.json({ data: await tasks.listSystem(page, pageSize, filters) });
  };
}

export function adminStats(tasks: TaskStatusReader, users: UserLister): RequestHandler {
  return async (_req, res) => {
    const [totalUsers, taskCounts] = await Promise.all([countUsers(users), tasks.countByStatus()]);
    res.json({ data: { users: totalUsers, tasks: taskCounts } });
  };
}

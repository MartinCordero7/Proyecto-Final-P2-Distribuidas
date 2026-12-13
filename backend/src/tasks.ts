import { Router } from 'express';
import { missing } from './errors.js';
import { createTask, taskId, updateTask } from './task-input.js';
import type { PersonalTaskRepository } from './task-repository-contract.js';

// SOLID - SRP: Define el contrato HTTP de tareas. Delega la validación y
// la persistencia para que sus reglas puedan cambiar en sus propios módulos.
export function tasksRouter(tasks: PersonalTaskRepository) {
  const router = Router();
  router.get('/', async (_req, res) => {
    res.json({ data: await tasks.list(res.locals.identity.uid) });
  });
  router.post('/', async (req, res) => {
    const task = await tasks.create(res.locals.identity.uid, createTask.parse(req.body));
    res.status(201).location(`/api/tasks/${task.id}`).json({ data: task });
  });
  router.get('/:id', async (req, res) => {
    const task = await tasks.read(res.locals.identity.uid, taskId.parse(req.params.id));
    if (!task) throw missing();
    res.json({ data: task });
  });
  router.patch('/:id', async (req, res) => {
    const task = await tasks.update(res.locals.identity.uid, taskId.parse(req.params.id), updateTask.parse(req.body));
    if (!task) throw missing();
    res.json({ data: task });
  });
  router.delete('/:id', async (req, res) => {
    if (!await tasks.remove(res.locals.identity.uid, taskId.parse(req.params.id))) throw missing();
    res.sendStatus(204);
  });
  return router;
}

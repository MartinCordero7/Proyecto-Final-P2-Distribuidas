import { Router } from 'express';
import { HttpError, missing } from './errors.js';
import { createTask, taskId, updateTask } from './task-input.js';
import type { PersonalTaskRepository, TaskHistoryReader, TaskReader, TaskWriter } from './task-repository-contract.js';
import { taskOperation, versionConflict } from './telemetry/business.js';

// SOLID - SRP: Define el contrato HTTP de tareas. Delega la validación y
// la persistencia para que sus reglas puedan cambiar en sus propios módulos.
export function tasksRouter(tasks: PersonalTaskRepository, history: TaskHistoryReader) {
  const router = Router();
  registerTaskReads(router, tasks);
  registerTaskWrites(router, tasks);
  router.get('/:id/history', async (req, res) => {
    const events = await history.listHistory(res.locals.identity.uid, taskId.parse(req.params.id));
    if (!events) throw missing();
    res.json({ data: events });
  });
  return router;
}

// SOLID - ISP: Las rutas de lectura reciben list y read. ISP-CP01 las ejecuta
// con un doble que ofrece exactamente esas operaciones.
export function registerTaskReads(router: Router, tasks: TaskReader) {
  router.get('/', async (_req, res) => {
    res.json({ data: await tasks.list(res.locals.identity.uid) });
  });
  router.get('/:id', async (req, res) => {
    const task = await tasks.read(res.locals.identity.uid, taskId.parse(req.params.id));
    if (!task) throw missing();
    res.json({ data: task });
  });
}

// SOLID - ISP: Las rutas de escritura reciben solo create, update y remove.
// ISP-CP02 prueba el conjunto con un doble dedicado a escritura.
export function registerTaskWrites(router: Router, tasks: TaskWriter) {
  router.post('/', async (req, res) => {
    const task = await tasks.create(res.locals.identity.uid, createTask.parse(req.body));
    taskOperation('create');
    res.status(201).location(`/api/tasks/${task.id}`).json({ data: task });
  });
  router.patch('/:id', async (req, res) => {
    const id = taskId.parse(req.params.id);
    const patch = updateTask.parse(req.body);
    const result = await tasks.update(res.locals.identity.uid, id, patch);
    if (result.kind === 'missing') throw missing();
    if (result.kind === 'conflict') {
      versionConflict();
      throw new HttpError(409, 'TASK_VERSION_CONFLICT', 'La tarea fue modificada por otra operación. Carga la versión actual.');
    }
    if (result.task.version !== patch.version) taskOperation('update');
    res.json({ data: result.task });
  });
  router.delete('/:id', async (req, res) => {
    if (!await tasks.remove(res.locals.identity.uid, taskId.parse(req.params.id))) throw missing();
    taskOperation('delete');
    res.sendStatus(204);
  });
}

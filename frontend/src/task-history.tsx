import { useState } from 'react';
import { statusLabels, useApi, type TaskHistoryEvent } from './api';
import { Loading, Notice } from './components';

const dateTime = new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' });

function HistoryEvents({ taskId }: { taskId: string }) {
  const history = useApi<TaskHistoryEvent[]>(`/tasks/${encodeURIComponent(taskId)}/history`);
  if (history.state === 'loading') return <Loading />;
  if (history.state === 'error') return <Notice>{history.message}</Notice>;
  if (!history.data.length) return <p>Aún no hay cambios de estado para esta tarea.</p>;

  return <div className="table-scroll"><table>
    <thead><tr>
      <th scope="col">Estado anterior</th><th scope="col">Estado nuevo</th>
      <th scope="col">Fecha y hora</th><th scope="col">Versión</th>
    </tr></thead>
    <tbody>{history.data.map(event => <tr key={event.id}>
      <td>{statusLabels[event.previousStatus]}</td><td>{statusLabels[event.newStatus]}</td>
      <td><time dateTime={event.changedAt}>{dateTime.format(new Date(event.changedAt))}</time></td>
      <td>{event.taskVersion}</td>
    </tr>)}</tbody>
  </table></div>;
}

export function TaskHistory({ taskId }: { taskId: string }) {
  const [open, setOpen] = useState(false);
  return <section className="surface task-form task-history" aria-labelledby="task-history-title">
    <header className="section-heading">
      <h2 id="task-history-title">Historial de estado</h2>
      <button type="button" className="button secondary" aria-expanded={open} aria-controls="task-history-events"
        onClick={() => setOpen(value => !value)}>{open ? 'Ocultar historial' : 'Ver historial'}</button>
    </header>
    <div id="task-history-events" hidden={!open}>{open && <HistoryEvents taskId={taskId} />}</div>
  </section>;
}

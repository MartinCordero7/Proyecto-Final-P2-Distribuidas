import { ArrowLeft, ArrowRight, ClipboardList, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, priorityLabels, statusLabels, useApi, type Task } from './api';
import { Loading, Notice, PageHeading, RoleTag } from './components';
import type { Role } from './session';
import { Priority, Status, SummaryCards } from './tasks';

interface Stats {
  users: number;
  tasks: { total: number; pending: number; in_progress: number; completed: number };
}
interface UserRecord {
  uid: string; email: string | null; name: string | null; role: Role; disabled: boolean; createdAt: string;
}

export function AdminDashboard() {
  const stats = useApi<Stats>('/admin/stats');
  const tasks = stats.state === 'ready' ? stats.data.tasks : null;
  return <><PageHeading title="Panel administrativo" subtitle="Consulta la actividad general de usuarios y tareas." />
    {stats.state === 'loading' && <Loading />}
    {stats.state === 'error' && <Notice>{stats.message}</Notice>}
    {tasks && stats.state === 'ready' && <>
      <div className="admin-total surface">
        <span className="metric-icon violet"><UsersRound size={22} /></span>
        <div><strong>{stats.data.users}</strong><p>Usuarios registrados</p></div>
        <Link to="/admin/usuarios" className="button secondary">Ver usuarios <ArrowRight size={17} /></Link>
      </div>
      <SummaryCards total={tasks.total} pending={tasks.pending} inProgress={tasks.in_progress} completed={tasks.completed} />
      <Link to="/admin/tareas" className="button secondary"><ClipboardList size={18} /> Ver tareas del sistema <ArrowRight size={17} /></Link>
    </>}
  </>;
}

function Pagination({ page, previous, next }: { page: number; previous?: () => void; next?: () => void }) {
  return <div className="pagination" aria-label="Paginación">
    <button type="button" className="button secondary" onClick={previous} disabled={!previous}><ArrowLeft size={16} /> Anterior</button>
    <span>Página {page}</span>
    <button type="button" className="button secondary" onClick={next} disabled={!next}>Siguiente <ArrowRight size={16} /></button>
  </div>;
}

export function AdminUsers() {
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const users = useApi<{ items: UserRecord[]; nextCursor: string | null }>(
    cursor ? `/admin/users?cursor=${encodeURIComponent(cursor)}` : '/admin/users',
  );

  return <><PageHeading title="Usuarios registrados" subtitle="Consulta las cuentas, los roles y el estado de acceso." />
    {users.state === 'loading' && <Loading />}
    {users.state === 'error' && <Notice>{users.message}</Notice>}
    {users.state === 'ready' && <section className="surface" aria-label="Listado de usuarios">
      {users.data.items.length === 0 ? <p className="empty">Aún no hay usuarios registrados.</p> : <div className="table-scroll">
        <table><thead><tr><th scope="col">Cuenta</th><th scope="col">Rol</th><th scope="col">Estado</th><th scope="col">Registro</th></tr></thead>
          <tbody>{users.data.items.map((user) => <tr key={user.uid}>
            <td className="task-name"><strong>{user.name || user.email || user.uid}</strong>{user.name && user.email && <small>{user.email}</small>}</td>
            <td><RoleTag role={user.role} /></td><td>{user.disabled ? 'Deshabilitada' : 'Activa'}</td><td>{formatDate(user.createdAt)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <Pagination page={cursors.length + 1} previous={cursor ? () => setCursors(cursors.slice(0, -1)) : undefined}
        next={users.data.nextCursor ? () => setCursors([...cursors, users.data.nextCursor!]) : undefined} />
    </section>}
  </>;
}

export function AdminTasks() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const search = new URLSearchParams({ page: String(page) });
  if (status) search.set('status', status);
  if (priority) search.set('priority', priority);
  const tasks = useApi<{ items: Task[]; hasNext: boolean; total?: number }>(`/admin/tasks?${search}`);
  const total = tasks.state === 'ready' ? tasks.data.total : undefined;

  return <><PageHeading title="Tareas del sistema" subtitle="Consulta las tareas de todas las cuentas." />
    <section className="surface" aria-label="Listado general de tareas">
      <div className="list-controls" role="group" aria-label="Filtros de tareas">
        <label htmlFor="admin-status-filter">Estado</label>
        <select id="admin-status-filter" value={status} onChange={(event) => {
          setStatus(event.target.value);
          setPage(1);
        }}>
          <option value="">Todos los estados</option>
          {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <label htmlFor="admin-priority-filter">Prioridad</label>
        <select id="admin-priority-filter" value={priority} onChange={(event) => {
          setPriority(event.target.value);
          setPage(1);
        }}>
          <option value="">Todas las prioridades</option>
          {Object.entries(priorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button type="button" className="button secondary" disabled={!status && !priority} onClick={() => {
          setStatus('');
          setPriority('');
          setPage(1);
        }}>Limpiar filtros</button>
        <output className="admin-filter-total">{total === undefined ? '' : `Total filtrado: ${total}`}</output>
      </div>
      {tasks.state === 'loading' && <Loading />}
      {tasks.state === 'error' && <Notice>{tasks.message}</Notice>}
      {tasks.state === 'ready' && <>
        {tasks.data.items.length === 0 ? <p className="empty">
          {total === 0 ? 'No hay tareas que coincidan con los filtros.' : 'No hay tareas en esta página.'}
        </p> : <div className="table-scroll">
          <table><thead><tr><th scope="col">Tarea</th><th scope="col">UID del propietario</th><th scope="col">Estado</th>
            <th scope="col">Prioridad</th><th scope="col">Actualización</th></tr></thead>
            <tbody>{tasks.data.items.map((task) => <tr key={task.id}>
              <td className="task-name"><strong>{task.title}</strong>{task.description && <small>{task.description}</small>}</td>
              <td className="mono owner">{task.ownerUid}</td><td><Status status={task.status} /></td>
              <td><Priority priority={task.priority} /></td><td>{formatDate(task.updatedAt)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
        <Pagination page={page} previous={page > 1 ? () => setPage(page - 1) : undefined}
          next={tasks.data.hasNext ? () => setPage(page + 1) : undefined} />
      </>}
    </section>
  </>;
}

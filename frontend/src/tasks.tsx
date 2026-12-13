import { ArrowLeft, Check, CircleCheck, CircleDashed, ClipboardList, Clock3, ListTodo, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { errorMessage, formatDate, isTaskVersionConflict, priorityLabels, request, statusLabels, useApi, type Profile, type Task, type TaskInput } from './api';
import { Loading, Notice, PageHeading, RoleTag } from './components';
import { useAccount } from './session';
import { TaskHistory } from './task-history';

const initialTask: TaskInput = { title: '', description: '', status: 'pending', priority: 'medium' };
const statusIcons = { pending: CircleDashed, in_progress: Clock3, completed: CircleCheck };

export function Status({ status }: { status: Task['status'] }) {
  const Icon = statusIcons[status];
  return <span className={`task-badge ${status}`}><Icon size={14} />{statusLabels[status]}</span>;
}

export function Priority({ priority }: { priority: Task['priority'] }) {
  return <span className={`task-badge priority ${priority}`}><i />{priorityLabels[priority]}</span>;
}

export function SummaryCards({ total, pending, inProgress, completed }: {
  total: number; pending: number; inProgress: number; completed: number;
}) {
  const metrics = [
    { title: 'Total de tareas', count: total, Icon: ClipboardList, tone: 'violet' },
    { title: 'Pendientes', count: pending, Icon: CircleDashed, tone: 'gray' },
    { title: 'En progreso', count: inProgress, Icon: Clock3, tone: 'orange' },
    { title: 'Completadas', count: completed, Icon: CircleCheck, tone: 'green' },
  ];
  return <div className="metrics">
    {metrics.map(({ title, count, Icon, tone }) => <article className="metric" key={title}>
      <span className={`metric-icon ${tone}`}><Icon size={20} /></span>
      <strong>{count}</strong><span>{title}</span>
    </article>)}
  </div>;
}

function NewTaskLink() {
  return <Link className="button primary" to="/panel/tareas/nueva"><Plus size={18} /> Nueva tarea</Link>;
}

function EmptyTasks({ filtered = false }: { filtered?: boolean }) {
  return <div className="empty"><ListTodo size={30} />
    <h3>{filtered ? 'Sin coincidencias' : 'Aún no tienes tareas'}</h3>
    <p>{filtered ? 'Elige otro estado para ver más tareas.' : 'Crea tu primera tarea para empezar.'}</p>
  </div>;
}

export function Dashboard() {
  const tasks = useApi<Task[]>('/tasks');
  return <><PageHeading title="Mi panel" subtitle="Consulta el estado de tus tareas y retoma tus pendientes."><NewTaskLink /></PageHeading>
    {tasks.state === 'loading' && <Loading />}
    {tasks.state === 'error' && <Notice>{tasks.message}</Notice>}
    {tasks.state === 'ready' && <>
      <SummaryCards total={tasks.data.length} pending={tasks.data.filter(({ status }) => status === 'pending').length}
        inProgress={tasks.data.filter(({ status }) => status === 'in_progress').length}
        completed={tasks.data.filter(({ status }) => status === 'completed').length} />
      <section className="surface recent">
        <header className="section-heading"><h2>Tareas recientes</h2><Link to="/panel/tareas">Ver todas</Link></header>
        {tasks.data.length === 0 ? <EmptyTasks /> : <ul className="recent-list">
          {tasks.data.slice(0, 5).map((task) => <li key={task.id}>
            <Link to={`/panel/tareas/${task.id}/editar`}>{task.title}</Link><Status status={task.status} /><Priority priority={task.priority} />
          </li>)}
        </ul>}
      </section>
    </>}
  </>;
}

function DeleteDialog({ task, onClose, onConfirm, pending }: { task: Task; onClose: () => void; onConfirm: () => void; pending: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby="confirm-title" onCancel={(event) => { event.preventDefault(); if (!pending) onClose(); }}>
    <h2 id="confirm-title">Eliminar tarea</h2>
    <p>¿Quieres eliminar «{task.title}»? Esta acción es permanente.</p>
    <div className="button-row">
      <button className="button secondary" type="button" autoFocus disabled={pending} onClick={onClose}>Cancelar</button>
      <button className="button danger" type="button" disabled={pending} onClick={onConfirm}>{pending ? 'Eliminando…' : 'Eliminar tarea'}</button>
    </div>
  </dialog>;
}

export function TaskList() {
  const { user } = useAccount();
  const location = useLocation();
  const [filter, setFilter] = useState('all');
  const [revision, refresh] = useState(0);
  const [selected, setSelected] = useState<Task>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState<string>(location.state?.message ?? '');
  const tasks = useApi<Task[]>('/tasks', revision);
  const visible = tasks.state === 'ready' ? tasks.data.filter((task) => filter === 'all' || task.status === filter) : [];

  async function change(task: Task, remove: boolean) {
    setPending(true);
    setError('');
    setMessage('');
    try {
      await request(user, `/tasks/${task.id}`, remove
        ? { method: 'DELETE' }
        : { method: 'PATCH', body: { status: 'completed', version: task.version } });
      setMessage(remove ? 'Tarea eliminada.' : 'Tarea marcada como completada.');
      refresh((value) => value + 1);
    } catch (failure) {
      setError(errorMessage(failure));
      if (isTaskVersionConflict(failure)) setConflict(true);
    } finally {
      setSelected(undefined);
      setPending(false);
    }
  }

  return <><PageHeading title="Mis tareas" subtitle="Organiza y actualiza tus pendientes."><NewTaskLink /></PageHeading>
    {message && <Notice success>{message}</Notice>}{error && <Notice>{error}</Notice>}
    {conflict && <button type="button" className="button secondary" onClick={() => {
      setConflict(false);
      setError('');
      refresh(value => value + 1);
    }}>Actualizar lista</button>}
    <section className="surface task-surface" aria-label="Listado de tareas">
      <div className="list-controls">
        <label htmlFor="status-filter">Filtrar por estado</label>
        <select id="status-filter" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="all">Todos los estados</option>
          {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {tasks.state === 'loading' && <Loading />}
      {tasks.state === 'error' && <Notice>{tasks.message}</Notice>}
      {tasks.state === 'ready' && (visible.length === 0 ? <EmptyTasks filtered={filter !== 'all'} /> : <div className="table-scroll">
        <table><thead><tr><th scope="col">Tarea</th><th scope="col">Estado</th><th scope="col">Prioridad</th>
          <th scope="col">Actualización</th><th scope="col" className="action-heading">Acciones</th></tr></thead>
          <tbody>{visible.map((task) => <tr key={task.id}>
            <td className="task-name"><strong>{task.title}</strong>{task.description && <small>{task.description}</small>}</td>
            <td><Status status={task.status} /></td><td><Priority priority={task.priority} /></td><td>{formatDate(task.updatedAt)}</td>
            <td><div className="row-actions">
              {task.status !== 'completed' && <button className="icon-button" type="button" title="Marcar como completada"
                aria-label={`Marcar como completada: ${task.title}`} disabled={pending || conflict} onClick={() => void change(task, false)}><Check size={18} /></button>}
              <Link className="icon-button" title="Editar tarea" aria-label={`Editar tarea: ${task.title}`}
                to={`/panel/tareas/${task.id}/editar`}><Pencil size={17} /></Link>
              <button className="icon-button destructive" type="button" title="Eliminar tarea" aria-label={`Eliminar tarea: ${task.title}`}
                disabled={pending} onClick={() => setSelected(task)}><Trash2 size={18} /></button>
            </div></td>
          </tr>)}</tbody>
        </table>
      </div>)}
    </section>
    {selected && <DeleteDialog task={selected} onClose={() => setSelected(undefined)} onConfirm={() => void change(selected, true)} pending={pending} />}
  </>;
}

function TaskForm({ task, onReload }: { task?: Task; onReload?: () => void }) {
  const { user } = useAccount();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const defaults = task ?? initialTask;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (conflict) return;
    const values = new FormData(event.currentTarget);
    const body = {
      title: String(values.get('title')).trim(),
      description: String(values.get('description')),
      status: values.get('status'),
      priority: values.get('priority'),
    };
    if (!body.title) { setError('Escribe un título.'); return; }
    setPending(true);
    setError('');
    try {
      await request<Task>(user, task ? `/tasks/${task.id}` : '/tasks', {
        method: task ? 'PATCH' : 'POST', body: task ? { ...body, version: task.version } : body,
      });
      navigate('/panel/tareas', { state: { message: task ? 'Cambios guardados.' : 'Tarea creada.' } });
    } catch (failure) {
      setError(errorMessage(failure));
      if (isTaskVersionConflict(failure)) setConflict(true);
      setPending(false);
    }
  }

  return <form className="surface task-form" onSubmit={submit}>
    {error && <Notice>{error}</Notice>}
    {conflict && <button type="button" className="button secondary" onClick={onReload}>
      Descartar borrador y cargar versión actual
    </button>}
    <label>Título<input name="title" defaultValue={defaults.title} maxLength={120} placeholder="¿Qué necesitas hacer?" required /></label>
    <label>Descripción <span className="optional">Opcional</span><textarea name="description" rows={5} defaultValue={defaults.description}
      maxLength={2000} placeholder="Añade detalles sobre la tarea" /></label>
    <div className="field-row">
      <label>Estado<select name="status" defaultValue={defaults.status}>
        {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Prioridad<select name="priority" defaultValue={defaults.priority}>
        {Object.entries(priorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
    <div className="form-actions"><Link className="button secondary" to="/panel/tareas">Cancelar</Link>
      <button className="button primary" disabled={pending || conflict}>{pending ? 'Guardando…' : task ? 'Guardar cambios' : 'Crear tarea'}</button>
    </div>
  </form>;
}

export function NewTask() {
  return <><Link to="/panel/tareas" className="back-link"><ArrowLeft size={16} /> Mis tareas</Link>
    <PageHeading title="Nueva tarea" subtitle="Define qué necesitas hacer y asigna una prioridad." /><TaskForm /></>;
}

export function EditTask() {
  const { id } = useParams();
  const [revision, refresh] = useState(0);
  const task = useApi<Task>(`/tasks/${encodeURIComponent(id ?? '')}`, revision);
  return <><Link to="/panel/tareas" className="back-link"><ArrowLeft size={16} /> Mis tareas</Link>
    <PageHeading title="Editar tarea" />
    {task.state === 'loading' && <Loading />}
    {task.state === 'error' && <Notice>{task.message}</Notice>}
    {task.state === 'ready' && <div className="task-edit">
      <TaskForm key={`${task.data.id}:${task.data.version}`} task={task.data} onReload={() => refresh(value => value + 1)} />
      <TaskHistory key={task.data.id} taskId={task.data.id} />
    </div>}
  </>;
}

export function ProfilePage() {
  const profile = useApi<Profile>('/auth/me');
  return <><PageHeading title="Mi perfil" subtitle="Información de tu cuenta y permisos actuales." />
    {profile.state === 'loading' && <Loading />}
    {profile.state === 'error' && <Notice>{profile.message}</Notice>}
    {profile.state === 'ready' && <dl className="surface profile">
      <div><dt>Correo electrónico</dt><dd>{profile.data.email ?? 'Sin correo asociado'}</dd></div>
      {profile.data.name && <div><dt>Nombre</dt><dd>{profile.data.name}</dd></div>}
      <div><dt>Rol</dt><dd><RoleTag role={profile.data.role} /></dd></div>
      <div><dt>Método de acceso</dt><dd>{profile.data.provider === 'google.com' ? 'Google' : 'Correo y contraseña'}</dd></div>
      <div><dt>Correo verificado</dt><dd>{profile.data.emailVerified ? 'Sí' : 'Pendiente de verificación'}</dd></div>
      <div><dt>UID de Firebase</dt><dd className="mono">{profile.data.uid}</dd></div>
    </dl>}
  </>;
}

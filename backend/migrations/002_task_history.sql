-- ACID - CONSISTENCIA: las tareas existentes parten de la versión 1.
ALTER TABLE tasks
    ADD COLUMN version integer NOT NULL DEFAULT 1,
    ADD CONSTRAINT tasks_version_positive CHECK (version >= 1);

CREATE TABLE task_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    previous_status text NOT NULL CHECK (previous_status IN ('pending', 'in_progress', 'completed')),
    new_status text NOT NULL CHECK (new_status IN ('pending', 'in_progress', 'completed')),
    changed_by varchar(128) NOT NULL CHECK (length(btrim(changed_by)) > 0),
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    task_version integer NOT NULL CHECK (task_version >= 2),
    CONSTRAINT task_history_status_changed CHECK (previous_status <> new_status),
    CONSTRAINT task_history_task_version_key UNIQUE (task_id, task_version)
);

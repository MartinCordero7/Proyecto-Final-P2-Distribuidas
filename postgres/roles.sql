SET LOCAL log_statement = 'none';
SET LOCAL log_min_error_statement = 'panic';
SET LOCAL password_encryption = 'scram-sha-256';
SELECT pg_advisory_xact_lock(371605);

DO $check$
BEGIN
  IF current_user IN ('securetask_app', 'securetask_migrator')
     OR current_database() IN ('postgres', 'template0', 'template1')
     OR EXISTS (
       SELECT FROM pg_database
       WHERE datallowconn AND datname NOT IN (current_database(), 'postgres', 'template1')
     ) THEN
    RAISE EXCEPTION 'Se requiere una instancia dedicada y un rol de bootstrap independiente';
  END IF;
  IF EXISTS (
    SELECT FROM pg_auth_members AS grants
    JOIN pg_roles AS member ON member.oid = grants.member
    WHERE member.rolname IN ('securetask_app', 'securetask_migrator')
  ) THEN
    RAISE EXCEPTION 'Los roles de SecureTask no admiten membresías heredadas';
  END IF;
END
$check$;

SELECT format('CREATE ROLE %I', role_name)
FROM (VALUES ('securetask_migrator'), ('securetask_app')) AS desired(role_name)
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name)
\gexec

\getenv migration_password POSTGRES_MIGRATION_PASSWORD
\getenv app_password POSTGRES_APP_PASSWORD
ALTER ROLE securetask_migrator LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD :'migration_password';
ALTER ROLE securetask_app LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';

REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC, securetask_app, securetask_migrator;
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC, securetask_app, securetask_migrator', current_database())
\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO securetask_app, securetask_migrator', current_database())
\gexec

ALTER SCHEMA public OWNER TO securetask_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC, securetask_app;
GRANT USAGE ON SCHEMA public TO securetask_app;

-- Adopt only the existing SecureTask relations, together with their dependent indexes.
SELECT format('ALTER TABLE public.%I OWNER TO securetask_migrator', c.relname)
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
  AND c.relname IN ('tasks', 'task_history', 'schema_migrations')
  AND c.relowner <> 'securetask_migrator'::regrole
ORDER BY c.relname
\gexec

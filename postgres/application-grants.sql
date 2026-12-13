REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, securetask_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO securetask_app;
GRANT SELECT, INSERT ON public.task_history TO securetask_app;

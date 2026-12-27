-- Provision least-privilege application role for on-premise Docker deployments.
-- Ensures PostgreSQL FORCE ROW LEVEL SECURITY is never bypassed by superuser `postgres`.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'raptor_app') THEN
        CREATE ROLE raptor_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
    END IF;
END $$;

\set ON_ERROR_STOP on
\getenv app_role DB_USERNAME
\getenv app_password DB_PASSWORD
\getenv app_database DB_NAME
\getenv bootstrap_role POSTGRES_USER
CREATE ROLE :"app_role" LOGIN PASSWORD :'app_password';
CREATE DATABASE :"app_database" OWNER :"bootstrap_role";
\connect :app_database
REVOKE ALL ON DATABASE :"app_database" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"app_database" TO :"app_role";
ALTER SCHEMA public OWNER TO :"app_role";

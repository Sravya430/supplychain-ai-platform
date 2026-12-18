-- One-time operator-only bootstrap. Run only after creating the intended Keycloak user
-- and verifying the exact issuer and immutable subject. No default Nitisara admin exists.
-- Example (do not put real values in shell history):
-- psql -v issuer="..." -v subject="..." -v display_name="..." -f bootstrap-admin.sql
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO app_users (oidc_issuer, oidc_subject, display_name, enabled)
VALUES (:'issuer', :'subject', :'display_name', TRUE)
RETURNING id AS bootstrapped_user_id \gset
INSERT INTO app_user_roles (user_id, role) VALUES (:bootstrapped_user_id, 'ADMIN');
INSERT INTO app_security_audit (actor_user_id, subject_user_id, action, details)
VALUES (NULL, :bootstrapped_user_id, 'BOOTSTRAP_ADMIN',
        'One-time administrator mapping created by a database operator after OIDC subject verification');
COMMIT;

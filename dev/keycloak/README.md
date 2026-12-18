# Local Keycloak for Nitisara development

This is a separate, loopback-only development service. It does not modify the root Compose file, connect to either Nitisara PostgreSQL database, or use a persistent volume. Keycloak 26.8.3's development mode uses its disposable development store; removing the container removes the local realm data. It is not production configuration.

## Start and stop

1. Copy `.env.example` to `.env`. Set a unique local bootstrap administrator name and a strong random password. These are only for the Keycloak development console; there is no Nitisara user or role created automatically. The root ignore rules exclude `.env` files.
2. From the repository root, run:

   ```powershell
   docker compose --env-file dev/keycloak/.env -f dev/keycloak/compose.yml up -d
   ```

3. Confirm the only published bind is `127.0.0.1:8180`, then open `http://localhost:8180/admin/`. For readiness, request `http://localhost:8180/realms/master/.well-known/openid-configuration`.
4. Stop the local service with:

   ```powershell
   docker compose --env-file dev/keycloak/.env -f dev/keycloak/compose.yml down
   ```

Removing the container resets its dev-file realm data. Do not add a volume to this development Compose file without a separate review.

## Create the application realm and client

Using the temporary local Keycloak console administrator:

1. Create realm `nitisara-dev`.
2. Create OIDC client `nitisara-bff` as a **confidential** client. Enable Standard Flow (authorization code); disable Direct Access Grants and implicit flow. Set PKCE code challenge method to `S256`.
3. Set the exact valid redirect URI to `http://localhost:8081/login/oauth2/code/keycloak` and post-logout redirect URI to `http://localhost:5173/`. Do not use wildcard redirect URIs. Set the web origin to `http://localhost:5173` only if the console requires it; the React app does not call Keycloak APIs directly.
4. Generate a client secret in Keycloak. Supply it to the backend only through `OIDC_CLIENT_SECRET`; never place it in frontend variables or a committed realm export.
5. Set backend environment values: `OIDC_ISSUER_URI=http://localhost:8180/realms/nitisara-dev`, `OIDC_CLIENT_ID=nitisara-bff`, `OIDC_CLIENT_SECRET=<generated client secret>`, `FRONTEND_BASE_URL=http://localhost:5173`, and `SESSION_COOKIE_SECURE=false` for local HTTP only. The application refuses the production profile unless Secure cookies are enabled.
6. Do not grant the first Nitisara application user `ADMIN` automatically. First create the user in this realm, verify its immutable `sub` and issuer, and use the operator-only one-time bootstrap SQL documented with the backend security setup. Subsequent user mappings and role changes are admin-only API actions and are audited.

Issuer and client values are provider-neutral application configuration. For another OIDC provider, set its issuer, confidential-client ID, and secret and register the same callback/logout URIs there.


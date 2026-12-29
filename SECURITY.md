# Security Policy — Washy OS

## Arquitectura de Seguridad Actual

Washy utiliza una arquitectura **privada con PostgreSQL propio y API de servidor (`packages/washy-api`)** — cero tokens de base de datos en el bundle cliente.

- **Sin credenciales en cliente (`EXPO_PUBLIC_*`):** Se eliminaron `EXPO_PUBLIC_TURSO_URL`, `EXPO_PUBLIC_TURSO_AUTH_TOKEN` y `@libsql/client` de `packages/washy-ui`. El cliente solo habla con `/api/*` mediante `credentials: 'include'`.
- **PostgreSQL en Railway:** Proyecto aislado `washy` con conexión SSL (`sslmode=require`) usando `DATABASE_URL` únicamente en el servidor.
- **Autenticación Google OAuth 2.0 (PKCE S256):**
  - El flujo OAuth ocurre exclusivamente en el servidor (`/api/auth/google` y `/api/auth/google/callback`).
  - Sesión en cookie `HttpOnly; SameSite=Lax` (con `; Secure` en producción/HTTPS) firmada con **HMAC-SHA256** (`crypto.timingSafeEqual`).
  - Allowlist estricta por correo (`ALLOWED_GOOGLE_EMAILS`) y verificación obligatoria de `email_verified === true`.
  - **Fail-closed en producción:** Cuando `NODE_ENV=production`, `washy-api` se niega a arrancar si falta `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ALLOWED_GOOGLE_EMAILS` o si `SESSION_SECRET` tiene menos de 32 caracteres.
- **Headers defensivos:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin` y CORS restringido a `APP_ORIGIN` (más `localhost` solo fuera de producción).

## Higiene de Secretos y Rotación

1. Nunca commitear `.env`, `.env.local`, archivos `*.db` ni transcripciones personales (`apps orga.txt`).
2. Usar `.env.example` únicamente con valores ficticios.
3. Si alguna vez usaste credenciales históricas de Turso, revócalas desde el dashboard de Turso al confirmar que ya no hay consumidores activos.
4. Al desplegar `washy-api` dentro de Railway, usa la `DATABASE_URL` privada interna y desactiva el TCP proxy público si ya no necesitas acceso directo desde local.

## Reporte de Vulnerabilidades

Si detectas una vulnerabilidad de seguridad o exposición accidental de credenciales, no abras un issue público con detalles sensibles. Notifica al mantenedor del repositorio para coordinar remediación y rotación de credenciales.

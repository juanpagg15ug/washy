# Washy OS

**ADHD Laundry Ritual OS** — Aplicación omnicanal (Expo / React Native Web, iOS y Android) respaldada por **PostgreSQL en Railway**, API privada en Node (`washy-api`) y autenticación **Google OAuth 2.0 (PKCE)**.

## Estructura del Monorepo

- **`packages/washy-core/`** — Dominio puro en TypeScript + esquema Drizzle PostgreSQL (`schema.ts`, `migrate.ts`, `seed.ts`), máquina de estados (`fsm.ts`), semáforo solar/lluvia (`semaphore.ts`), motor de insistencia (`nagging.ts`), folios secuenciales (`batchNumber.ts`), reglas WIP (`wip.ts`) y motor de reconciliación (`reconciliation.ts`), probado con Vitest.
- **`packages/washy-api/`** — Servidor HTTP privado (Node 20) que ejecuta migraciones/seed al iniciar, protege `/api/*` con Google OAuth 2.0 PKCE + cookie `HttpOnly` firmada HMAC-SHA256 + allowlist (`ALLOWED_GOOGLE_EMAILS`), y sirve la PWA compilada (`packages/washy-ui/dist/`).
- **`packages/washy-ui/`** — Aplicación Expo Router (Web, iOS, Android) que consume `washy-api` vía `src/shared/lib/api.ts` y las reglas puras de `washy-core`.
- **`docs/`** — Gobernanza **OKF v0.3**:
  - [docs/BACKLOG.md](docs/BACKLOG.md) — Cola activa y roadmap por ventanas.
  - [docs/backlog/HISTORIAL_ENTREGAS_COMPLETADAS.md](docs/backlog/HISTORIAL_ENTREGAS_COMPLETADAS.md) — Entregas graduadas.
  - [docs/backlog/MATRIZ_REGRESION_Y_ROLLBACK.md](docs/backlog/MATRIZ_REGRESION_Y_ROLLBACK.md) — Invariantes y rollback `< 10 min`.
  - `docs/archive/` — Handoffs históricos archivados.

## Documentos Clave

- [PRODUCT.md](PRODUCT.md) — Verdad de producto y reglas no negociables.
- [DESIGN.md](DESIGN.md) — Sistema de diseño `v1.1.0` y criterios WCAG 2.1 AA.
- [AGENTS.md](AGENTS.md) — Reglas de ingeniería, seguridad ECC y verificación.
- [SECURITY.md](SECURITY.md) — Política de seguridad, Google OAuth y Railway PostgreSQL.
- [decisiones_diseno_ux.md](decisiones_diseno_ux.md) — Psicología conductual y anti-avoidance.
- [architecture.md](architecture.md) — Arquitectura de dominios y modelo de datos.

## Comandos Rápidos

```bash
# Instalar dependencias
pnpm install

# Migración y seed de PostgreSQL (requiere DATABASE_URL en .env)
pnpm --filter washy-core run db:migrate
pnpm --filter washy-core run db:seed

# Pruebas unitarias
pnpm --filter washy-core run test
pnpm --filter washy-api run test

# Typecheck
pnpm --filter washy-core run typecheck
pnpm --filter washy-api run typecheck
pnpm --filter washy-ui run typecheck

# Build Web (Expo) + Servidor API + PWA
pnpm --filter washy-ui run build
pnpm --filter washy-api run start
```

# `washy-core`

Núcleo de dominio puro y esquema Drizzle ORM para **Washy OS**. Sin dependencias de React ni de la plataforma móvil/web.

## Módulos principales

- `src/db/schema.ts` — Tablas SQLite/libSQL (`users`, `user_settings`, `wash_rules`, `categories`, `garments`, `batches`, `batch_categories`, `batch_events`, `activity_logs`, `notification_logs`).
- `src/state-machine/fsm.ts` — Transiciones permitidas del flujo de lavado.
- `src/rules/wip.ts` — Límite cognitivo WIP (`MAX_WIP_LIMIT = 2`) y captura de impulso.
- `src/rules/semaphore.ts` — Semáforo solar/lluvia con hora absoluta de finalización.
- `src/rules/nagging.ts` — Motor de insistencia (`SOFT`, `MEDIUM`, `HARD`).
- `src/rules/reconciliation.ts` — Lógica pura de reconciliación (nunca salta `WASHING` a `READY_TO_FOLD`, mutex de lavadora vs. cubeta, Auto-Done silla-clóset).

## Scripts

```bash
pnpm --filter washy-core run test
pnpm --filter washy-core exec tsc --noEmit
```

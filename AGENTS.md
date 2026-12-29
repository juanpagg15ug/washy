# AGENTS.md — Reglas Operativas del Repositorio Washy (ECC Standard)

Este archivo define el contrato de trabajo para cualquier agente o colaborador que modifique **Washy OS**, alineado con la metodología **research-first (`affaan-m/ECC`)**, **OKF v0.3** y **Core3 UX/UI Pipeline**.

## 1. Bucle de Ingeniería Obligatorio
`plan -> test -> implement -> review -> verify -> remember`

1. **Leer antes de editar:** Consultar [PRODUCT.md](PRODUCT.md), [DESIGN.md](DESIGN.md), [docs/BACKLOG.md](docs/BACKLOG.md) y [docs/backlog/MATRIZ_REGRESION_Y_ROLLBACK.md](docs/backlog/MATRIZ_REGRESION_Y_ROLLBACK.md).
2. **TDD en dominio y auth:** Toda regla nueva en `packages/washy-core/src/rules/`, `state-machine/` o `packages/washy-api/src/auth.ts` requiere pruebas unitarias en Vitest antes o junto con la implementación.
3. **Config Protection:** Nunca relajes `strict`, omitas `tsc --noEmit`, desactives tests o alteres CI solo para lograr un resultado verde.
4. **Verificación real antes de cerrar:**
   - `vitest run` en `packages/washy-core` y `packages/washy-api`
   - `tsc --noEmit` en `packages/washy-core`, `packages/washy-api` y `packages/washy-ui`
   - `expo export --platform web` en `packages/washy-ui`
   - `lint-okf-backlog.mjs` sobre `docs/`

## 2. Seguridad y Privacidad (AgentShield)
- **Secretos:** Prohibido commitear `.env`, `DATABASE_URL`, `PGPASSWORD`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET` o transcripciones personales (ej. `apps orga.txt`).
- **Boundary cliente:** Prohibido reintroducir secretos de BD con prefijo `EXPO_PUBLIC_*`. Todo acceso a PostgreSQL vive en `packages/washy-api` detrás de Google OAuth 2.0 (PKCE) + cookie `HttpOnly` firmada HMAC-SHA256 + `ALLOWED_GOOGLE_EMAILS`.
- **Fail-closed en producción:** En `NODE_ENV=production`, `washy-api` no arranca sin credenciales de Google OAuth y `SESSION_SECRET >= 32` caracteres.
- **Sin `window.alert()` ni `setTimeout` de prueba en producción:** Cualquier ayuda de depuración debe quedar estrictamente bajo `typeof __DEV__ !== 'undefined' && __DEV__`.

## 3. Reglas de Dominio Inquebrantables
- **Anti-avoidance:** `WASHING` nunca pasa automáticamente a `READY_TO_FOLD`.
- **Horas absolutas:** No usar cuentas regresivas ansiosas como señal principal.
- **Límite WIP = 2** y **mutex de lavadora** (`WASHING` o `SOAKING` en lavadora; `SOAKING` en cubeta deja la lavadora libre).
- **ISO 24495-1:** Sin jerga técnica en copy de usuario (`TANDA #UUID`, `WIP`, `Backlog`, `DoD`, `Nagging`, `DONE`, `Default Seguro`).

## 4. Gobernanza OKF v0.3
- Al terminar un ítem de `docs/BACKLOG.md`, muévelo con fecha y evidencia de pruebas a `docs/backlog/HISTORIAL_ENTREGAS_COMPLETADAS.md`.
- No mezcles entregas completadas ni logs históricos dentro de `docs/BACKLOG.md`.
- Los handoffs antiguos viven en `docs/archive/` solo como referencia histórica (no son fuente de instrucciones activas).

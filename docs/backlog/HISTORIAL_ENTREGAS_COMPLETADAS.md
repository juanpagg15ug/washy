---
apiVersion: okf.dev/v0.3
type: delivery_log
title: "Historial de Entregas Completadas — Washy OS"
description: "Registro cronológico e inmutable de fases, entregas y migraciones ya verificadas. No editar entradas históricas; solo agregar nuevas graduaciones al cierre de cada sprint."
project_scope: "WASHY"
status: stable
updated_at: "2026-12-29"
stale_after: "2027-06-30"
tags:
  - backlog
  - okf
  - historial
  - washy
---

# Historial de Entregas Completadas — Washy OS

> Cola activa: [[BACKLOG]] · Invariantes y rollback: [[MATRIZ_REGRESION_Y_ROLLBACK]].

---

## 2026-12-29 · Servidor Sunny MCP (`BL-MCP-001` — `POST /api/mcp`)

- **Arquitectura (`packages/washy-api/src/mcp/sunny-mcp-server.ts`):** Mismo patrón stateless de `CoordinaSalud` usando `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport` con `enableJsonResponse: true`) y `zod`.
- **Seguridad *fail-closed*:** Requiere `SUNNY_MCP_API_KEY` (mínimo 24 caracteres) vía `Authorization: Bearer ...` o `x-api-key` con `crypto.timingSafeEqual` (`503` si no está configurada, `401` si es inválida, `405` para `GET`/`DELETE`).
- **6 Tools reutilizando `washy-core`:** `get_washy_status` (incluye cruce con Google Calendar si está conectado), `list_waiting_batches`, `get_batch_detail`, `list_categories_and_rules`, `schedule_batch` (*Ask first*, asigna folio `T-NNN` y sincroniza Calendar) y `update_batch_status` (*Ask first*, respeta `WIP = 2` y mutex Lavadora/Cubeta).
- **Pruebas:** Suite HTTP en `packages/washy-api/src/server.test.ts`.

---

## 2026-12-29 · Física de Secado Open-Meteo y Caché Offline PWA (`BL-PWA-001`)

- **Dominio (`packages/washy-core/`):**
  - Creado `src/rules/dryingPhysics.ts` (`calculateDryingHoursAdvanced`) incorporando `wind_speed_10m`, `shortwave_radiation`, `uv_index` y `dew_point_2m` con límites `[1, 10]` h y 4 tests unitarios (`dryingPhysics.test.ts`).
- **Cliente clima (`packages/washy-ui/src/shared/lib/weather.ts`):**
  - Ampliada la consulta gratuita a Open-Meteo con las 4 variables nuevas manteniendo compatibilidad con `calculateDryingHours`.
- **Service Worker (`packages/washy-ui/public/sw.js`):**
  - Añadido caché offline ligero del shell (`washy-shell-v1`): *cache-first* para `/_expo/`, `/fonts/` e `/icons/`, *network-first* con fallback para navegación y exclusión explícita de `/api/*` y `/sw.js`.

---

## 2026-12-29 · Google Calendar Fase 3 — Aviso *quiet* de juntas en Inicio (`BL-CTX-001`)

- **Dominio (`packages/washy-core/`):**
  - Creado `src/rules/calendarConflict.ts` (`findCalendarConflict`) con margen de 10 minutos alrededor del fin estimado de lavadora y 4 tests unitarios (`calendarConflict.test.ts`).
- **Inicio (`packages/washy-ui/app/(tabs)/index.tsx`):**
  - Consulta *fail-soft* a `GET /api/calendar/busy?hours=8` junto a `fetchBootstrap()`.
  - Muestra un `InlineNotice` *quiet* (`tone="warning"`) cuando una junta coincide con el fin de la lavadora y la máquina está libre, sugiriendo agendar o usar remojo sin bloquear al usuario.
- **E2E (`packages/washy-ui/e2e/audit-api.cjs`):** Mock de `GET /api/calendar/busy`.

---

## 2026-12-29 · Google Calendar Fase 2 (`freeBusy`, limpieza *zombie*, `calendarId` y `#` Sunsama)

- **Diagnóstico y habilitación:** Habilitada `calendar-json.googleapis.com` en `washy-os-app` y añadida lectura de `error.message` / `reason` de Google en `packages/washy-api/src/calendar.ts`.
- **Sincronización y contexto:**
  - Limpieza automática de eventos *zombie* (`googleEventId`) cuando `AUTO_DONE_CHAIR_BUFFER` cierra una tanda en `runReconciliationPass`.
  - Endpoint protegido `GET /api/calendar/busy?hours=12` sobre Google Calendar `freeBusy` (sin filtrar tokens).
  - Soporte de **etiqueta `#` para Sunsama** (`event_tag`) y **calendario destino (`calendar_id`)** configurables desde `app/settings.tsx`.

---

## 2026-12-29 · Google Calendar MVP (`BL-CTX-001` — Escritura y Sincronización)

- **Esquema (`packages/washy-core/`):**
  - Tabla aditiva `google_calendar_connections` en `schema.ts` y `migrate.ts` (`refresh_token` estrictamente server-side en PostgreSQL privado, `access_token`, `expires_at`, `scope`, `enabled`, `last_synced_at`, `last_error`).
- **API REST nativa con `fetch()` (`packages/washy-api/`):**
  - Creado `src/calendar.ts` (cero librerías extra) con renovación automática de `access_token`, `upsertBatchEvent` (`POST`/`PATCH` con fallback ante `404`/`410`) y `deleteBatchEvent`.
  - Autorización incremental en `auth.ts` (`purpose: 'calendar'`, scope `https://www.googleapis.com/auth/calendar.events`, `access_type: 'offline'`, `prompt: 'consent'`).
  - Endpoints protegidos: `GET /api/calendar/connect`, `GET/PATCH /api/calendar/status` (sin filtrar tokens), `POST /api/calendar/sync` (sincronización manual para tandas ya agendadas) y `DELETE /api/calendar/connection`.
  - Sincronización *best-effort* al crear o actualizar tandas agendadas (`POST /api/batches`, `PATCH /api/batches/:id`) y borrado del evento al cerrar (`DONE`) o desagendar.
- **Interfaz (`packages/washy-ui/`):**
  - Nueva sección *quiet* **Google Calendar** en `app/settings.tsx` con estado (`Conectado` / `Pausado` / `Sin conectar`), contador de tandas sincronizadas, última sincronización y acciones `>= 48dp` (**Conectar Google Calendar**, **Sincronizar ahora**, **Pausar / Reanudar**, **Desconectar**).

---

## 2026-12-29 · Gestor Multi-Dispositivo Estilo Google Devices (`BL-NUDGE-001`)

- **Esquema y dominio (`packages/washy-core/`):**
  - Columnas aditivas `device_label` y `enabled` en `push_subscriptions` (`schema.ts` y `migrate.ts`, incluyendo `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` para migración segura en producción).
  - Utilidad pura `src/rules/deviceLabel.ts` (`parseDeviceSummary(userAgent)` → `kind`, `os`, `browser`, `defaultLabel`) con 5 tests unitarios.
- **API y privacidad (`packages/washy-api/`):**
  - Nuevos endpoints protegidos por sesión: `GET /api/push/devices` (con `endpointHash` SHA-256 sin exponer `endpoint`, `p256dh` ni `auth`), `PATCH /api/push/devices/:id` (renombrar / pausar sin quitar), `POST /api/push/devices/:id/test` (prueba individual estilo *Play sound* y poda en `404`/`410`) y `DELETE /api/push/devices/:id` (eliminación remota).
  - `upsertPushSubscription` conserva `device_label` y `enabled` al re-suscribir el mismo endpoint.
  - `dispatchPushToUser` omite dispositivos pausados (`enabled = false`) en `/api/push/test` y `/api/reconcile`.
- **Interfaz (`packages/washy-ui/app/settings.tsx`):**
  - Evolucionada la sección **"Avisos en este dispositivo"** a **"Tus dispositivos"** con tarjetas por equipo (`Smartphone` / `Tablet` / `Monitor`), etiqueta **"Este dispositivo"** (por SHA-256 `endpointHash`), estado `Activo` / `Pausado`, último aviso, y acciones `>= 48dp` (`Probar`, `Pausar`/`Reanudar`, `Renombrar` inline y `Quitar`, además de `Probar todos` cuando hay ≥ 2 activos).
  - Mocks equivalentes añadidos en `e2e/audit-api.cjs`.

---

## 2026-12-29 · Notificaciones Web Push (VAPID), PWA Instalable y Cooldown (`BL-NUDGE-001`)

- **Dominio y esquema (`packages/washy-core/`):**
  - Cooldown determinista en `reconciliation.ts` (`nowMs - lastReconciliationAlertAt >= repeatIntervalMins`), evitando spam tras reinicios o ticks cada 60 s.
  - Cobertura de `DRYING` (1 solo aviso amable `NOTIFY_DRYING_READY`, nunca auto-cierra) y `BACKLOG` agendado (`NOTIFY_SCHEDULED_REMINDER` dentro de 24 h desde `calendarScheduledAt`).
  - Tabla aditiva `push_subscriptions` en `schema.ts` y `migrate.ts`.
- **API y scheduler (`packages/washy-api/`):**
  - `src/push.ts` con `web-push` (VAPID), manejo de errores `404`/`410` para poda automática de suscripciones expiradas.
  - Endpoints protegidos `GET /api/push/public-key`, `POST/DELETE /api/push/subscribe` y `POST /api/push/test` + `runReconciliationPass` + ticker interno cada `60 s` con guarda anti-solapamiento (sin Redis ni servicios adicionales).
  - Headers `application/manifest+json` para `manifest.json` y `no-cache` para `sw.js`.
  - Claves `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` generadas en memoria y almacenadas directamente en Railway (`washy-app`).
- **PWA e interfaz (`packages/washy-ui/`):**
  - Creados `public/manifest.json`, `public/sw.js` (abre `/batch/<id>` en `notificationclick`), `public/icons/{icon.svg,icon-192.png,icon-512.png}`, `app/+html.tsx` (cero hex raw) y `src/shared/lib/push.ts`.
  - Sección **"Avisos en este dispositivo"** en `app/settings.tsx` con **"Activar avisos en este dispositivo"**, **"Desactivar en este dispositivo"** y **"Enviar aviso de prueba"**.

---

## 2026-12-29 · Sprint 5 — Suite de Comportamientos, Unitarios, Integración API y E2E (`BL-QA-002`)

- **Capa 1 — Pruebas unitarias (`washy-core`):**
  - Ampliados `reconciliation.test.ts` (9 tests: `DRYING` nunca auto-cierra, `READY_TO_FOLD` antes del umbral, `SOAKING` sin `expectedSoakFinishAt`, fallback `washStartedAt + durationMins`) y `nagging.test.ts` (5 tests: silencio `MEDIUM` ≥ 90m / ≥ 3 avisos, escalado `HARD` `INFO`/`WARNING`/`CRITICAL`).
  - Creado `uiContract.test.ts` (4 tests sobre `plainLanguage.ts` y `getSuggestedClosureGoal`); corregido `TS2532` (`noUncheckedIndexedAccess`) en `plainLanguage.ts`.
- **Capa 2 — Integración HTTP (`washy-api`):**
  - Desacoplado `WashyStore` en `packages/washy-api/src/store.ts` + factory `createWashyRequestHandler` en `server.ts` (arranque protegido por `isDirectRun` y lazy import de `db.ts`).
  - Creado `server.test.ts` (5 suites HTTP reales en puerto efímero): `401` sin sesión / cookie manipulada, `T-001`/`T-002`, mutex cubeta vs. lavadora (`409 WIP_LIMIT_REACHED`), `PATCH` + `unsetMetadataKeys` + `404`, validación `PUT /api/settings` (`400`), `POST /api/reconcile` (anti-avoidance + Auto-Done silla-clóset) y bloqueo de *path traversal*.
  - Bug real prevenido en `server.ts`: capturado `previousStatus` antes de `store.updateBatch()` para garantizar `fromStatus` exacto en `batch_events`.
- **Capa 3 — E2E de comportamientos (`packages/washy-ui/e2e/behaviors.spec.ts`):**
  - Extendido `audit-api.cjs` (`initialBatches`, `initialSettings`, `failOncePaths`, `POST /api/auth/logout`).
  - 6 flujos críticos en `390×844-light` y `1440×900-dark`: persistencia `HANGING` tras `reload()`, rescate SOS 15 min (> 3h), mutex cubeta vs. lavadora y `WIP = 2` (`Retomar` deshabilitado), folios `T-001`/`T-002` + papelera + renombrado inline persistido, aviso preventivo de silla, resiliencia `500` + `"Reintentar"`, tema manual persistido y `"Cerrar sesión"` → `AuthGate`.
- **Backlog actualizado:** Registrados `BL-MCP-001` (Sunny MCP `/api/mcp`) y `BL-CTX-001` enriquecido (Google Calendar bidireccional e indicador *quiet* de salud de sincronización, patrón `CoordinaSalud`) en [[BACKLOG]].
- **Evidencia del 2026-12-29:** `washy-core` `vitest` (**8/8 archivos, 36/36 tests**), `washy-api` `vitest` (**2/2 archivos, 11/11 tests**), `tsc --noEmit` en los 3 paquetes, `playwright test` (**42 passed, 0 failed** = 30 `ux-audit` + 12 `behaviors`) y `lint-okf-backlog.mjs docs` (**Errors: 0, Warnings: 0**).

---

## 2026-12-29 · Pulido UX/UI `P2/P3` (`BL-UX-003`)

- **Contorno de foco del buscador (`app/dictionary.tsx`):** Estado `searchFocused` con `focusRing` `2px` en `searchBox` y `outlineStyle: 'none'` en el `TextInput` web interno para evitar el recorte entre lupa y botón `X`.
- **Tokens explícitos en `IconButton` deshabilitado:** Reemplazado `opacity: 0.5` por `colors.disabledBg` y `colors.disabledBorder` (`DESIGN.md` §2).
- **Densidad vertical móvil (`390×844`):** `ApplianceSlotRail` en 2 columnas desde `width >= 360` y `ActiveWipCard` con `minHeight` compacto (`120dp` ocupado / `96dp` libre).
- **Cobertura visual e2e:** `scrollIntoViewIfNeeded()` sobre `Retomar` antes de capturar `en-espera.png` en `e2e/ux-audit.spec.ts`.
- **Claridad de copy y progreso:** `"En lavadora / En cubeta / En tendedero / En el cuarto"` en `plainLanguage.ts`, `"acceso con tu cuenta de Google"` en `app/settings.tsx`, hora actual bajo `"Ahora"` en `SolarWindowBar.tsx`, `totalSteps={6}` diferenciando `WASHING` (4) y `HANGING` (5) en `RitualStepViews.tsx`, y deduplicación de `categoryLabel` en `app/batch/[id].tsx`.

---

## 2026-12-29 · Sprint 4 — Suite Playwright WCAG 2.1 AA y Auditoría Independiente (`BL-QA-001`)

- **Harness e2e migrado a API privada (cero Turso):** Actualizado `packages/washy-ui/e2e/serve.mjs`, reemplazado `audit-database.cjs` por `audit-api.cjs` (mock aislado en memoria por test para `/api/*` y `AuthGate`) y alineado `ux-audit.spec.ts` con los flujos reales de Sprint 3 (`inicio`, `agenda`, `en-espera`, `diccionario`, `ajustes`, ritual completo hasta `Ritual cerrado` y pantalla `AuthGate`).
- **Correcciones reales de accesibilidad y lenguaje claro (`P1`):**
  - Añadido `aria-checked` explícito en `role="radio"` (`CategoryCard.tsx`, `app/(tabs)/index.tsx`, `app/settings.tsx`) y `aria-expanded` en el acordeón `En espera` (`aria-required-attr` critical → `0`).
  - Eliminado `accessibilityLabel` divergente con puntos en `CategoryCard.tsx` (`label-content-name-mismatch` serious → `0`).
  - Cambiado `borderColor` a `colors.borderInteractive` en `waitingToggle` y `suggestionChip` (WCAG 1.4.11) y ampliado `suggestionChip` a `minHeight: layout.hitboxMin` (`48dp`).
  - Reemplazadas etiquetas visibles `Soft`/`Tech`/`Armor` por **Ropa suave / Ropa deportiva / Ropa resistente** en `app/(tabs)/index.tsx`, `app/dictionary.tsx` y `RitualStepViews.tsx`, blindando el guard `technicalCopy` en `ux-audit.spec.ts`.
- **Auditoría independiente `ux-impeccable-auditor` (`Author != Judge`):** Veredicto **`APROBADO BL-QA-001`** — Jerarquía y foco `3/4`, Tokens y Atomic Design `3/4`, Claridad ISO 24495-1 `4/4`, Accesibilidad WCAG 2.1 AA + 1.4.11 + Fitts `4/4`, Responsividad y estados `3/4`. Ítems `P2/P3` diferidos registrados como `BL-UX-003` en [[BACKLOG]].
- **Evidencia del 2026-12-29:** `playwright test` (**30/30 passed**, 6 perfiles `390×844`, `768×1024`, `1440×900` × `light`/`dark` con `reducedMotion: 'reduce'`), `audit-design-system.mjs` (`0` hex raw, `0` `@layer`/`@status` faltantes, `0` `< 12px`), `vitest` en `washy-core` (**28/28**), `tsc --noEmit` en `washy-ui` (`0` errores) y `expo export --platform web` (`2,681` módulos → `dist/`).

---

## 2026-12-29 · Migración a PostgreSQL en Railway + API Privada + Google OAuth (`BL-SEC-002`, `BL-DEP-001`)

- **Infraestructura PostgreSQL aislada:** Creado proyecto `washy` en Railway con servicio `Postgres` (TCP proxy SSL para desarrollo local) y esquema Drizzle `pg-core` en `packages/washy-core/src/db/{schema,migrate,seed}.ts` (10 tablas públicas migradas y semillas idempotentes cargadas).
- **API privada (`packages/washy-api/`):** Servidor Node HTTP que ejecuta migraciones/seed al iniciar, sirve `/api/*` (`/api/health`, `/api/auth/*`, `/api/bootstrap`, `/api/batches`, `/api/batches/:id`, `/api/reconcile`, `/api/settings`) y aloja `packages/washy-ui/dist/` con fallback SPA y headers defensivos.
- **Google OAuth 2.0 (PKCE S256):** Cookie `HttpOnly; SameSite=Lax` firmada con HMAC-SHA256 (`crypto.timingSafeEqual`), allowlist estricta (`ALLOWED_GOOGLE_EMAILS`), verificación de `email_verified`, y arranque fail-closed en `NODE_ENV=production`.
- **Cliente `packages/washy-ui/` desacoplado de Turso:** Eliminados `src/shared/lib/db.ts`, `seed.ts`, `@libsql/client`, `drizzle-orm`, `dotenv` y las 4 devDeps muertas de Vite (`@tailwindcss/vite`, `tailwindcss`, `postcss`, `autoprefixer`). Creados `src/shared/lib/api.ts` y `src/shared/auth/AuthProvider.tsx`; migradas `app/_layout.tsx`, `useReconciliation.ts` y las 5 rutas (`index`, `batch/new`, `batch/[id]`, `dictionary`, `settings`).
- **Infraestructura y documentación:** Actualizados `Dockerfile` (Node 20 multi-stage sin Nginx), `.github/workflows/ci.yml` (3 paquetes), `.env.example`, `SECURITY.md`, `AGENTS.md`, `architecture.md` y `README.md`.
- **Evidencia del 2026-12-29:** `migrate.ts` (10 tablas), `seed.ts` (OK), `vitest` en `washy-core` (7/7 archivos, 28/28 tests) y `washy-api` (6/6 tests), `tsc --noEmit` en los 3 paquetes y `expo export --platform web` (2,681 módulos, -188 módulos respecto al bundle con libSQL).

---

## 2026-12-29 · Sprint 3 — Rediseño de las 11 pantallas (`BL-UX-002`)

- **Inicio y agenda:** Horizonte de Secado y espacios de Lavadora y Tendedero, una acción principal, un acceso al diccionario y fecha rápida «Próximo sábado (10:00 AM)». Los lavados guardados aparecen en el botón de inicio.
- **Ritual:** Energía y cierre con opciones de igual peso, ancla visual con Lucide y clasificación con Opción segura. El remojo distingue cubeta de lavadora. El lavado muestra la hora estimada y la pauta de detergente. El fin de lavado queda registrado para retomar el paso de colgar y ofrecer un enjuague de 15 minutos después de tres horas. El secado permite añadir dos horas y el cierre incluye el aviso para despejar la silla.
- **Diccionario y ajustes:** Etiquetas en español, búsqueda con limpieza y accesos rápidos, Opción segura que aplica agua fría y ciclo delicado, selector de tema y avisos de guardado con reintento.
- **Evidencia del 2026-12-29:** `vitest run` en `washy-core` (22 pruebas, 6 archivos), `tsc --noEmit` en ambos paquetes, `expo export --platform web` y `lint-okf-backlog.mjs docs` (0 errores y 0 advertencias). Recorrido en Chrome a 390 × 844 con SQLite temporal a través del cliente HTTP de libSQL. Se verificaron agenda, diccionario, Opción segura, remojo en cubeta, lavado, colgado persistido al recargar, enjuague, extensión de secado, cierre y reintento de ajustes. La auditoría de accesibilidad queda en `BL-QA-001`.

---

## 2026-12-29 · Sprint 3 — Refactor de las 5 Rutas / 11 Estados e ISO 24495-1 (`BL-UX-002`)

- **Flujo del ritual modularizado (`src/features/ritual/`):** `types.ts` y `RitualStepViews.tsx` con los 9 pasos (`TIME_CHECK`, `ANCHOR`, `CLASSIFICATION`, `SOAKING`, `WASHING`, `HANGING`, `DRYING`, `CLOSURE`, `DONE`).
- **Rutas refactorizadas sobre `DESIGN.md` v1.1.0:**
  - `app/(tabs)/index.tsx`: `SolarWindowBar` (*Horizonte de Secado*), `ApplianceSlotRail` (*Lavadora | Tendedero*), backlog invisible en encabezado, 1 solo CTA `primary` (Von Restorff), entrada única a `/dictionary`, modal de agenda con *"Próximo sábado (10:00 AM)"* y cero `window.alert()`.
  - `app/batch/[id].tsx`: `energyLevel` persistido, ancla visual Lucide, guía `"¿Dudas?"` + **Opción segura**, `SOAKING` (en lavadora vs. en cubeta), `WASHING` con hora absoluta y regla de 2 cucharadas, `HANGING` persistido (`machineFinishedAt` + `needsHangingAlert`) con **SOS enjuague 15 min** tras >3h húmeda, `DRYING` con `[Se nubló · agregar 2 horas]`, `CLOSURE` de igual peso sin `DoD` y con aviso preventivo de despeje de silla.
  - `app/batch/new.tsx`: `RitualScreenShell` + estado de error con reintento (`InlineNotice`).
  - `app/dictionary.tsx`: búsqueda con botón limpiar, chips rápidos en estado vacío, etiquetas *Quiet-by-Default* en español claro, respeto a límite WIP y acción real **Iniciar tanda con opción segura**.
  - `app/settings.tsx`: selector de tema (*Automático / Patio Soleado / Tarde Tranquila*), recordatorios (*Suave / Equilibrado / Firme*), tolerancias `>= 48dp` y `InlineNotice` de éxito/error/reintento.
- **Test de paridad ampliado:** `packages/washy-core/src/rules/designSystemParity.test.ts` verifica `0` hex raw, `0` `alert()` y `0` jerga prohibida ISO 24495-1 en `app/` y `src/features/`.

---

## 2026-12-29 · Sprint 2 — `DESIGN.md` v1.1.0, Doble Tema, *Signature Move* y Librería Atomic Design (`BL-UX-001`)

- **Revisión independiente previa (`Author != Judge`):** Ejecutados `ux-impeccable-auditor` y `egm-design` sobre `DESIGN.md` v1.0.0; decisiones consolidadas con `/grill-me` (Web/PWA primero, doble tema claro/oscuro, acento agua-salvia, *Signature Move*, backlog invisible, `HANGING` en `metadata` + SOS 15m, errores/reintentos sobre Turso dev).
- **`DESIGN.md` v1.1.0 + `PRODUCT.md`:** Tokens numéricos React Native dp para *Patio Soleado* (`light`) y *Tarde Tranquila* (`dark`), `border-interactive` WCAG 1.4.11 (`>= 3:1`), `focus-ring`, `danger` AAA (`7.15:1`), `disabled-*` sin opacidad destructiva y prohibición de emojis como iconos.
- **Fuentes OFL autoalojadas (`packages/washy-ui/public/fonts/`):** `Plus Jakarta Sans` (600, 700) y `Atkinson Hyperlegible Next` (400, 600, 700) en `.woff2` locales verificados (`wOF2`).
- **Dominio limpio:** Eliminados emojis de `packages/washy-core/src/rules/semaphore.ts` (+ test actualizado).
- **Motor de tema y utilidades (`src/shared/`):** `theme/tokens.ts`, `theme/ThemeProvider.tsx` (`system | light | dark`, estilos de superficie web `:focus-visible`, `::selection`, `caret-color`, scrollbars), `hooks/useReducedMotion.ts`, `lib/plainLanguage.ts`.
- **Librería única Atomic Design (`src/components/ui/`):**
  - *Atoms (4):* `PhysicalButton` (`primary | secondary | ghost | danger`), `IconButton` (`>= 48×48`), `StatusPill`, `InlineNotice` (`retryLabel`/`onRetry`).
  - *Molecules (4):* `PipelineStepper`, `SolarWindowBar` (*Horizonte de Secado*), `ActiveWipCard`, `CategoryCard`.
  - *Organisms (1):* `ApplianceSlotRail` (*Lavadora | Tendedero*).
  - *Templates (1):* `RitualScreenShell` (`maxWidth: 520`).
  - Retirado `src/shared/ui/PhysicalButton.tsx` (cero árboles UI duplicados).
- **Evidencia de verificación (`2026-12-29`):**
  - `vitest run` (`washy-core`): **6/6 archivos, 21/21 tests** (incluye `designSystemParity.test.ts`).
  - `tsc --noEmit`: **0 errores** en `washy-core` y `washy-ui`.
  - `expo export --platform web`: **exit code 0 (2,854 módulos)**.
  - `audit-design-system.mjs`: `modularRootDetected: "src/components/ui"`, `layerCounts: { atoms: 4, molecules: 4, organisms: 1, templates: 1 }`, `hardcodedHexCount: 0`, `rawTailwindColorCount: 0`, `microTypographyUnder12pxCount: 0`, `missingLayerOrStatusJSDoc: []`.
  - `lint-okf-backlog.mjs`: **Errors: 0, Warnings: 0**.

---

## 2026-12-29 · Sprint 1 — CI Verde, Seguridad ECC y Fixes P0 de Dominio (`BL-CI-001`, `BL-CORE-001`, `BL-SEC-001`)

- **`BL-CI-001` (CI/CD, TS estricto y limpieza Vite):**
  - Alineados `packages/washy-core/tsconfig.json`, `packages/washy-core/src/db/mockData.ts`, `packages/washy-ui/tsconfig.json` (incluyendo `app/` y `src/`), `packages/washy-ui/package.json` (`build`, `typecheck`), `packages/washy-ui/babel.config.js` (resolución de `babel-preset-expo` bajo aislamiento estricto de pnpm) y `src/shared/ui/PhysicalButton.tsx`.
  - Eliminados 16 archivos muertos del prototipo Vite (`src/App.tsx`, `src/main.tsx`, `src/index.css`, `src/components/screens/*`, `src/assets/*`, `src/App_prototipo_referencia.txt`, `fix_seed.js`) sin tocar `pnpm-lock.yaml`.
- **`BL-CORE-001` (Dominio puro, reconciliación, clima y seed):**
  - Creado `packages/washy-core/src/rules/reconciliation.ts` (+ 6 tests unitarios) con `countActiveWip`, `isWasherOccupied` (diferencia remojo en lavadora vs. cubeta) y `evaluateBatchReconciliation` (usa `expectedMachineFinishAt`, nunca salta `WASHING -> READY_TO_FOLD`, Auto-Done silla-clóset).
  - Ampliado `packages/washy-core/src/rules/semaphore.ts` (+ 1 test unitario) con `rainLikely` y minutos exactos de atardecer; `src/shared/lib/weather.ts` con caché 15 min y consulta `precipitation_probability`.
  - Conectado `useReconciliation.ts` a `reconciliation.ts`, `userSettings` y `notificationLogs` sin `require()` dinámicos.
  - Creado `src/shared/lib/id.ts` (`createId()` seguro para Web/Hermes); eliminados `setTimeout(5000)` / `window.alert()` falsos en `app/batch/[id].tsx`; añadido paso `SOAKING`, hora absoluta en `WASHING` y gate `__DEV__`; añadido `useFocusEffect` en `app/(tabs)/index.tsx`; añadido guard WIP/lavadora en `app/batch/new.tsx` y `app/dictionary.tsx`; corregidos UTF-8 y mapeo `Soft`/`Armor` en `packages/washy-ui/seed.ts`.
- **`BL-SEC-001` (Seguridad AgentShield):**
  - Sanitizado `.env.example`, actualizado `packages/washy-ui/.gitignore` (`.env*`), reescrito `SECURITY.md`, añadido warning en producción en `src/shared/lib/db.ts` y destrackeado `apps orga.txt` de Git.
- **Evidencia de verificación (`2026-12-29`):**
  - `vitest run` (`washy-core`): **5 test files passed, 19/19 tests passed (492 ms)**.
  - `tsc --noEmit` (`washy-core`): **exit code 0 (0 errores)**.
  - `tsc --noEmit` (`washy-ui`): **exit code 0 (0 errores en `app/` + `src/`)**.
  - `expo export --platform web` (`washy-ui`): **exit code 0 (2852 modules bundled → `dist/`)**.
  - `lint-okf-backlog.mjs` (`docs`): **Errors: 0, Warnings: 0**.

---

## 2026-12-29 · Sprint 0 — Gobernanza OKF v0.3, Contratos Tier 1 e Higiene Documental

- **Partición OKF v0.3 creada:** `docs/BACKLOG.md`, `docs/backlog/HISTORIAL_ENTREGAS_COMPLETADAS.md` y `docs/backlog/MATRIZ_REGRESION_Y_ROLLBACK.md`.
- **Contratos Tier 1 y guardrails ECC creados:** [PRODUCT.md](../../PRODUCT.md), [DESIGN.md](../../DESIGN.md), [AGENTS.md](../../AGENTS.md), [README.md](../../README.md), `packages/washy-core/README.md` y `packages/washy-ui/README.md`.
- **Conciliación documental:**
  - Actualizados [architecture.md](../../architecture.md) (`WIP = 2` alineado al código y `decisiones_diseno_ux.md`), [DEBT.md](../../DEBT.md) (puntero a OKF sin estado duplicado) y [ui_architecture.md](../../packages/washy-ui/ui_architecture.md) (rutas reales de Expo Router).
  - Archivados en `docs/archive/` los handoffs históricos (`HANDOFF.md`, `HANDOFF_2.md`, `handoff_3.md`, `fase_2_tune_ins.md`).
  - Privacidad: `apps orga.txt` destrackeado de Git y agregado a `.gitignore` (archivo local conservado en disco).
- **Verificación:** `lint-okf-backlog.mjs` ejecutado al cierre de la ola.

---

## Fase 4 (Histórico graduado desde `DEBT.md` y git log `4a41025` .. `cc238af`)

- **Nagging Engine puro en `washy-core` (`cc238af`):** `packages/washy-core/src/rules/nagging.ts` (`SOFT`, `MEDIUM`, `HARD`) con 3 pruebas unitarias en Vitest.
- **Semáforo migrado a `washy-core` (`fbc048d`):** `packages/washy-core/src/rules/semaphore.ts` con hora absoluta de reloj y 3 pruebas unitarias en Vitest.
- **Microcopy con hora absoluta (`270a2e7`):** Mensajes de semáforo actualizados con hora exacta estimada de secado.
- **Pantalla de Ajustes (`4a41025`):** `packages/washy-ui/app/settings.tsx` con persistencia de `userSettings` (perfil de insistencia, tolerancia silla-clóset y duración por defecto).
- **Diccionario, notificaciones locales y clima (`47bcab9`):** `app/dictionary.tsx`, integración inicial de `expo-notifications` y `src/shared/lib/weather.ts` (Open-Meteo + GeoJS).

---

## Fase 3 (Histórico graduado desde `DEBT.md` y `docs/archive/handoff_3.md`)

- **Integración Turso (libSQL) + Drizzle ORM:** `packages/washy-ui/src/shared/lib/db.ts` conectado a la rama de desarrollo `washytest` (pendiente migración a API Proxy pre-deploy público: ver `BL-SEC-002` en [[BACKLOG]]).
- **Reconciliación con tiempos dinámicos:** Consulta relacional `batchCategories -> categories -> washRules` en `useReconciliation.ts`. *(Bugs de `createdAt` y salto a `READY_TO_FOLD` corregidos en Sprint 1.)*
- **Dependencia explícita en monorepo:** `drizzle-orm` declarado en `packages/washy-core/package.json`.

---

## Fases 1–2 (Histórico graduado desde `docs/archive/HANDOFF.md` y `HANDOFF_2.md`)

- **Esquema base Drizzle ORM y DBML:** `packages/washy-core/src/db/schema.ts` y `schema.dbml`.
- **FSM y reglas WIP base en `washy-core`:** `src/state-machine/fsm.ts` (4 tests Vitest) y `src/rules/wip.ts` (2 tests Vitest).
- **Migración a Expo Router omnicanal:** Rutas `app/_layout.tsx`, `app/(tabs)/index.tsx`, `app/batch/new.tsx`, `app/batch/[id].tsx`.
- **Decisiones de psicología conductual documentadas:** [decisiones_diseno_ux.md](../../decisiones_diseno_ux.md) y [nudge_strategy.md](../../packages/washy-ui/nudge_strategy.md).

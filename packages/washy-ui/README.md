# `washy-ui`

Aplicación Web/PWA-first de **Washy OS** construida con **Expo Router** (con tokens numéricos dp listos para portabilidad nativa Android/iOS en `BL-NAT-001`).

## Rutas activas (`app/`)

- `app/_layout.tsx` — Layout raíz; envuelve `ThemeProvider`, ejecuta `useReconciliation` y `ErrorBoundary`.
- `app/(tabs)/index.tsx` — Dashboard principal (semáforo solar/lluvia, tandas activas, modal de agenda).
- `app/batch/new.tsx` — Entrada/triage de tanda (consume backlog o crea nueva respetando WIP=2).
- `app/batch/[id].tsx` — Flujo paso a paso del ritual de lavado.
- `app/dictionary.tsx` — Diccionario de telas y opción segura.
- `app/settings.tsx` — Preferencias de insistencia, tolerancia silla-clóset, duración y tema.

## Librería de Diseño (`src/components/ui/`)

Todos los componentes declaran `@layer` y `@status` y consumen exclusivamente tokens semánticos duales (`light` *Patio Soleado* + `dark` *Tarde Tranquila*):

- **`atoms/`:** `PhysicalButton` (`primary | secondary | ghost | danger`), `IconButton` (`>= 48×48`), `StatusPill`, `InlineNotice` (`retryLabel`/`onRetry`).
- **`molecules/`:** `PipelineStepper`, `SolarWindowBar` (*Horizonte de Secado*), `ActiveWipCard`, `CategoryCard`.
- **`organisms/`:** `ApplianceSlotRail` (*Lavadora | Tendedero*).
- **`templates/`:** `RitualScreenShell` (`maxWidth: 520`, scroll limpio).

## Módulos compartidos (`src/shared/`)

- `src/shared/theme/tokens.ts` y `ThemeProvider.tsx` — Tokens duales 1:1 con `DESIGN.md` v1.1.0, fuentes autoalojadas (`Plus Jakarta Sans` + `Atkinson Hyperlegible Next` en `public/fonts/`) y estilos de superficie Web.
- `src/shared/hooks/useReconciliation.ts` — Reconciliación conectada a `washy-core`.
- `src/shared/hooks/useReducedMotion.ts` — Detección de movimiento reducido Web y nativo.
- `src/shared/lib/plainLanguage.ts` — Mapeos ISO 24495-1 en español claro.
- `src/shared/lib/db.ts`, `weather.ts`, `id.ts`.

## Scripts

```bash
pnpm --filter washy-ui run web
pnpm --filter washy-ui run typecheck
pnpm --filter washy-ui run build
```

### Auditoría web

Con Node.js 22.16 o posterior y las dependencias instaladas, prepara Chromium y ejecuta la suite.

```bash
pnpm --filter washy-ui exec playwright install chromium
pnpm --filter washy-ui run test:a11y
```

La suite exporta la web y ejecuta el recorrido contra una base SQLite aislada. Comprueba tres tamaños, ambos temas, movimiento reducido, foco del modal, desbordamiento horizontal y lenguaje claro. Los resultados y las trazas quedan en `.expo/qa-results`. Para usar un Chrome instalado, define `WASHY_QA_BROWSER=chrome` al ejecutar la suite.

---
apiVersion: okf.dev/v0.3
type: regression_contract
title: "Matriz de Regresión y Rollback — Washy OS"
description: "Invariantes conductuales, técnicos, de seguridad y accesibilidad que no deben romperse entre sprints, junto con procedimiento de rollback rápido."
project_scope: "WASHY"
status: stable
updated_at: "2026-12-29"
stale_after: "2027-06-30"
tags:
  - backlog
  - okf
  - regresion
  - seguridad
  - washy
---

# Matriz de Regresión y Rollback — Washy OS

> Cola activa: [[BACKLOG]] · Historial de entregas: [[HISTORIAL_ENTREGAS_COMPLETADAS]].

---

## 1. Invariantes Permanentes (Positivos y Negativos)

| ID | Dominio | Invariante | Verificación |
|---|---|---|---|
| **REG-01** | Anti-Avoidance | `WASHING` **NUNCA** transiciona automáticamente a `READY_TO_FOLD`. Si expira `expectedMachineFinishAt`, solo notifica alerta de tambor húmedo hasta que la persona cuelgue (`HANGING -> DRYING`). | `packages/washy-core/src/rules/reconciliation.test.ts` |
| **REG-02** | Cero Matemáticas | Nunca mostrar cuentas regresivas ansiosas (`34:12 restante`) como indicador principal; usar **hora absoluta de reloj** (`Termina ~4:15 PM`). | Revisión de pantallas + `semaphore.test.ts` |
| **REG-03** | Límite WIP & Mutex | Máximo **2 tandas activas** (`SOAKING`, `WASHING`, `DRYING`, `READY_TO_FOLD`). La lavadora está ocupada con `WASHING` o `SOAKING` en lavadora (`soakingLocation !== 'BUCKET'`). | `reconciliation.test.ts` + `wip.test.ts` |
| **REG-04** | Silla-Clóset sin Culpa | Una tanda en `READY_TO_FOLD` que supera `autoDoneDaysThreshold` (default 3 días) pasa a `DONE` como evento `SYSTEM_AUTO_DONE` sin mensajes culpabilizadores. | `reconciliation.test.ts` |
| **REG-05** | Semáforo Climático | Si hay probabilidad alta de lluvia (`rainLikely: true`), el semáforo siempre devuelve `RED` recomendando secado interior o remojo nocturno. | `semaphore.test.ts` |
| **REG-06** | Lenguaje Claro (ISO 24495-1) | Cero jerga interna visible en UI final (`TANDA #UUID`, `WIP`, `Backlog`, `DoD`, `Nagging`, `DONE`, `HOT/WARM/COLD`). *(Meta exigible desde Sprint 3.)* | Test de paridad + Playwright `innerText` |
| **REG-07** | Seguridad ECC / Secretos | Cero archivos `.env`, tokens reales o transcripciones personales (`apps orga.txt`) trackeados en Git. **Prohibido** hacer deploy público con `EXPO_PUBLIC_TURSO_AUTH_TOKEN` hasta cerrar `BL-SEC-002` en [[BACKLOG]]. | `git ls-files` + revisión `db.ts` |
| **REG-08** | Config Protection (ECC) | Prohibido desactivar `strict`, tests o pasos de CI para forzar un estado verde. | `vitest run`, `tsc --noEmit` en ambos paquetes, `expo export --platform web` |
| **REG-09** | Accesibilidad WCAG 2.1 AA | Contraste mínimo `4.5:1`, hitboxes `>= 48×48px`, `accessibilityLabel`/`accessibilityRole` en todo control y soporte `prefers-reduced-motion`. *(Meta exigible desde Sprint 2–4.)* | `audit-design-system.mjs` + Playwright Axe |

---

## 2. Puertas de Verificación Obligatorias (Antes de Cerrar un Sprint)

```powershell
# 1. Tests unitarios de dominio
packages/washy-core/node_modules/.bin/vitest.cmd run

# 2. TypeScript estricto en ambos paquetes
packages/washy-core/node_modules/.bin/tsc.cmd --noEmit
packages/washy-ui/node_modules/.bin/tsc.cmd --noEmit

# 3. Export web de producción (paridad con CI)
packages/washy-ui/node_modules/.bin/expo.cmd export --platform web

# 4. Gobernanza OKF v0.3
node "<okf-skill>/scripts/lint-okf-backlog.mjs" "docs"
```

---

## 3. Procedimiento de Rollback (`< 10 min`)

1. **Código / UI / Reglas:** Identificar el commit o tag del sprint anterior (`git log -n 10 --oneline`) y revertir de forma no destructiva con `git revert <commit-sha>` (nunca `reset --hard` en ramas compartidas).
2. **Base de datos de desarrollo (`washytest`):** Washy separa desarrollo de producción usando la rama `washytest` de Turso. Si un cambio de seed o migración corrompe datos de prueba, restaurar el estado del branch en Turso o recrear `washytest` desde la rama limpia y ejecutar `seed.ts`.
3. **Verificación post-rollback:** Re-ejecutar las 4 puertas de la Sección 2 antes de reanudar trabajo.

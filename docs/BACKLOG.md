---
apiVersion: okf.dev/v0.3
type: project_backlog
title: "Backlog Activo — Washy OS"
description: "Cola operativa viva y planificada por ventanas de fecha para Washy (ADHD Laundry Ritual OS). Historial graduado en HISTORIAL_ENTREGAS_COMPLETADAS y contratos permanentes en MATRIZ_REGRESION_Y_ROLLBACK."
project_scope: "WASHY"
status: active
updated_at: "2026-12-29"
stale_after: "2027-01-31"
tags:
  - backlog
  - okf
  - roadmap
  - washy
---

# Backlog Activo — Washy OS

> Este documento sigue el esquema de **3 particiones OKF v0.3**:
> - **Cola activa y futura:** este archivo (`docs/BACKLOG.md`).
> - **Entregas graduadas (inmutable):** [[HISTORIAL_ENTREGAS_COMPLETADAS]].
> - **Invariantes y rollback:** [[MATRIZ_REGRESION_Y_ROLLBACK]].
>
> Contratos Tier 1 en la raíz: [PRODUCT.md](../PRODUCT.md) · [DESIGN.md](../DESIGN.md) · [AGENTS.md](../AGENTS.md) · [decisiones_diseno_ux.md](../decisiones_diseno_ux.md).

---

## Sección A · En Proceso (`state: in_progress`)

_Sin ítems bloqueantes en proceso (Sprint 4 `BL-QA-001` y pulido `BL-UX-003` graduados el 2026-12-29). Siguiente prioridad sugerida: activar Google OAuth y desplegar `washy-api` en Railway (`washy.juanpagilg.site`), o avanzar con `BL-NAT-001`._

---

## Sección B · Backlog Planificado por Ventana (`state: pending | blocked`)

### Ventana Q1 2027 (Portabilidad Nativa)

#### `BL-NAT-001` — Portabilidad nativa Android/iOS (`lucide-react-native` + `SafeAreaProvider`)
- **Estado:** `PENDIENTE`
- **Ventana objetivo:** `2027-02-01 .. 2027-03-15`
- **Dependencias:** `BL-QA-001`
- **Módulos:** `packages/washy-ui/package.json`, `packages/washy-ui/app/_layout.tsx`, `packages/washy-ui/src/components/ui/`
- **Criterios de aceptación:**
  - Reemplazar `lucide-react` (Web DOM SVG) por `lucide-react-native` + `react-native-svg`.
  - Instalar `react-native-safe-area-context` y envolver `RootLayout` en `SafeAreaProvider`.
  - Añadir selector de fecha/hora nativo en modal de agenda para iOS/Android.
  - Validar compilación en dispositivo/emulador Android o iOS (TalkBack / VoiceOver).

### Ventana Q2 2027 (Evolutivos Fase 5)

#### `BL-OPS-001` — Tareas en segundo plano nativas (`expo-task-manager`)
- **Estado:** `PENDIENTE`
- **Ventana objetivo:** `2027-04-01 .. 2027-04-30`
- **Dependencias:** `BL-NAT-001`
- **Módulos:** `packages/washy-ui/src/shared/hooks/useReconciliation.ts`
- **Criterios de aceptación:**
  - Ejecución pasiva confiable en Android/iOS cuando la app está suspendida usando `notificationLogs` como cola de mensajes.

#### `BL-CTX-001` — Motor predictivo y sincronización bidireccional con Google Calendar
- **Estado:** `PENDIENTE`
- **Ventana objetivo:** `2027-05-01 .. 2027-05-31`
- **Dependencias:** Ninguna (infraestructura PostgreSQL + Google OAuth activa)
- **Módulos:** `packages/washy-core/src/db/schema.ts`, `packages/washy-api/src/`, `packages/washy-ui/app/(tabs)/index.tsx`, `packages/washy-ui/app/settings.tsx`
- **Criterios de aceptación:**
  - Bloqueo proactivo del semáforo cuando una tanda terminaría durante una junta de Google Calendar (mismo patrón de integración que `CoordinaSalud`).
  - Creación/actualización de eventos de tanda y limpieza automática de eventos *zombie* al disparar `AUTO_DONE_CHAIR_BUFFER`.
  - Indicador *quiet* de salud de sincronización (`last_synced_at`, `last_error`, expiración de token) en `settings.tsx` con aviso en lenguaje claro.
  - Alimentación manual/webhook (`activityLogs`, Health Connect / Samsung Routines) para ajustar `priorityScore` sin saturar la pantalla principal.

#### `BL-MCP-001` — Servidor Sunny MCP (`/api/mcp`) para Washy
- **Estado:** `PENDIENTE`
- **Ventana objetivo:** `2027-05-01 .. 2027-05-31`
- **Dependencias:** Ninguna (API privada `washy-api` en producción)
- **Módulos:** `packages/washy-api/src/mcp/`, `packages/washy-core/src/rules/`
- **Criterios de aceptación:**
  - Endpoint HTTP MCP autenticado en `washy-api` (`/api/mcp`), siguiendo la arquitectura de `CoordinaSalud` (`sunny-mcp-service`).
  - Tools de solo lectura y mutación segura reutilizando las reglas puras de `washy-core`: consultar semáforo solar/espacios activos, listar `En espera`, agendar tanda y avanzar estado respetando WIP = 2 y mutex lavadora/cubeta.
  - Token/clave revocable dedicado en Railway (*fail-closed*) y pruebas de integración HTTP.

#### `BL-MULTI-001` — Hogar compartido (Handoff y Máquina Ocupada)
- **Estado:** `PENDIENTE`
- **Ventana objetivo:** `2027-06-01 .. 2027-06-30`
- **Dependencias:** Ninguna (`washy-app` + Google OAuth activos)
- **Módulos:** `packages/washy-core/src/db/schema.ts`, `packages/washy-ui/app/(tabs)/index.tsx`, `packages/washy-ui/app/batch/[id].tsx`
- **Criterios de aceptación:**
  - Soporte para transferir responsabilidad de una tanda (`handlerId`) y botón rápido `[Máquina ocupada por otra persona]` con temporizador pasivo.

---

## Sección C · Descartado (YAGNI) y Diferido

Límites explícitos de alcance consolidados desde [marco_ritual_ropa.md](../marco_ritual_ropa.md):

- **Gamificación tipo RPG / Habitica (descartado):** Se siente infantil y contradice el tono sobrio y sin culpa de Washy.
- **Standups diarios, story points, burndown charts y roles Scrum (descartado):** Complejidad innecesaria para una herramienta operativa personal/hogar.
- **Gestión de la conducta de terceros en casa (descartado):** Fuera del círculo de control; solo se captura el evento externo (máquina ocupada / ropa ya subida).
- **Otros rituales ejecutivos fuera de lavandería (cama, dientes, oficina) (descartado):** Dominios separados; mezclarlos sobrecarga el alcance.
- **Dependencia arquitectónica de Whering (diferido):** No existe API pública documentada; el diccionario local/propio es la fuente de verdad.
- **Rediseño completo de clóset / organización tipo Marie Kondo (diferido):** Es visión de largo plazo, nunca requisito diario.

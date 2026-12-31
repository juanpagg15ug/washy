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

_Producción (`https://washy.juanpagilg.site`, PostgreSQL privado en Railway + Google OAuth), `BL-QA-002`, **`BL-NUDGE-001`** (**Tus dispositivos**), **`BL-CTX-001`** (**Google Calendar**), **`BL-PWA-001`** (**Open-Meteo** + caché offline PWA) y **`BL-MCP-001`** (**Sunny MCP** `/api/mcp`) ya están completados. Siguiente prioridad: **`BL-NUDGE-002`** (canal de respaldo Telegram/`ntfy`)._

---

## Sección B · Backlog Planificado por Ventana (`state: pending | blocked`)

### Ventana Enero 2027 (Canales de Respaldo)

#### `BL-NUDGE-002` — Canal de respaldo anti-olvido con botones interactivos (`Telegram Bot` / `ntfy`)
- **Estado:** `PENDIENTE`
- **Ventana objetivo:** `2027-01-21 .. 2027-01-31`
- **Dependencias:** `BL-NUDGE-001` · Referencia: [[adr_arquitectura_dispositivos]]
- **Módulos:** `packages/washy-api/src/notifications/`, `packages/washy-ui/app/settings.tsx`, `packages/washy-ui/nudge_strategy.md`
- **Criterios de aceptación:**
  - Adaptador ligero con `fetch()` nativo (cero SaaS externo) configurable desde Ajustes para **Telegram Bot API** (botones inline `[Ya colgué]`, `[Se nubló +2h]`, `[Enjuague 15m]`) o **`ntfy`** (prioridad `urgent` con acciones HTTP en Android para perfil `Firme` usando topic privado/token).
  - Nudges opcionales y apagables de **reenganche sin culpa** (ej. > X días sin lavar) y **ventana solar útil** cuando haya tandas `En espera` en `BACKLOG`.
  - Secretos (`TELEGRAM_BOT_TOKEN`, `NTFY_TOKEN`) únicamente en Railway, nunca en cliente.

### Ventana Febrero–Marzo 2027 (Integraciones Ecosistema y Portabilidad Nativa)

#### `BL-CTX-001` — Contexto externo opcional (Health Connect / Samsung Routines)
- **Estado:** `PENDIENTE` (Google Calendar completo — escritura, `#` Sunsama, `calendarId`, `freeBusy`, limpieza *zombie* y aviso *quiet* en Inicio — entregado el `2026-12-29`)
- **Ventana objetivo:** `2027-01-10 .. 2027-02-10`
- **Dependencias:** `BL-NUDGE-001` · Referencia: [[adr_arquitectura_dispositivos]]
- **Módulos:** `packages/washy-core/src/db/schema.ts`, `packages/washy-api/src/`
- **Criterios de aceptación:**
  - Alimentación manual/webhook (`activityLogs`, Health Connect / Samsung Routines) para ajustar `priorityScore` sin saturar la pantalla principal.

#### `BL-NAT-001` — Portabilidad nativa Android/iOS (`lucide-react-native` + `SafeAreaProvider`)
- **Estado:** `PENDIENTE`
- **Ventana objetivo:** `2027-03-01 .. 2027-03-31`
- **Dependencias:** `BL-NUDGE-001` · Referencia: [[adr_arquitectura_dispositivos]] (validar primero notificaciones y nudges en PWA antes de cambiar a nativo)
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

#### `BL-MULTI-001` — Hogar compartido (Handoff y Máquina Ocupada)
- **Estado:** `PENDIENTE`
- **Ventana objetivo:** `2027-05-01 .. 2027-05-31`
- **Dependencias:** `BL-NUDGE-001` · Referencia: [[adr_arquitectura_dispositivos]]
- **Módulos:** `packages/washy-core/src/db/schema.ts`, `packages/washy-ui/app/(tabs)/index.tsx`, `packages/washy-ui/app/batch/[id].tsx`
- **Criterios de aceptación:**
  - Soporte para transferir responsabilidad de una tanda (`handlerId`) y botón rápido `[Máquina ocupada por otra persona]` con temporizador pasivo.

#### `BL-DRYER-001` — Soporte opcional para secadora (rama alternativa al tendedero)
- **Estado:** `PENDIENTE`
- **Ventana objetivo:** `2027-06-01 .. 2027-06-30`
- **Dependencias:** Ninguna (el *happy path* actual asume secado al sol/tendedero sin complejidad extra)
- **Módulos:** `packages/washy-core/src/rules/reconciliation.ts`, `packages/washy-ui/src/features/ritual/RitualStepViews.tsx`, `packages/washy-ui/app/(tabs)/index.tsx`
- **Criterios de aceptación:**
  - Preferencia opcional en Ajustes (`hasDryer: boolean`, default `false`) para no mostrar preguntas ni controles de secadora a quien solo usa tendedero.
  - Cuando esté activa, añadir ubicación `DRYER` como alternativa a `CLOTHESLINE` con su propio reloj absoluto y liberación de lavadora al transferir.
  - Mantener el *happy path* de tendedero intacto y sin ramas innecesarias.

#### `BL-MACHINE-001` — Perfiles de lavadora opcionales (ej. lavadora propia vs. otra)
- **Estado:** `PENDIENTE`
- **Ventana objetivo:** `2027-06-01 .. 2027-06-30`
- **Dependencias:** Ninguna (`estimateWashDurationMins` en `washy-core` ya filtra por `machineId`, usando `'default'` sin añadir fricción al *happy path*)
- **Módulos:** `packages/washy-ui/app/settings.tsx`, `packages/washy-ui/app/batch/[id].tsx`, `packages/washy-core/src/rules/throughputStats.ts`
- **Criterios de aceptación:**
  - Permitir registrar opcionalmente más de una lavadora (ej. *"Lavadora propia (vieja)"* y *"Lavadora de mi hermano (nueva)"*) sin mostrar selector si solo existe 1.
  - Cada máquina conserva su propio histórico P75 sin contaminar la estimación de las demás.

---

## Sección C · Descartado (YAGNI) y Diferido

Límites explícitos de alcance consolidados desde [marco_ritual_ropa.md](../marco_ritual_ropa.md) y decisiones de infraestructura:

- **SaaS externos de push o stacks pesados (`OneSignal`, `Novu` con Redis/Mongo, `Firebase FCM` para web) (descartado):** Propensos a límites/pagos o a exigir múltiples servicios en Railway. Se priorizan estándares abiertos y gratuitos (`web-push` VAPID, `Telegram Bot`/`ntfy` opcional, `pg-boss` opcional sobre el mismo PostgreSQL).
- **Gamificación tipo RPG / Habitica (descartado):** Se siente infantil y contradice el tono sobrio y sin culpa de Washy.
- **Standups diarios, story points, burndown charts y roles Scrum (descartado):** Complejidad innecesaria para una herramienta operativa personal/hogar.
- **Gestión de la conducta de terceros en casa (descartado):** Fuera del círculo de control; solo se captura el evento externo (máquina ocupada / ropa ya subida).
- **Otros rituales ejecutivos fuera de lavandería (cama, dientes, oficina) (descartado):** Dominios separados; mezclarlos sobrecarga el alcance.
- **Dependencia arquitectónica de Whering (diferido):** No existe API pública documentada; el diccionario local/propio es la fuente de verdad.
- **Rediseño completo de clóset / organización tipo Marie Kondo (diferido):** Es visión de largo plazo, nunca requisito diario.

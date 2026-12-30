---
apiVersion: okf.dev/v0.3
type: adr
title: "ADR — Arquitectura Ligera de Dispositivos y Canales de Entrega"
description: "Decisión propuesta para desacoplar identidad de dispositivo, preferencias de notificación y canales de entrega (Web Push, nativo, Telegram/ntfy) sin sobre-ingeniería."
project_scope: "WASHY"
status: proposed
updated_at: "2026-12-30"
tags:
  - adr
  - dispositivos
  - notificaciones
  - washy
---

# ADR — Arquitectura Ligera de Dispositivos y Canales de Entrega

- **Estado:** `PROPUESTO` (pendiente de lectura y aprobación antes de implementar)
- **Fecha:** `2026-12-30`
- **Relacionado con:** `BL-NUDGE-002` (Telegram / `ntfy`), `BL-NAT-001` (nativo Android/iOS), `BL-MULTI-001` (hogar compartido) en [BACKLOG.md](BACKLOG.md)

---

## 1. Contexto y problema actual

Hoy en Washy un "dispositivo" equivale a una fila en `push_subscriptions` ([schema.ts](../packages/washy-core/src/db/schema.ts#L130-L141)), lo que genera 5 limitaciones:

1. **Identidad frágil:** si el navegador rota el `endpoint`, se limpia caché o se reinstala la PWA, el mismo teléfono se duplica o desaparece.
2. **Broadcast ciego:** `dispatchPushToUser()` envía el mismo payload (incluyendo botones `actions`) a todos los equipos activos, sin distinguir móvil vs. escritorio ni limitaciones de iOS Safari PWA.
3. **Sin abstracción de canales:** Web Push (`VAPID`) está acoplado directamente a `runReconciliationPass()`.
4. **Fallas silenciosas:** si el SO bloquea notificaciones por batería/permiso sin devolver `404/410`, el equipo sigue figurando como activo en **Tus dispositivos**.
5. **Solo `ownerId`:** no contempla `batch.handlerId` para entregas en hogar compartido (`BL-MULTI-001`).

---

## 2. Decisión propuesta (simple y evolutiva)

```mermaid
flowchart LR
    R["Reconciliación<br/>(washy-core)"] --> E["Evento de Alerta<br/>(batchId, severity, location, recipientUserId)"]
    E --> D["Router de Entrega<br/>(cooldown + dedup + handlerId)"]
    D --> C1["Web Push (VAPID)"]
    D --> C2["Nativo (APNs/FCM · BL-NAT-001)"]
    D --> C3["Respaldo (Telegram/ntfy · BL-NUDGE-002)"]
    C1 & C2 & C3 --> L["Salud por dispositivo<br/>(lastErrorCode, consecutiveFailures, lastSeenAt)"]
```

### Fases incrementales (sin big-bang)

| Fase | Cambio mínimo | Valor |
|---|---|---|
| **1. Visibilidad y salud** | Agregar `lastSeenAt`, `lastErrorCode` y `consecutiveFailures` a `push_subscriptions` (o tabla `notification_deliveries`) | Detectar en **Tus dispositivos** equipos "muertos silenciosos" (*"Activo hoy"* · *"Requiere reactivar"*) |
| **2. Identidad y filtro por equipo** | `deviceId` estable por cliente + `minSeverity` (`INFO \| WARNING \| CRITICAL`) + `role` (`primary_mobile \| desktop \| quiet`) + `capabilities.actions` | Evita duplicados al rotar `endpoint`, silencia ruido en laptop y degrada payload limpiamente en iOS |
| **3. Router multi-canal** | Interfaz `DeliveryChannel` para Web Push, Telegram/`ntfy` (`BL-NUDGE-002`) y nativo (`BL-NAT-001`) | Escalado automático a respaldo cuando falla el push principal en alertas `CRITICAL` |
| **4. Hogar compartido** | `recipientUserId = batch.handlerId ?? batch.ownerId ?? fallbackUserId` | Las alertas siguen a quien tiene la tanda en mano |

---

## 3. Qué NO se hace ahora (YAGNI)

- No se introducen colas externas (Redis, RabbitMQ, Novu, OneSignal).
- No se implementan cambios de esquema hasta aprobar este ADR.
- No se añade complejidad de presencia en tiempo real por WebSockets.

---

## 4. Consecuencias

- **Positivas:** diagnóstico claro por dispositivo, menos fatiga de alertas repetidas en múltiples pantallas y base limpia para `BL-NUDGE-002`, `BL-NAT-001` y `BL-MULTI-001`.
- **Costos:** una migración aditiva pequeña y un campo `deviceId` persistido en cliente.

---

## 5. Preguntas para aprobar

1. ¿Empezamos por **Fase 1** (salud/errores visibles por dispositivo) o directamente **Fase 1 + 2** (`deviceId` + `minSeverity`)?
2. ¿En escritorio prefieres recibir solo `INFO`, todo igual que el móvil, o configurable por dispositivo en Ajustes?

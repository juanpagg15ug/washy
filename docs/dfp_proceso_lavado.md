---
apiVersion: okf.dev/v0.3
type: process_diagram
title: "DFP — Diagrama de Flujo de Proceso (Ingeniería de Métodos / ASME)"
description: "Cursograma analítico de material (ropa) para el flujo real implementado en Washy OS: operaciones, transportes, inspecciones, demoras y almacenamientos temporales en cajas/contenedores."
project_scope: "WASHY"
status: active
updated_at: "2026-12-30"
tags:
  - dfp
  - ingenieria-de-metodos
  - asme
  - washy
---

# DFP — Diagrama de Flujo de Proceso de Lavado (Washy OS)

> **Alcance:** *Happy path* actual con **tendedero al aire libre** (sin secadora; la variante opcional de secadora vive en [[BACKLOG]] como `BL-DRYER-001`).  
> **Símbolos ASME:** `○` Operación · `→` Transporte · `□` Inspección · `D` Demora / Espera · `▽` Almacenamiento.

---

## 1. Mapa Visual del Flujo (`happy path` + ramas de caja temporal)

```mermaid
flowchart TD
    A["▽ Ropa sucia (BACKLOG / ROOM_DIRTY)"] --> B["□ Paso 1 · Energía (TIME_CHECK)"]
    B --> C["○ Paso 2 · Preparar ambiente (ANCHOR)"]
    C --> D["□ Paso 3 · Clasificar carga (CLASSIFICATION)<br/>No inicia el reloj"]
    D --> E["→ Paso 4 · Llevar en caja a lavadora<br/>(TRANSPORT_TO_WASHER)"]
    E -->|Remojo opcional| S["D Remojo nocturno (SOAKING)<br/>WASHER o BUCKET"]
    S --> F
    E --> F["○ Paso 5 · Cargar y encender (LOAD_WASHER)<br/>Ajuste -10/+10 min · Inicia reloj aquí"]
    F --> G["D Paso 6 · Lavadora en marcha (WASHING / WASHER)<br/>Sigue lavando: +15 / +30 min"]
    G -->|Hora estimada o confirmada| H["□/D Paso 7 · Revisar y sacar (HANGING)"]
    H -->|Sigue lavando| G
    H -->|Sacar a caja| HW["→/▽ Caja húmeda (TRANSPORT_BOX_WET)<br/>Lavadora LIBRE · Mantiene alerta de humedad"]
    HW --> I
    H -->|Directo a tender| I["→/○ Tender al aire (DRYING / CLOTHESLINE)"]
    I -->|Se nubló| I
    I -->|Descolgar en caja abajo| ID["→/▽ Caja seca (TRANSPORT_BOX_DRY)<br/>Tendedero LIBRE · Pendiente subir"]
    ID -->|Subir caja al cuarto| J
    I -->|Descolgar y subir al cuarto| J["▽ Paso 8 · Ropa en cuarto (READY_TO_FOLD / ROOM_BUFFER)"]
    J --> K["○ Cierre elástico (CLOSURE)<br/>Mini / Plus / Elite"]
    K -->|Recordatorio devolver caja vacía| L["▽ Cerrada (DONE)<br/>CLOSET o ROOM_BUFFER"]
```

---

## 2. Cursograma Analítico Detallado (Material: Ropa)

| # | Actividad física | Símbolo ASME | Estado BD / Paso UI | Ubicación (`metadata.location`) | ¿Ocupa Lavadora? | ¿Ocupa Tendedero? | Notas de control |
|---|---|---|---|---|---|---|---|
| 1 | Ropa sucia esperando turno | `▽` | `BACKLOG` | `ROOM_DIRTY` | No | No | Intención sin culpa |
| 2 | Evaluar energía del día | `□` | `TIME_CHECK` (Paso 1) | `ROOM_DIRTY` | No | No | Sugiere meta de cierre (`Mini/Plus/Elite`) |
| 3 | Preparar ancla sensorial | `○` | `ANCHOR` (Paso 2) | `ROOM_DIRTY` | No | No | Audio / bebida |
| 4 | Clasificar por tipo/peso | `□` | `CLASSIFICATION` (Paso 3) | `ROOM_DIRTY` | No | No | **No inicia reloj** |
| 5 | **Llevar carga en caja a lavadora** | **`→`** | `TRANSPORT_TO_WASHER` (Paso 4) | `ROOM_DIRTY` | No | No | Permite diferir o ir a remojo |
| 5b | *Rama:* Remojo nocturno | `D` | `SOAKING` | `WASHER` \| `BUCKET` | Solo si `WASHER` | No | En cubeta deja la lavadora libre |
| 6 | **Cargar lavadora y encender** | **`○`** | `LOAD_WASHER` (Paso 5) | `WASHER` | No aún | No | Ajuste `-10/+10 min`; **solo aquí inicia el reloj** |
| 7 | Lavado en máquina | `D` | `WASHING` (Paso 6) | `WASHER` | **Sí** | No | Extensible (`+15 / +30 min`) |
| 8 | Verificar término / sacar ropa | `□` / `D` | `HANGING` (Paso 7) | `WASHER` | **Sí** | No | Si sigue lavando → regresa a Paso 6; rescate 15m solo si `≥ 3 h` en tambor |
| 8b | *Rama:* **Sacar a caja húmeda** | **`→` / `▽`** | `WASHING` (`HANGING`) | `TRANSPORT_BOX_WET` | **No (libre)** | No | Mantiene alerta de humedad desde `removedFromWasherAt` |
| 9 | Sacudir, voltear y colgar | `→` / `○` | `DRYING` (Paso 8) | `CLOTHESLINE` | No | **Sí** | Libera tambor/caja húmeda |
| 10 | Secado al sol / viento | `D` | `DRYING` (Paso 8) | `CLOTHESLINE` | No | **Sí** | Extensible `+2 h` por nubosidad/lluvia |
| 10b | *Rama:* **Descolgar en caja seca** | **`→` / `▽`** | `DRYING` | `TRANSPORT_BOX_DRY` | No | **No (libre)** | Separa *descolgar* de *subir al cuarto* |
| 11 | Subir caja / ropa al cuarto | `→` | `READY_TO_FOLD` | `ROOM_BUFFER` | No | No | Tendedero garantizado libre |
| 12 | Doblar (`Mini` / `Plus` / `Elite`) | `○` | `CLOSURE` | `ROOM_BUFFER` | No | No | Si `cameFromTransportBox`: aviso de devolver caja vacía |
| 13 | Almacenamiento final / consumo | `▽` | `DONE` | `CLOSET` \| `ROOM_BUFFER` | No | No | Auto-archivo sin culpa tras `autoDoneDaysThreshold` (3 días) |

---

## 3. Resumen ASME (Happy Path vs. Con Ramas de Caja)

| Símbolo | Significado | Happy path base | Con ramas de caja / remojo |
|---|---|---:|---:|
| `○` | Operación | 4 | 4 |
| `→` | Transporte | 3 | 5 |
| `□` | Inspección | 3 | 3 |
| `D` | Demora / Espera controlada | 2 | 4 |
| `▽` | Almacenamiento / Buffer | 3 | 5 |

---

## 4. Referencias de Implementación
- Reglas puras y ocupación real: [reconciliation.ts](../packages/washy-core/src/rules/reconciliation.ts)
- Tests TDD: [reconciliation.test.ts](../packages/washy-core/src/rules/reconciliation.test.ts), [uiContract.test.ts](../packages/washy-core/src/rules/uiContract.test.ts)
- Vistas multipaso: [RitualStepViews.tsx](../packages/washy-ui/src/features/ritual/RitualStepViews.tsx), [batch/[id].tsx](../packages/washy-ui/app/batch/%5Bid%5D.tsx)
- Tarjetas honestas en Inicio: [index.tsx](../packages/washy-ui/app/(tabs)/index.tsx)
- Backlog de secadora opcional: `BL-DRYER-001` en [BACKLOG.md](BACKLOG.md)

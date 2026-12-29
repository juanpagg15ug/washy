---
name: "Washy OS"
platform: "web-mobile-adaptive"
audience: "Personas con TDAH y adultos neurodivergentes que buscan sostener el ritual de lavandería sin culpa ni parálisis ejecutiva"
status: "active"
updated_at: "2026-12-29"
---

# Washy OS — Product Truth (`PRODUCT.md`)

## 1. Core Purpose & Operational Problem Solved
Washy es una **prótesis externa de función ejecutiva** para lavar ropa sin culpa ni sobrecarga cognitiva. No es una lista de pendientes ni un juego de rachas: guía a la persona por un embudo físico de dos ciclos simétricos (*lavado → colgar* y *secado → recoger/doblar*), previniendo fugas críticas (ropa olvidada húmeda en el tambor, colapso por intentar lavar demasiado y abandono por perfeccionismo).

## 2. Surface Families & Cognitive Priorities
- **Archetype:** `Operate / System 1` (`< 3–5 s` para decidir y actuar).
- **Plataforma inicial:** Web / PWA primero (`lucide-react`, tokens numéricos dp listos para futura migración nativa en `BL-NAT-001`).
- **Doble tema por escena real:** *Patio Soleado* (claro cálido para sol directo) y *Tarde Tranquila* (oscuro cálido de baja estimulación).
- **Surface Dials (`Taste`):**
  - `DESIGN_VARIANCE`: **2 / 10** (máxima previsibilidad espacial).
  - `MOTION_INTENSITY`: **1–2 / 10** (cero parallax decorativo; respeto estricto a `prefers-reduced-motion`).
  - `VISUAL_DENSITY`: **3–4 / 10** (*Single Screen Focus*: una sola pregunta cognitiva por paso).
- **Primary Workhorse Surfaces:**
  - Dashboard (`/`): semáforo solar/lluvia + tandas activas (máx. 2) + captura rápida de intención.
  - Ritual paso a paso (`/batch/[id]`): *Energía → Ancla sensorial → Clasificación → Remojo (opcional) → Lavado → Colgar → Secado → Cierre elástico*.
- **Reference & Support Surfaces:**
  - Inventario / Diccionario de telas (`/dictionary`): búsqueda tolerante a acentos y sinónimos LATAM con *Opción segura*.
  - Ajustes (`/settings`): perfil de insistencia (*Suave / Equilibrado / Firme*), tolerancia silla-clóset y duración por defecto.

## 3. Non-Negotiable Domain, Language & Privacy Constraints
- **Límite de carga (WIP = 2):** máximo 2 tandas activas simultáneas (1 en lavadora/remojo-en-lavadora + 1 en tendedero/cuarto).
- **Simetría anti-avoidance:** nunca saltar de `WASHING` directo a `READY_TO_FOLD` sin acción humana explícita de colgar (`HANGING -> DRYING`).
- **Cero matemáticas de ansiedad:** mostrar horas absolutas de reloj (*"Termina ~4:15 PM"*), no cuentas regresivas frenéticas.
- **Elastic Habits sin culpa:** `Mini`, `Plus` y `Elite` cierran el ciclo al 100%; umbral de 3 días (`autoDoneDaysThreshold`) para auto-archivar la pila de la silla.
- **Backlog invisible en encabezado:** no mostrar contadores de pendientes en la barra superior del Dashboard (evitar efecto Zeigarnik); solo indicarlo contextualmente en el botón de inicio si existen tandas guardadas.
- **Lenguaje claro (ISO 24495-1:2023):** prohibido exponer en la UI final términos internos como `TANDA #UUID`, `WIP`, `Backlog`, `DoD`, `Nagging`, `DONE`, `SOFT/MEDIUM/HARD`, `HOT/WARM/COLD`, `EXPRESS/DELICATE` o *"Default"* (usar **"Opción segura"**).
- **Privacidad y secretos:** prohibido versionar `.env`, tokens reales o transcripciones personales. Prohibido desplegar a producción con `EXPO_PUBLIC_TURSO_AUTH_TOKEN` expuesto en el bundle cliente (ver `BL-SEC-002` en `docs/BACKLOG.md`).

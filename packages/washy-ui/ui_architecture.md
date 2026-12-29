# Washy UI — Arquitectura Actual del Frontend (Expo Router)

> **Estado:** Actualizado el `2026-12-29` tras completar **Sprint 2 (`BL-UX-001`)**.
> Contratos visuales normativos: [DESIGN.md](../../DESIGN.md) (`v1.1.0`) · Verdad de producto: [PRODUCT.md](../../PRODUCT.md).

## 1. Estructura Real de Carpetas

```text
packages/washy-ui/
├── public/fonts/                     # Fuentes OFL autoalojadas (Plus Jakarta Sans + Atkinson Hyperlegible Next)
├── app/                              # Rutas activas (Expo Router)
│   ├── _layout.tsx                   # ThemeProvider + useReconciliation + ErrorBoundary
│   ├── (tabs)/index.tsx              # Dashboard Central
│   ├── batch/new.tsx                 # Entrada/Triage (WIP=2)
│   ├── batch/[id].tsx                # Flujo paso a paso
│   ├── dictionary.tsx                # Diccionario de telas y opción segura
│   └── settings.tsx                  # Preferencias y tema (Sistema / Claro / Oscuro)
│
└── src/
    ├── components/ui/                # Librería única Atomic Design (0 hex raw, @layer/@status)
    │   ├── index.ts
    │   ├── atoms/                    # PhysicalButton, IconButton, StatusPill, InlineNotice
    │   ├── molecules/                # PipelineStepper, SolarWindowBar, ActiveWipCard, CategoryCard
    │   ├── organisms/                # ApplianceSlotRail
    │   └── templates/                # RitualScreenShell
    └── shared/
        ├── hooks/
        │   ├── useReconciliation.ts
        │   └── useReducedMotion.ts
        ├── lib/
        │   ├── db.ts
        │   ├── weather.ts
        │   ├── id.ts
        │   └── plainLanguage.ts
        └── theme/
            ├── tokens.ts
            └── ThemeProvider.tsx
```

## 2. Principios Activos de UX (`DESIGN.md` v1.1.0)
- **Doble tema por escena real:** *Patio Soleado* (`light`) + *Tarde Tranquila* (`dark`).
- **Signature Move:** `SolarWindowBar` (*Horizonte de Secado*) + `ApplianceSlotRail` (*Lavadora | Tendedero*).
- **Backlog invisible en encabezado:** sin contadores culposos arriba; solo contextual en CTA de inicio.
- **Iconografía vectorial:** exclusivamente `lucide-react` (`strokeWidth: 1.75`), cero emojis como iconos.
- **Lenguaje claro (ISO 24495-1):** centralizado en `src/shared/lib/plainLanguage.ts`.

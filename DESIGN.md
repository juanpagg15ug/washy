---
name: "Washy OS Design System"
description: "Sistema de diseño doméstico cálido (dual light/dark), accesible (WCAG 2.1 AA + 1.4.11) y anti-AI-slop para Washy OS, calibrado a unidades numéricas React Native dp."
version: "1.1.0"
status: "stable"
updated_at: "2026-12-29"
platform: "web-pwa-first-rn-ready"
themeModes:
  - "light"
  - "dark"
colors:
  light:
    canvas: "#F6F2EA"
    surface: "#FFFDF9"
    surface-elevated: "#EDE7DC"
    ink: "#1C1915"
    muted: "#5C554C"
    border-subtle: "#DDD5C7"
    border-interactive: "#787066"
    primary: "#1C1915"
    primary-hover: "#332E27"
    on-primary: "#FAF7F0"
    accent: "#1F6E68"
    on-accent: "#FFFDF9"
    focus-ring: "#9A5B13"
    danger: "#9F2337"
    on-danger: "#FFF5F6"
    disabled-bg: "#EAE4D8"
    disabled-border: "#D2C9B9"
    disabled-ink: "#6B645B"
    overlay-scrim: "rgba(28, 25, 21, 0.56)"
    status-viable-bg: "#E3F2EC"
    status-viable-border: "#2B7A62"
    status-viable-ink: "#14493A"
    status-caution-bg: "#FCF2DB"
    status-caution-border: "#A66E12"
    status-caution-ink: "#5E3C06"
    status-alert-bg: "#FBE5E8"
    status-alert-border: "#B23648"
    status-alert-ink: "#6E1826"
  dark:
    canvas: "#161513"
    surface: "#211F1C"
    surface-elevated: "#2B2824"
    ink: "#F4F0E8"
    muted: "#B9B2A6"
    border-subtle: "#332F2A"
    border-interactive: "#736C62"
    primary: "#E8DFCF"
    primary-hover: "#D7CCB8"
    on-primary: "#161513"
    accent: "#4BA39C"
    on-accent: "#121817"
    focus-ring: "#F2C97D"
    danger: "#9F2337"
    on-danger: "#FFF5F6"
    disabled-bg: "#1D1B18"
    disabled-border: "#332F2A"
    disabled-ink: "#8C857A"
    overlay-scrim: "rgba(12, 11, 10, 0.72)"
    status-viable-bg: "#162B24"
    status-viable-border: "#3B7A63"
    status-viable-ink: "#8CE0BE"
    status-caution-bg: "#2E2412"
    status-caution-border: "#9E7324"
    status-caution-ink: "#F5CE73"
    status-alert-bg: "#36191D"
    status-alert-border: "#A84A58"
    status-alert-ink: "#F9A8B4"
typography:
  display:
    fontSize: 28
    lineHeight: 34
    fontWeight: "700"
  title:
    fontSize: 22
    lineHeight: 28
    fontWeight: "700"
  section:
    fontSize: 18
    lineHeight: 24
    fontWeight: "600"
  body:
    fontSize: 16
    lineHeight: 24
    fontWeight: "400"
  label:
    fontSize: 14
    lineHeight: 20
    fontWeight: "600"
  meta:
    fontSize: 12
    lineHeight: 17
    fontWeight: "500"
spacing:
  xs: 4
  sm: 8
  md: 12
  lg: 16
  xl: 24
  xxl: 32
  xxxl: 48
radius:
  sm: 8
  md: 12
  lg: 16
  xl: 20
  full: 9999
layout:
  topbarHeight: 64
  hitboxMin: 48
  primaryCtaMinHeight: 64
  compactCtaMinHeight: 48
  contentMaxWidth: 520
motion:
  fast: 120
  normal: 200
  reduced: 0
icon:
  library: "lucide-react"
  strokeWidth: 1.75
  sm: 16
  md: 20
  lg: 24
---

# Washy OS — Normative Design System Blueprint (`DESIGN.md` v1.1.0)

> Todos los valores métricos en el frontmatter usan **puntos numéricos (dp)** compatibles con React Native `StyleSheet` y React Native Web (nunca `rem`/`px` ni `lineHeight` relativo).

## 1. Identidad Visual, Doble Tema y *Signature Move* (`Taste`)
- **Surface Dials (`Operate / System 1`):** `DESIGN_VARIANCE: 2/10`, `MOTION_INTENSITY: 1–2/10`, `VISUAL_DENSITY: 3–4/10`.
- **Doble Tema Semántico (D2):**
  - ***Patio Soleado* (`light`):** lienzo marfil cálido (`#F6F2EA` / `#FFFDF9`) pensado para legibilidad real al sol mientras tiendes o revisas el semáforo.
  - ***Tarde Tranquila* (`dark`):** carbón cálido de baja estimulación (`#161513` / `#211F1C`) para remojo nocturno y cierre sin fatiga visual.
  - Por defecto sigue `useColorScheme()`; permite cambio manual (`Sistema / Claro / Oscuro`) persistido en `localStorage` (Web/PWA).
- **Acento Agua-Salvia (`#1F6E68` / `#4BA39C`):** reemplaza el cliché genérico `emerald-500` (`#10B981`) para que el acento de marca nunca colisione con el estado *Viable* del semáforo.
- **Signature Move de Producto (D3):**
  1. **`SolarWindowBar` (*Horizonte de Secado*):** barra espacial que muestra de un vistazo `[Ahora] ── Secado ~Xh ── [Seca ~HH:MM] ··· [Atardecer HH:MM]`.
  2. **`ApplianceSlotRail` (*2 Espacios Reales*):** panel simétrico (`Lavadora` | `Tendedero`) que refleja los 2 espacios físicos reales de la casa, reemplazando el texto opaco `WIP: 1/2` y la pila de botones primarios duplicados.

## 2. Tokens Semánticos 3-Tier, Contraste WCAG 2.1 AA y 1.4.11
- `border-subtle` se usa **solo** para divisores decorativos; todo control interactivo (input, chip, tarjeta seleccionable) usa `border-interactive` (`>= 3:1` WCAG 1.4.11).
- `focus-ring` visible (`2px`) en navegación por teclado en Web (`:focus-visible`).
- `danger` (`#9F2337` + `#FFF5F6`, `7.15:1` AAA) reservado exclusivamente para acciones destructivas (nunca para *"Mejor en otro momento"*).
- `disabled-*` explícito sin trucos de `opacity` que destruyan el contraste.
- Prohibidos literales hex `#RRGGBB` dentro de `src/components/ui/`.

## 3. Tipografía, *Tabular Nums* e Iconografía
- **Familias objetivo (autoalojadas en `public/fonts/`, cero `<link>` externos):** `Plus Jakarta Sans` (600/700) para títulos y `Atkinson Hyperlegible Next` (400/600/700) para cuerpo, controles y lectura neurodivergente. Fallback limpio al sistema nativo si los `.woff2` no están presentes.
- **Números tabulares (`fontVariant: ['tabular-nums']`):** obligatorio en horas absolutas, duraciones y pasos.
- **Iconografía (D3):** exclusivamente `lucide-react` (`strokeWidth: 1.75`, tamaños `16 / 20 / 24`). **Cero emojis como iconos de UI** ni en cadenas de `washy-core/src/rules/semaphore.ts`.

## 4. Arquitectura Modular (Brad Frost Cap. 2 & Cap. 5)
Ubicación única: `packages/washy-ui/src/components/ui/` (se retira `src/shared/ui/` para evitar árboles duplicados).
- **`atoms/`:** `PhysicalButton` (`primary | secondary | ghost | danger`, `default | compact`), `IconButton` (`>= 48×48`), `StatusPill` (*Quiet-by-Default*), `InlineNotice` (`accessibilityLiveRegion="polite"`, `retryLabel`/`onRetry` para fallos de red/Turso).
- **`molecules/`:** `PipelineStepper`, `SolarWindowBar`, `ActiveWipCard`, `CategoryCard`.
- **`organisms/`:** `ApplianceSlotRail`.
- **`templates/`:** `RitualScreenShell` (`maxWidth: 520`, scroll limpio, header sin `position: 'absolute'`).
- Todo archivo `.tsx` declara JSDoc `@layer` (`Atom | Molecule | Organism | Template`) y `@status` (`stable | experimental | deprecated`).
- Paridad automatizada: `packages/washy-core/src/rules/designSystemParity.test.ts` verifica hex `DESIGN.md ↔ tokens.ts`, etiquetas `@layer`/`@status` y `0` hex raw en `src/components/ui/`.

## 5. Ergonomía Cognitiva, TDAH y Lenguaje Claro (ISO 24495-1:2023)
- **Von Restorff:** máximo **1 CTA `primary` relleno** por pantalla o región.
- **Fitts:** todo botón o chip interactivo mide `>= 48×48` dp (`>= 64` dp para CTAs principales).
- **Backlog Invisible (D4):** el encabezado del Dashboard no muestra contador de pendientes (cero efecto Zeigarnik); solo aparece contextualmente en el botón de inicio si existen intenciones guardadas.
- **Honestidad conductual (D5):** `Baja/Media/Alta` (`TIME_CHECK`) y `Mini/Plus/Elite` (`CLOSURE`) tienen igual peso visual; las salidas sin culpa usan variante `ghost`; *"por colgar"* persiste en `batch.metadata` (`machineFinishedAt` + `needsHangingAlert`) y activa rescate SOS 15m tras >3h húmeda.
- **Cero `window.alert()`:** todo aviso o error usa `InlineNotice`.
- **Lenguaje claro:** prohibido mostrar `TANDA #UUID`, `WIP`, `Backlog`, `DoD`, `Nagging`, `DONE`, `SOFT/MEDIUM/HARD`, `HOT/WARM/COLD`, `EXPRESS/DELICATE` o *"Default"* (usar **"Opción segura"**).

## 6. Superficies Web, Movimiento Reducido y Verificación
- **Web surfaces (`ThemeProvider`):** `color-scheme`, `::selection`, `caret-color`, `:focus-visible` y scrollbars estilizados desde tokens semánticos.
- **Movimiento:** `useReducedMotion()` escucha `AccessibilityInfo.isReduceMotionEnabled` y `prefers-reduced-motion: reduce`, colapsando duraciones a `0 ms`.
- **Auditoría:** `audit-design-system.mjs` + Playwright / `@axe-core/playwright` (`390×844`, `768×1024`, `1440×900`, `reducedMotion: 'reduce'`). Portabilidad nativa Android/iOS (`lucide-react-native`, `react-native-svg`, `SafeAreaProvider`, date picker nativo) rastreada en `BL-NAT-001`.

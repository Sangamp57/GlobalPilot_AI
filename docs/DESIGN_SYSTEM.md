# GlobalPilot AI — Frontend Design System

This document describes the visual language and the reusable implementation pieces of the GlobalPilot AI frontend (`frontend/`). It is the reference for adding pages or components that feel native to the product.

---

## 1. Design principles

1. **Trustworthy by default.** This is a decision-support tool built on public trade statistics. Numbers get tabular figures, charts have muted axes and clear tooltips, and every analytical view exposes sources, assumptions, and disclaimers instead of hiding them.
2. **Calm, dense, readable.** A light blue-grey canvas, white cards, and a deep navy/blue brand palette keep attention on the data. Information density is high but controlled with consistent spacing and type hierarchy.
3. **Bilingual & themeable from the ground up.** Every string goes through the typed dictionary; every color in components *and charts* is theme-aware. Nothing is hardcoded to light mode.
4. **States are first-class.** Every data view implements loading (skeletons), empty, and error-with-retry states — never a blank panel.
5. **No invented data.** Demo records are badged `Demo sample`; AI-assisted output is badged `LLM enhanced` vs. `Offline deterministic`.
6. **Motion is subtle.** Short fade/slide utilities and hover transitions; all animation is disabled under `prefers-reduced-motion`.

---

## 2. Brand & color system

The palette is defined once as CSS custom properties in `src/app/globals.css` and exposed to Tailwind v4 through `@theme inline`. Components consume semantic tokens (`bg-surface`, `text-fg-2`, `border-border`, `bg-primary-soft`, …) — never raw hex values, except in chart configs which use the token object from `useChartTokens()`.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | `#f2f5fa` | `#060b15` | App canvas |
| `--surface` | `#ffffff` | `#0c1526` | Cards, inputs, modals |
| `--surface-2` | `#f7f9fc` | `#111c31` | Nested panels, table headers, subtle fills |
| `--surface-3` | `#edf1f7` | `#17243d` | Skeletons, chips, hover fills |
| `--border` | `#e1e7f0` | `#1d2b46` | Default hairline borders |
| `--border-strong` | `#c8d3e2` | `#2b3d60` | Hover borders, chart axes |
| `--fg` | `#0a1628` | `#e9eff9` | Primary text |
| `--fg-2` | `#2f3f57` | `#c2cfe3` | Secondary text / body copy |
| `--muted` | `#64748b` | `#8798b5` | Labels, hints, metadata |
| `--primary` | `#1d4ed8` | `#5583fb` | Primary actions, links, focus, active nav |
| `--primary-hover` | `#1a43b8` | `#6d96ff` | Hover state |
| `--primary-soft` | `#e7eeff` | `rgba(85,131,251,.15)` | Selected rows, soft badges, icon wells |
| `--accent` | `#0f8f83` | `#2dcfbd` | Positive deltas, secondary highlight, teal charts |
| `--accent-soft` | `#d8f3ef` | `rgba(45,207,189,.13)` | Soft teal fills |
| `--warn` / `--warn-soft` | `#b45309` / `#fdf0d3` | `#f5b544` / `rgba(245,181,68,.13)` | Warnings, demo-data notices, limitations |
| `--danger` / `--danger-soft` | `#c81e1e` / `#fde4e4` | `#f47474` / `rgba(244,116,116,.13)` | Errors, destructive actions, negative values |
| `--success` / `--success-soft` | `#157f3c` / `#dcf5e5` | `#4cd683` / `rgba(76,214,131,.13)` | Success notices, positive profit |
| `--violet` / `--violet-soft` | `#6d28d9` / `#ece5fd` | `#ab8dfb` / `rgba(171,141,251,.14)` | Admin / LLM badges, premium tier |
| `--navy` / `--navy-2` | `#081428` / `#0e1f3d` | same | Landing hero, dark brand surfaces |
| `--ring` | `rgba(29,78,216,.35)` | `rgba(109,150,255,.45)` | Focus rings |

Shadows: `--shadow-card` for resting cards, `--shadow-pop` for popovers/modals. A subtle `bg-grid` utility draws the 44 px blueprint grid used on the landing page and auth shells.

### Chart palette

`chartTokens(dark)` in `src/components/charts/EChart.tsx` mirrors these values for ECharts. The categorical palette has 8 hues: light `#1d4ed8, #0f8f83, #d97706, #7c3aed, #e11d48, #0284c7, #65a30d, #db2777`; dark `#6d96ff, #2dcfbd, #f5b544, #ab8dfb, #fb7185, #38bdf8, #a3e635, #f472b6`. The map uses a low→mid→high ramp (`mapLow`, `mapMid`, `mapHigh`) with `mapEmpty` for missing values; positive/negative series use `pos`/`neg`.

---

## 3. Typography

- **Font stack**: system UI stack (`ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, … "PingFang SC", "Microsoft YaHei", "Noto Sans SC"`), with a system monospace stack for codes, keys, and IDs. No web-font downloads (fast first paint, works offline, good CJK rendering).
- **Scale**
  - Page title: `text-2xl sm:text-[28px] font-semibold tracking-tight` with a muted `text-sm leading-6` subtitle.
  - Card title: `15–16px font-semibold tracking-tight`; card subtitle `12–12.5px text-muted`.
  - Body: `text-sm` (14px) / `text-[13px] leading-6`.
  - Labels & table headers: `11–12px`, often `font-semibold tracking-wide uppercase text-muted`.
  - Micro text: `text-[11px]`/`text-[11.5px]` for metadata, badges, chart labels.
- **Numbers**: apply the `.tnum` utility (`font-variant-numeric: tabular-nums`) to numeric table cells, KPI values, and chart-aligned figures.
- **Localization**: `pickName(locale, name_en, name_zh)` selects bilingual entity names; `fmtMoney`, `fmtNumber`, `fmtDate`, `fmtDateTime` use `Intl` with the active locale.

---

## 4. Layout & navigation

- **App shell** (`src/components/shell/AppShell.tsx`) is used by every page inside the `(app)` route group: a fixed 264 px sidebar on `lg+`, a sticky 64 px top bar, and a centered content column with `px-4 sm:px-6 lg:px-8 py-6` padding and `max-w-[1440px]`.
- **Sidebar groups**: *Intelligence* (Dashboard, Products, Markets, Forecast), *Strategy* (Competitors, Suppliers, Profitability, Marketing Studio, Assistant), *Workspace* (Reports, Profile, Admin). Items locked behind authentication display a lock icon and route to `/login?next=…`.
- **Mobile**: below `lg`, the sidebar becomes a left slide-over drawer with backdrop, close button, and `Escape` support; it closes on route change. Top bar keeps menu button, title, language, theme, and account controls.
- **Public pages** (landing, login, register) sit outside the shell; auth pages share `AuthShell` (split layout with brand panel on large screens).
- **Responsive grids**: KPI rows `grid gap-4 sm:grid-cols-2 xl:grid-cols-4`; analysis workspaces `xl:grid-cols-[minmax(0,390px)_minmax(0,1fr)]`; tables always inside `TableWrap` for horizontal scrolling.

Radii & spacing: cards use `rounded-2xl` (via `Card`), nested panels and inputs `rounded-lg`/`rounded-xl`, badges `rounded-full` or `rounded-md`; vertical rhythm inside cards is `space-y-4`/`space-y-5`, page sections `space-y-5`.

---

## 5. Component library (`src/components/ui.tsx`)

All primitives are typed, forward `className`, and accept standard HTML attributes where sensible.

| Component | Notes |
| --- | --- |
| `Button`, `buttonClass` | Variants `primary`, `secondary`, `ghost`, `danger`, `dangerGhost`, `accent`; sizes `sm`, `md`, `lg`, `icon`; `loading` shows a spinner and disables; `buttonClass` styles `Link`/`a` consistently. |
| `Card`, `CardHeader`, `PageHeader` | Surface container with border, radius, and card shadow; header supports icon, title, subtitle, and an action slot. |
| `StatCard` | KPI tile with label, value, hint, icon, and tone (`blue`, `teal`, `amber`, `violet`, `neutral`, `green`, `red`). |
| `Badge`, `GradeBadge` | Pill labels with optional dot; tones `neutral`, `blue`, `teal`, `amber`, `red`, `green`, `violet`, `navy`. `GradeBadge` maps A/B/C/D to green/blue/amber/red. |
| `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `Toggle`, `Slider`, `inputClass` | Form controls with labels, required markers, hints, error text, and `aria-invalid` wiring. |
| `Spinner`, `Skeleton`, `LoadingBlock` | Loading affordances; `.skeleton` uses a shimmer animation. |
| `Alert`, `InlineError`, `ErrorState`, `EmptyState` | Feedback: `Alert` tones `info`, `success`, `warn`, `danger` with optional action; `ErrorState` shows the API message and a Retry button; `EmptyState` shows icon/title/description. |
| `TableWrap`, `Th`, `Td` | Horizontally scrollable table with sticky-style header styling and alignment props. |
| `Modal`, `ConfirmDialog` | Accessible overlays with backdrop, Escape/close handling, title, footer actions, and busy state. |
| `Tabs` | Controlled tab bar with icons and optional counts. |
| `CopyButton`, `Collapsible`, `ScoreBar`, `Menu`, `MenuItem`, `SourceList` | Clipboard feedback, expandable methodology sections, 0–100 score bars, dropdown menus, and a unified list of data sources (`SourceRef`) with name, url, license, and detail. |

---

## 6. Charts

Charts are built with **Apache ECharts** loaded lazily (`loadEcharts()`), so they never block the initial page load.

- **`EChart`** (`src/components/charts/EChart.tsx`) — thin wrapper that initializes a chart, attaches a `ResizeObserver`, disposes on unmount, registers the world map on demand, and re-applies options when they change. Consumers only pass an `EChartsOption` built from `useChartTokens()`.
- **Option building** — keep option builders pure and memoized (`useMemo`) so chart updates are cheap and testable. Use `tooltipStyle(tokens)` and `escapeHtml()` from `EChart.tsx` for consistent, XSS-safe tooltips. Do not pass a global ECharts theme; colors are always explicit from tokens.
- **`WorldMap`** — choropleth of opportunity scores on the `gp-world` map (Natural Earth GeoJSON served from `/geo/world-countries.geojson`, with features renamed to ISO3 codes). Supports click-to-select, selected-country highlight, custom tooltip (score, imports, YoY, note), and an `onSelect` callback.
- **`ForecastChart`** — history line + forecast line with a 90% interval band, year markers, and locale-formatted USD axis. Its `buildForecastOption()` export is reused by the Reports view.
- **Report charts** — `src/components/reports/ReportView.tsx` builds the market-score bar chart, competitor positioning bars, stacked supplier score composition, and profitability cost bars from the same tokens.
- **Accessibility** — every chart wrapper carries `role="img"` and an `aria-label`; numeric data is always repeated in an adjacent table or cards.

---

## 7. State & data patterns

- **`useApi(fetcher, deps, { enabled })`** (`src/lib/hooks.ts`) runs an async request with abort-on-unmount/deps-change, exposes `{ data, error, loading, reload, setData }`, and can be deferred with `{ enabled: false }` (for auth-gated calls).
- **Mutations** are explicit handlers with local `busy`/`error`/`notice` state, disabled buttons while pending, and `flash()`-style success feedback.
- **URL state** is used for deep links: `/markets?product=`, `/forecast?product=&market=`, `/reports?open=`, `/login?next=`. Pages reading `useSearchParams()` are wrapped in `<Suspense>`.
- **Auth gating**: `AuthGate` renders a sign-in prompt while preserving the intended path; `AdminGate` additionally checks the admin role. `AuthProvider` restores the session on mount and listens for the `gp:unauthorized` event emitted by the API layer on `401` (clearing the token and redirecting to `/login`).
- **API client** (`src/lib/api.ts`): single `request<T>()` core with token injection, JSON body handling, `FormData` support, uniform `ApiError` parsing (string detail, validation issue arrays with field paths, `Retry-After` on 429), network-failure normalization, and blob downloads via `fetchBlob`/`saveBlob` for authenticated CSV/PDF files.

---

## 8. Internationalization

- One typed dictionary in `src/lib/i18n.ts`: `dict = { "key": [English, 简体中文] }`. `TKey = keyof typeof dict` makes `t("…")` compile-time checked; `translate(locale, key, vars)` interpolates `{name}` placeholders present in both languages.
- Keys are namespaced by area (`common.*`, `nav.*`, `landing.*`, `auth.*`, `dash.*`, `products.*`, `markets.*`, `forecast.*`, `profit.*`, `comp.*`, `sup.*`, `mkt.*`, `asst.*`, `report.*`, `prof.*`, `adm.*`). Add new keys before the `// [PAGE_KEYS]` marker.
- The active locale is stored in `localStorage` (`gp_locale`), applied to `<html lang>` before paint by an inline script, and persisted to the signed-in user's profile when switched.
- Content language (for marketing copy) is independent from the UI language.

---

## 9. Theming

- Theme is a `dark` class on `<html>`; preference is stored in `localStorage` (`gp_theme`) and applied pre-paint to avoid flashes. `useTheme()` exposes `theme`, `setTheme`, and `toggleTheme`.
- Tailwind v4 `@custom-variant dark (&:where(.dark, .dark *))` means `dark:` utilities work with the class strategy, but the preferred approach is semantic tokens that switch automatically.
- Charts receive the active mode through `useChartTokens()` so their text, axes, split lines, tooltips, and palettes follow light/dark automatically.

---

## 10. Motion & accessibility

- Utilities: `.animate-in`, `.animate-rise`; transitions on color/border/shadow; `prefers-reduced-motion` collapses all durations.
- Focus rings use `:focus-visible` with a 2 px primary outline and offset; interactive controls are real `<button>`/`<a>`/`<label>` elements with `aria-label`s where icon-only.
- Dialogs close on `Escape`/backdrop and set `aria-modal`; tabs and toggles expose `aria-selected`/`aria-checked`; inputs link labels via `htmlFor`/`id` and error text via `aria-invalid`.
- Color is never the only carrier of meaning: deltas include signs, statuses include text, and demo/LLM badges include labels.
- Tables use semantic `<thead>/<tbody>/<th>/<td>`; charts have text alternatives.

---

## 11. File map

```
frontend/
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx            # metadata, pre-paint theme/locale script, providers
│  │  ├─ globals.css           # Tailwind v4 import, tokens, utilities, keyframes
│  │  ├─ page.tsx              # landing page
│  │  ├─ login/, register/     # auth pages (AuthShell)
│  │  └─ (app)/                # AppShell-wrapped pages
│  │     ├─ dashboard/ products/ markets/ forecast/
│  │     ├─ competitors/ suppliers/ profitability/
│  │     ├─ marketing/ assistant/ reports/
│  │     └─ profile/ admin/
│  ├─ components/
│  │  ├─ ui.tsx                # design-system primitives
│  │  ├─ providers.tsx         # Theme, I18n, Auth providers + hooks
│  │  ├─ guards.tsx            # AuthGate, AdminGate, AuthRequired
│  │  ├─ shell/                # Logo, AppShell (sidebar, top bar, drawer)
│  │  ├─ auth/AuthShell.tsx
│  │  ├─ charts/               # EChart wrapper + tokens, WorldMap, ForecastChart
│  │  └─ reports/ReportView.tsx
│  ├─ lib/
│  │  ├─ types.ts              # TypeScript mirror of API_CONTRACT.md
│  │  ├─ api.ts                # typed API client
│  │  ├─ format.ts             # money/number/date formatters
│  │  ├─ utils.ts              # cn, clamp, num, normalizeWeights, …
│  │  ├─ hooks.ts              # useApi, useMediaQuery, useDebounced
│  │  ├─ i18n.ts               # bilingual dictionary + translate()
│  │  └─ __tests__/            # Vitest unit tests
│  └─ test/setup.ts
├─ public/geo/world-countries.geojson
├─ Dockerfile / .dockerignore / .env.example
└─ vitest.config.mts
```

---

## 12. Conventions for new work

- Add text to `i18n.ts` first; never hardcode user-visible English in components.
- Build charts from `useChartTokens()` and pure, memoized option builders; include `aria-label` and a table fallback.
- Use `useApi` for reads and explicit handlers for mutations; always render loading, empty, and error states.
- Keep feature code inside the page file unless shared by more than one page (then `src/components/…`).
- Prefer semantic tokens over raw colors; run `npm run typecheck`, `npm test`, `npm run lint`, and `npm run build` before committing.

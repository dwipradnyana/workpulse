# Claude-Style UI/UX Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild every WorkPulse screen on a shared, warm Claude-style design system with a collapsible sidebar, without changing any behavior.

**Architecture:** Design tokens (CSS variables per `data-theme`, exposed to Tailwind v4 via `@theme inline`) → small in-house UI primitives in `src/components/ui/` (Radix only for Dialog/Tooltip/DropdownMenu) → new app shell in `src/components/shell/` → each feature view rebuilt on the primitives. Old `--wp-*` variables are aliased to the new tokens during migration so untouched screens never look broken, then removed in the last task.

**Tech Stack:** React 19, TypeScript 5.8, Tailwind CSS 4.3 (`@tailwindcss/vite`), Vite 8, Tauri v2, lucide-react, Radix UI, Fontsource variable fonts, Vitest (new, for logic + style-guard tests).

**Spec:** `docs/superpowers/specs/2026-12-17-claude-style-redesign-design.md` — read it before any task; §-references below point to it.

## Global Constraints

- No behavior changes, no new features, no Rust/DB/Tauri-command changes. Every button, field and action that exists today must still exist and work (spec §2).
- No raw Tailwind palette classes (`indigo-`, `slate-`, `emerald-`, `amber-`, `red-`, `blue-`, `violet-`, `gray-`, `zinc-`) and no `var(--wp-*)` in any migrated file; colors only via tokens (spec §5.1).
- Token values exactly as the table in spec §5.1 (builder may nudge hex only for WCAG AA contrast, keeping the warm character).
- Fonts: Inter Variable (sans), Source Serif 4 Variable (serif, only page titles / Today greeting / modal titles), mono `"Cascadia Code", "JetBrains Mono", ui-monospace` (spec §5.2).
- Radius: controls 8px, cards 12px, modals 16px, pills full (spec §5.3).
- Sidebar: 260px expanded, 56px collapsed, `Ctrl+B`, persisted in `localStorage` key `wp.sidebarCollapsed`, auto-collapse below 1000px window width without overwriting the stored preference (spec §7).
- Content width: `max-w-[880px]` for History/Obsidian/Settings, `max-w-[1120px]` for Today/AI/Meetings; two→one column via container query on the content area, breakpoint 960px (spec §5.3, §9).
- UI copy stays English. No Claude/Anthropic logo, name or icon; app mark comes from `assets/icon.svg`.
- Quick Capture window size/behavior (640×148, frameless, transparent, Enter saves, Esc closes) unchanged (spec §10).
- Honor `prefers-reduced-motion` for all transitions.
- New dependencies limited to: `@fontsource-variable/inter`, `@fontsource-variable/source-serif-4`, `@radix-ui/react-dialog`, `@radix-ui/react-tooltip`, `@radix-ui/react-dropdown-menu`, `clsx`, and dev-only `vitest`.

## Review Focus

1. `Ctrl+B` pressed while typing in an input/textarea/select/contenteditable → must not toggle the sidebar (test in Task 2).
2. `localStorage` missing, throwing, or holding garbage for `wp.sidebarCollapsed` / `wp.themeEffective` → app starts with sidebar expanded and dark theme, no crash (tests in Task 2).
3. Window narrower than 1000px with stored "expanded" → shown collapsed; widening back restores expanded; toggling while narrow updates the stored preference (test in Task 2).
4. Theme `system` and the OS switches light/dark while the app is open → both windows follow; first paint uses the cached effective theme with no flash (test for `readCachedTheme` in Task 2; manual check in Task 12).
5. Quick Capture window corners stay transparent (no body background leaking around the rounded box) in both themes (CSS rule + manual check in Task 11).

## File Structure

```
src/
  index.css                      MODIFY  tokens, @theme, fonts, legacy --wp-* aliases, base styles
  lib/cn.ts                      CREATE  cn(...classes) = clsx
  lib/greeting.ts                CREATE  getGreeting(date)
  lib/sidebarPref.ts             CREATE  sidebar preference + shortcut logic (pure)
  lib/theme.ts                   MODIFY  cache effective theme, readCachedTheme
  lib/tags.ts                    MODIFY  getTagTone replaces getTagClass
  components/ui/                 CREATE  Button, IconButton, Card, PageHeader, Field, Input, Textarea,
                                         Select, Switch, SegmentedControl, Badge, Banner, Kbd, Spinner,
                                         EmptyState, Dialog, Tooltip, DropdownMenu, index.ts
  components/shell/              CREATE  Sidebar, SidebarItem, TopBar, useSidebar, AppShell
  windows/MainCockpit.tsx        MODIFY  uses AppShell
  windows/QuickCapture.tsx       MODIFY  restyle
  features/**                    MODIFY  rebuilt on primitives
  __tests__/styleGuard.test.ts   CREATE  forbids raw palette classes in migrated files
index.html                       MODIFY  pre-paint theme script, selection color
vitest.config.ts                 CREATE
package.json                     MODIFY  deps + "test": "vitest run"
```

---

### Task 1: Tooling, tokens and fonts

**Files:**
- Modify: `package.json`, `tsconfig.json`, `src/index.css`, `index.html`
- Create: `vitest.config.ts`, `src/__tests__/styleGuard.test.ts`, `src/lib/cn.ts`

**Interfaces:**
- Produces: Tailwind utilities `bg-bg bg-sidebar bg-surface bg-surface-2 bg-hover`, `border-border border-border-strong`, `text-fg text-fg-secondary text-fg-muted text-fg-subtle`, `bg-accent hover:bg-accent-hover text-accent text-accent-fg bg-accent-soft`, `text-success bg-success-soft` (same for `warning`, `danger`), `ring-ring`, `font-sans font-serif font-mono`, `rounded-control (8px) rounded-card (12px) rounded-modal (16px)`, `shadow-overlay`. `cn(...inputs: ClassValue[]): string` from `src/lib/cn.ts`. `MIGRATED_FILES: string[]` exported list in the style-guard test that later tasks append to.

- [ ] **Step 1:** `npm i @fontsource-variable/inter @fontsource-variable/source-serif-4 @radix-ui/react-dialog @radix-ui/react-tooltip @radix-ui/react-dropdown-menu clsx` and `npm i -D vitest`; add `"test": "vitest run"` script. Create `vitest.config.ts` (environment `node`, include `src/**/*.test.ts`). Add `"exclude": ["src/**/*.test.ts", "src/__tests__"]` to `tsconfig.json` so `tsc` in `npm run build` does not need Node typings for the tests.
- [ ] **Step 2: Write the style-guard test** `src/__tests__/styleGuard.test.ts`: for each path in `MIGRATED_FILES` read the file and `expect(content).not.toMatch(/\b(?:bg|text|border|ring|from|to|via|fill|stroke|outline|divide|placeholder|shadow)-(?:indigo|slate|emerald|amber|red|blue|violet|gray|zinc)-\d/)` and `expect(content).not.toContain("var(--wp-")`. Start with `MIGRATED_FILES = ["src/index.css" /* checked only for the palette regex outside the legacy-alias block */, "index.html"]` — for `index.css` strip the block between `/* legacy-aliases:start */` and `/* legacy-aliases:end */` before asserting.
- [ ] **Step 3:** Run `npm test` → FAIL on `index.html` (`selection:bg-indigo-500/30`).
- [ ] **Step 4: Rewrite `src/index.css`:** import both fontsource packages; keep `@import "tailwindcss"` and the `dark` custom variant; define raw vars (`--bg`, `--sidebar`, … per spec §5.1 table) under `:root,[data-theme="light"]` and `[data-theme="dark"]`; map them in `@theme inline` as `--color-bg: var(--bg)` etc., plus `--font-sans: "Inter Variable", "Segoe UI Variable", system-ui, sans-serif`, `--font-serif: "Source Serif 4 Variable", Georgia, serif`, `--font-mono`, `--radius-control/card/modal`, `--shadow-overlay` (light `0 8px 30px rgb(0 0 0 / .12)`, dark `.4` — via a raw var). Inside the marked legacy block alias every old `--wp-*` to the new var (`--wp-bg: var(--bg)`, `--wp-card: var(--surface)`, `--wp-surface: var(--surface-2)`, `--wp-text: var(--fg)`, `--wp-muted: var(--fg-muted)`, `--wp-subtle: var(--fg-subtle)`, etc.). Body: `font-sans`, `text-[14px] leading-[22px]`, bg/fg tokens; `::selection` uses `accent-soft`; `@media (prefers-reduced-motion: reduce)` sets transition/animation durations to `0.01ms`.
- [ ] **Step 5: `index.html`:** remove `selection:bg-indigo-500/30`; add a tiny inline script before the module script: read `localStorage.getItem("wp.themeEffective")` in try/catch, set `document.documentElement.dataset.theme` to it if `"light"`/`"dark"`, else `"dark"`.
- [ ] **Step 6: Create `src/lib/cn.ts`** exporting `cn` (wraps `clsx`).
- [ ] **Step 7:** `npm test` → PASS; `npm run build` → PASS. `npm run dev`, open `http://localhost:1420`: app renders with warm palette (old screens via aliases), Inter font loaded (DevTools computed font).
- [ ] **Step 8: Commit** `feat(ui): design tokens, fonts and test tooling`.

### Task 2: Pure logic — theme cache, sidebar preference, greeting, tag tone

**Files:**
- Create: `src/lib/sidebarPref.ts`, `src/lib/greeting.ts`, tests `src/lib/sidebarPref.test.ts`, `src/lib/greeting.test.ts`, `src/lib/theme.test.ts`, `src/lib/tags.test.ts`
- Modify: `src/lib/theme.ts`, `src/lib/tags.ts`

**Interfaces:**
- Produces:
  - `SIDEBAR_STORAGE_KEY = "wp.sidebarCollapsed"`, `SIDEBAR_AUTO_COLLAPSE_WIDTH = 1000`
  - `readSidebarPref(storage: Pick<Storage,"getItem"> | null): boolean` (stored collapsed? default `false`)
  - `writeSidebarPref(storage: Pick<Storage,"setItem"> | null, collapsed: boolean): void` (swallows errors)
  - `resolveSidebarCollapsed(pref: boolean, windowWidth: number): boolean`
  - `isSidebarToggleShortcut(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; target: { tagName?: string; isContentEditable?: boolean } | null }): boolean`
  - `getGreeting(date: Date): "Good morning" | "Good afternoon" | "Good evening"`
  - `THEME_CACHE_KEY = "wp.themeEffective"`; `readCachedTheme(storage: Pick<Storage,"getItem"> | null): "light" | "dark"`; `applyTheme(mode)` now also writes the effective theme to `localStorage` (try/catch).
  - `type TagTone = "success" | "danger" | "accent" | "neutral"`; `getTagTone(tag: string): TagTone` — `#win`→success, `#blocker`→danger, `#task`→accent, anything else→neutral (case-insensitive). `getTagClass` is removed in Task 6 once no caller remains; keep it until then.

- [ ] **Step 1: Write failing tests:**
  - `sidebarPref.test.ts`: `readSidebarPref(null) === false`; storage returning `"true"` → `true`; `"garbage"` → `false`; `getItem` that throws → `false`; `writeSidebarPref` with throwing `setItem` does not throw; `resolveSidebarCollapsed(false, 999) === true`; `resolveSidebarCollapsed(false, 1000) === false`; `resolveSidebarCollapsed(true, 1400) === true`; `isSidebarToggleShortcut` true for `{key:"b",ctrlKey:true,target:{tagName:"DIV"}}` and `key:"B"`; false for target `INPUT`, `TEXTAREA`, `SELECT`, `isContentEditable:true`; false when `altKey` or `shiftKey`; false for `key:"b"` without ctrl/meta.
  - `greeting.test.ts`: 04:59→"Good evening", 05:00→"Good morning", 11:59→"Good morning", 12:00→"Good afternoon", 17:59→"Good afternoon", 18:00→"Good evening".
  - `theme.test.ts`: `readCachedTheme(null)==="dark"`; `"light"`→`"light"`; `"blue"`→`"dark"`; throwing `getItem`→`"dark"`.
  - `tags.test.ts`: `getTagTone("#WIN")==="success"`, `"#blocker"→"danger"`, `"#task"→"accent"`, `"#meeting"→"neutral"`, `"#custom"→"neutral"`.
- [ ] **Step 2:** `npm test` → FAIL (modules/exports missing).
- [ ] **Step 3:** Implement the exports above in the listed files.
- [ ] **Step 4:** `npm test` → PASS; `npm run build` → PASS.
- [ ] **Step 5: Commit** `feat(ui): sidebar preference, greeting, theme cache and tag tone helpers`.

### Task 3: Basic UI primitives

**Files:**
- Create: `src/components/ui/{Button,IconButton,Card,PageHeader,Field,Input,Textarea,Select,Switch,SegmentedControl,Badge,Banner,Kbd,Spinner,EmptyState}.tsx`, `src/components/ui/index.ts`
- Modify: `src/__tests__/styleGuard.test.ts` (append `src/components/ui/` files to `MIGRATED_FILES` — make the test glob a directory entry)

**Interfaces:** (all forward `className` and native props; all exported from `src/components/ui/index.ts`)
- `Button({ variant?: "primary"|"secondary"|"ghost"|"danger" = "secondary", size?: "sm"|"md" = "md", icon?: LucideIcon, loading?: boolean, ...ButtonHTMLAttributes })` — `loading` shows `Spinner` and sets `disabled`.
- `IconButton({ icon: LucideIcon, label: string, size?: "sm"|"md", variant?: "ghost"|"secondary", ...})` — sets `aria-label={label}`; tooltip is added by caller via `Tooltip` (Task 4).
- `Card({ padding?: "md"|"none", ...div })`, `CardHeader({ title: ReactNode, description?: ReactNode, actions?: ReactNode })`.
- `PageHeader({ title: ReactNode, subtitle?: ReactNode, actions?: ReactNode })` — title in `font-serif text-[26px] leading-8`.
- `Field({ label: string, hint?: ReactNode, error?: string, htmlFor?: string, children })`; `Input`, `Textarea` (`autoGrow?: boolean`), `Select` (native, custom chevron) — `forwardRef`, height 36px md / 32px sm, focus ring `ring-2 ring-ring`.
- `Switch({ checked: boolean, onCheckedChange: (v: boolean) => void, label?: string, disabled?: boolean })` — `role="switch"`, `aria-checked`.
- `SegmentedControl<T extends string>({ value: T, options: { value: T; label: string; icon?: LucideIcon }[], onChange: (v: T) => void, size?: "sm"|"md" })` — `role="radiogroup"`, arrow keys move selection.
- `Badge({ tone?: TagTone | "warning" = "neutral", children })` — `TagTone` from `src/lib/tags.ts`.
- `Banner({ tone: "info"|"success"|"warning"|"danger", children, action?: ReactNode, onDismiss?: () => void })`.
- `Kbd`, `Spinner({ size?: number })`, `EmptyState({ icon: LucideIcon, title: string, description?: ReactNode, action?: ReactNode })`.

- [ ] **Step 1:** Append the primitives directory to `MIGRATED_FILES`; create the files with exports only (empty components) so the guard runs on them; `npm test` → PASS (guard is the only test here; components are verified visually).
- [ ] **Step 2:** Implement every component per the interfaces, tokens only, radii per Global Constraints.
- [ ] **Step 3:** Add a dev-only gallery route: when `?window=ui-gallery` in `src/App.tsx`, render `src/components/ui/Gallery.tsx` showing every variant/state in both themes (theme toggle button at top). Guard with `import.meta.env.DEV` so it is stripped from production.
- [ ] **Step 4:** `npm test` and `npm run build` → PASS. Open `http://localhost:1420/?window=ui-gallery`: check every component in Light and Dark; keyboard Tab shows focus ring; SegmentedControl arrow keys work; Switch toggles by Space.
- [ ] **Step 5: Commit** `feat(ui): base UI primitives and dev gallery`.

### Task 4: Overlay primitives (Radix)

**Files:**
- Create: `src/components/ui/{Dialog,Tooltip,DropdownMenu}.tsx`; export from `index.ts`; add to gallery.

**Interfaces:**
- `Dialog({ open: boolean, onOpenChange?: (open: boolean) => void, title: ReactNode, description?: ReactNode, dismissible?: boolean = true, size?: "sm"|"md"|"lg" = "md", children, footer?: ReactNode })` — when `dismissible` is false, block Esc (`onEscapeKeyDown` preventDefault) and outside click (`onPointerDownOutside` preventDefault) and hide the close button. Title in `font-serif`. Overlay `bg-black/50` + `backdrop-blur-sm`, content `rounded-modal shadow-overlay bg-surface`, fade/scale 150ms.
- `TooltipProvider` (wraps app, `delayDuration={300}`), `Tooltip({ content: ReactNode, side?: "right"|"top"|"bottom"|"left" = "top", disabled?: boolean, children: ReactElement })`.
- `DropdownMenu({ trigger: ReactElement, items: ({ type?: "item"; label: string; icon?: LucideIcon; checked?: boolean; onSelect: () => void } | { type: "separator" })[], align?: "start"|"end", side?: "top"|"bottom"|"right" })`.

- [ ] **Step 1:** Implement the three components; add demos to the gallery (one non-dismissible dialog).
- [ ] **Step 2:** `npm test`, `npm run build` → PASS. In gallery: dismissible dialog closes on Esc/outside click and returns focus to trigger; non-dismissible ignores both; tooltip appears on hover and on keyboard focus; dropdown navigable with arrow keys, closes on Esc.
- [ ] **Step 3: Commit** `feat(ui): dialog, tooltip and dropdown primitives`.

### Task 5: App shell — collapsible sidebar and top bar

**Files:**
- Create: `src/components/shell/{useSidebar.ts,Sidebar.tsx,SidebarItem.tsx,TopBar.tsx,AppShell.tsx}`
- Modify: `src/windows/MainCockpit.tsx`, `src/__tests__/styleGuard.test.ts` (append shell dir + `MainCockpit.tsx`)

**Interfaces:**
- Consumes: Task 2 `readSidebarPref`, `writeSidebarPref`, `resolveSidebarCollapsed`, `isSidebarToggleShortcut`; Task 3/4 primitives.
- Produces:
  - `useSidebar(): { collapsed: boolean; pref: boolean; toggle: () => void }` — listens to `resize` and `keydown` (`isSidebarToggleShortcut` → `preventDefault` + toggle). `toggle` flips the *displayed* state and writes it as the new pref.
  - `Sidebar({ collapsed, onToggle, activeTab: CockpitTab, onSelectTab, settings: AppSettings | null, themeMode: ThemeMode, onThemeChange: (m: ThemeMode) => void, onEndWorkday: () => void })`
  - `TopBar({ title: ReactNode, subtitle?: ReactNode, actions?: ReactNode })`
  - `AppShell({ sidebar: ReactNode, topBar: ReactNode, banners?: ReactNode, children, wide: boolean })` — content column `max-w-[1120px]` when `wide`, else `max-w-[880px]`; content wrapper has `@container` (Tailwind v4 container queries) so pages can use `@[960px]:grid-cols-12`.

- [ ] **Step 1:** Append shell paths to `MIGRATED_FILES`; `npm test` → FAIL on `MainCockpit.tsx` (indigo/emerald/amber/red classes).
- [ ] **Step 2:** Build `useSidebar`, `Sidebar` (layout and contents exactly per spec §7: toggle `PanelLeft` button + app mark from `assets/icon.svg` + "WorkPulse"; nav Today/AI Standup & Brag/Meeting Notes/History & Search/Obsidian Sync; footer End Workday (secondary, moon icon), AI status row (dot `success`/`fg-subtle`, `getAiProviderLabel`, "SQLite Local Active"/"Browser Preview"), Settings item + theme `DropdownMenu` (Light/Dark/System, checked = current)). Width `w-[260px]`/`w-14` with `transition-[width] duration-200`; collapsed: labels hidden, every item wrapped in `Tooltip side="right"`, End Workday becomes `IconButton`, status becomes dot with tooltip. Active item: `bg-hover text-fg`, icon `text-accent`.
- [ ] **Step 3:** `TopBar` + `AppShell`; rewrite `MainCockpit.tsx` to use them: remove header theme-cycle button (`NEXT_THEME`, `handleCycleTheme`); theme change from sidebar calls `applyTheme` + `updateSettings({ theme })` (same as today's handler). Top bar per tab: Today → title = `formatWorkdayLabel` subtitle line "Workday 09:00 – 17:30 · Cutoff 04:00" (same data as today) — the serif greeting lives in TodayView (Task 6); other tabs → tab label + one-line description. Actions on every tab: `FocusPill` + Quick Capture `Button` with `Kbd` hotkey. Hotkey/success/error strips become `Banner`s inside the content column (same texts, same "Change in Settings"/"Dismiss" actions, success still auto-hides after 5000ms). Wrap app in `TooltipProvider`. Tab change: reset content scroll to top, 150ms fade-in. `wide` = tab in `today|ai|meetings`.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS.
- [ ] **Step 5:** Browser check at `http://localhost:1420`: toggle button and `Ctrl+B` collapse/expand; `Ctrl+B` inside the log textarea does nothing; reload keeps state; resize window under 1000px auto-collapses and back restores; tooltips in collapsed mode; theme dropdown switches Light/Dark/System; banners still show (simulate by forcing state in dev if needed).
- [ ] **Step 6: Commit** `feat(ui): collapsible sidebar and new app shell`.

### Task 6: Today page

**Files:**
- Modify: `src/features/today/TodayView.tsx`, `src/features/shutdown/MorningCarryOverBanner.tsx`, `src/lib/tags.ts` (delete `getTagClass` once unused), any `getTagClass` caller, `styleGuard.test.ts` (append both views + `src/lib/tags.ts`)

**Interfaces:**
- Consumes: `getGreeting`, `getTagTone`, primitives, container `@[960px]:` from `AppShell`.

- [ ] **Step 1:** Append files; `npm test` → FAIL.
- [ ] **Step 2:** Rebuild per spec §9 Today: serif greeting `getGreeting(new Date())` above content; MorningCarryOver as `Banner`-style card (accent-soft) with same actions; grid `@[960px]:grid-cols-12` — left (`col-span-5`) Top 3 Priorities (round accent checkbox, add-input under list) + Parking Lot; right (`col-span-7`) Today's log with a chat-style composer on top (large rounded `Textarea`, tag `Select`, send `IconButton`) then the log list with `Badge tone={getTagTone(tag)}`. Every existing handler, field and action kept; uppercase labels removed; empty states via `EmptyState`. Replace all `getTagClass` usages app-wide with `Badge`, then delete `getTagClass`.
- [ ] **Step 3:** `npm test`, `npm run build` → PASS.
- [ ] **Step 4:** Browser check: add/complete/delete priority, parking-lot actions, add log with each tag, carry-over banner actions (whatever the browser mock exposes) — all work; two columns at 1400px with sidebar open, one column at 880px; both themes.
- [ ] **Step 5: Commit** `feat(ui): rebuild Today page`.

### Task 7: AI Standup & Brag + Message Polisher

**Files:** Modify `src/features/ai/AiAssistantView.tsx`, `src/features/ai/MessagePolisherPanel.tsx`; append both to guard.

- [ ] **Step 1:** Append; `npm test` → FAIL.
- [ ] **Step 2:** Rebuild per spec §9: top `SegmentedControl` for `subTab` (`"standup"` "Standup & Brag" / `"polisher"` "Message Polisher"); inside Standup & Brag a second `SegmentedControl` for `kind` (Standup/Brag, still calling `handleKindChange`); `@[960px]:grid-cols-12` — left source (period + log selection), right result editor with exactly these actions: Generate AI (primary), Generate Offline, Save to History / Update History, Copy Markdown, Download .md. AI-not-ready state → `EmptyState` with button calling `onOpenSettings`. Saved docs list below as compact cards. Polisher: draft left, result right, same controls as today.
- [ ] **Step 3:** `npm test`, `npm run build` → PASS.
- [ ] **Step 4:** Browser check: switch sub-tabs and kinds; Generate Offline produces text; Save/Update, Copy, Download work; status/error messages still appear (as `Banner`); both themes, both widths.
- [ ] **Step 5: Commit** `feat(ui): rebuild AI Standup & Brag and Message Polisher`.

### Task 8: Meeting Notes

**Files:** Modify `src/features/meetings/MeetingNotesView.tsx`; append to guard.

- [ ] **Step 1:** Append; `npm test` → FAIL.
- [ ] **Step 2:** Rebuild per spec §9: `@[960px]:grid-cols-12` — left raw notes (title `Input` + large `Textarea`), right result (summary, editable action items list, follow-up draft) with all current actions; search of saved notes below. AI-not-ready → `EmptyState` → `onOpenSettings`.
- [ ] **Step 3:** `npm test`, `npm run build` → PASS.
- [ ] **Step 4:** Browser check: process notes (offline/mock path), edit/add/remove action items, copy follow-up, save, search; both themes/widths.
- [ ] **Step 5: Commit** `feat(ui): rebuild Meeting Notes`.

### Task 9: History & Search + Obsidian Sync

**Files:** Modify `src/features/history/HistoryView.tsx`, `src/features/obsidian/ObsidianSyncView.tsx`; append both to guard.

- [ ] **Step 1:** Append; `npm test` → FAIL.
- [ ] **Step 2:** History: large rounded search field on top; results grouped by date with `Badge` tags; empty/no-result states via `EmptyState`. Obsidian: config `Card` (vault path `Input` + existing pick-folder button using `pickObsidianVault`, folder name field), warnings via `Banner tone="warning"`, sync history list. All current actions kept.
- [ ] **Step 3:** `npm test`, `npm run build` → PASS.
- [ ] **Step 4:** Browser check: search returns and groups results; Obsidian fields save and sync actions behave as before; both themes; 880px width.
- [ ] **Step 5: Commit** `feat(ui): rebuild History and Obsidian Sync`.

### Task 10: Settings

**Files:** Modify `src/features/settings/SettingsView.tsx`; append to guard.

- [ ] **Step 1:** Append; `npm test` → FAIL.
- [ ] **Step 2:** One column, sections in this order with `CardHeader`: Appearance (theme `SegmentedControl` Light/Dark/System), AI Provider, Notifications & Focus, Workday, Shortcuts & Startup, Data & Backup. Move each existing control into the matching section; 2–4-option choices → `SegmentedControl`; every `type="checkbox"` → `Switch`; `<select>` → `Select`; inputs → `Field`+`Input`. All existing handlers (API key save/delete, test connection, hotkey presets, autostart, test notification, backup export/restore, workday form submit, health check) unchanged.
- [ ] **Step 3:** `npm test`, `npm run build` → PASS.
- [ ] **Step 4:** Browser check: every control present (compare against the handler list in `git show dd6ff09:src/features/settings/SettingsView.tsx`, the pre-redesign version), theme switch here and in sidebar stay in sync; both themes.
- [ ] **Step 5: Commit** `feat(ui): rebuild Settings`.

### Task 11: Modals, FocusPill, Quick Capture

**Files:** Modify `src/features/focus/FocusRecoveryModal.tsx`, `src/features/shutdown/ShutdownRitualModal.tsx`, `src/features/focus/FocusPill.tsx`, `src/windows/QuickCapture.tsx`, `src/index.css`; append all four TSX files to guard.

- [ ] **Step 1:** Append; `npm test` → FAIL.
- [ ] **Step 2:** FocusRecovery → `Dialog dismissible={false}`; ShutdownRitual → `Dialog` (Esc/outside closes via `onClose`), same steps/fields/buttons. FocusPill per spec §9 (neutral `surface-2` pill; running = pulsing `success` dot — pulse disabled under reduced motion; paused = `warning`; small action buttons inside).
- [ ] **Step 3:** Quick Capture per spec §10: `rounded-modal bg-surface border-border shadow-overlay`, input 16px, tag `Select`, `Kbd` Enter/Esc hints. In `index.css` add `html[data-window="quick-capture"], html[data-window="quick-capture"] body { background: transparent; }` and set `document.documentElement.dataset.window = "quick-capture"` in `App.tsx` when that window mode is active.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS. `npm run tauri dev`: hotkey opens Quick Capture instantly, Enter saves and hides, Esc closes, corners transparent in Light and Dark; trigger End Workday ritual and complete it; focus pill start/pause/resume.
- [ ] **Step 5: Commit** `feat(ui): restyle modals, focus pill and Quick Capture`.

### Task 12: Cleanup and full verification

**Files:** Modify `src/index.css` (remove legacy alias block), `src/__tests__/styleGuard.test.ts` (replace list with every `src/**/*.tsx` + `src/index.css` + `index.html`). Gallery stays, dev-only.

- [ ] **Step 1:** Switch guard to all files; `npm test` → any FAIL points to a leftover; fix it.
- [ ] **Step 2:** Delete the `legacy-aliases` block; `npm test` and `npm run build` → PASS; `grep -rn "wp-" src index.html` → no matches.
- [ ] **Step 3: Full manual pass** in `npm run tauri dev`, Light + Dark + System (flip Windows theme while app open — both windows follow), sidebar expanded + collapsed, window 880px and 1400px: walk every page and modal against the old feature list; restart the app and confirm no theme flash and sidebar state remembered.
- [ ] **Step 4:** `npm run build` then `grep -c "ui-gallery" dist/assets/*.js` → 0 (gallery not in production bundle).
- [ ] **Step 5: Commit** `chore(ui): remove legacy theme variables, guard all files`.

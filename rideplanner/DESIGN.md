# RidePlanner design system

Plan, Ride and Companion share one theme and one set of interaction styles. The planner keeps the map in view. Ride puts the next cycling action first. Companion keeps the controls large enough to use from the handlebars.

## Where to make changes

| File | Responsibility |
| --- | --- |
| [Theme](src/index.css) | Semantic colors, type, radii, focus indicators, contrast in light and dark modes |
| [Shared styles](src/components/ui/styles.ts) | Buttons, form fields, cards, titles, segmented controls and navigation states |
| [SwitchIndicator](src/components/ui/SwitchIndicator.tsx) | Visual state of switches in Settings, Sound, and live ride controls |
| [Ride layout](src/ride/ride-ui.ts) | Page width, safe areas, footers, back links and action rows |
| [SectionNav](src/ride/SectionNav.tsx) | Persistent Train, Progress and Rider destinations, labels and active state |
| [Hash routes](src/ride/use-hash-route.ts) | Direct links and browser history |
| [Rendering palette](src/config/palette.ts) | Colors used by canvas and map renderers. Update corresponding theme values together. |

Use the shared exports before creating a new style. Keep Tailwind class names complete so the build can find them. Add a reusable variant when the same need appears across screens. Keep feature-specific layout in the feature.

## Color and typography

| Role | Tailwind utility | Dark | Light |
| --- | --- | --- | --- |
| Workspace | `bg-bg-main` | #0f1216 | #eef0f3 |
| Recessed area or segment track | `bg-bg-sunken` | #0b0d11 | #e4e7ec |
| Card or selected segment | `bg-bg-card` | #161a21 | #ffffff |
| Primary text | `text-text-main` | #eceff3 | #15181d |
| Supporting text | `text-text-muted` | #9aa4b2 | #5a6472 |
| Action or selection | `bg-accent` | #d9ff67 | #c8175f |
| Text on an action | `text-accent-foreground` | #122d29 | #ffffff |

Plan defaults to dark and retains the user's light mode choice. Ride and Companion use the dark theme. Use `bg-accent-soft text-accent` for quiet selections. Pair status colors with a label or icon. Keep map courses, terrain, wind, gradients, workout zones, race jerseys and third-party branding distinct from action colors. Preserve high-contrast backplates over scenery.

Use the Geist sans stack for controls and prose, the Barlow Condensed display stack for headings and system fallbacks when those fonts are unavailable. Use tabular digits for measurements. Use `PAGE_TITLE` for full-width pages at 26 px on mobile and 34 px on desktop. Use `TAB_TITLE` at 26 px for narrow pages and panels, `SECTION_TITLE` at 22 px for sections, 14–16 px for actions and 12–14 px for supporting text.

## Components and states

- Use 4 px spacing increments, 16 px panel padding and 16–24 px between groups. Use the control, card and sheet radii of 10, 14 and 20 px.
- Use `BUTTON_PRIMARY` for the main action, `BUTTON_SECONDARY` for alternatives and `BUTTON_COMPACT` in dense groups. Keep destructive actions separate and confirm irreversible changes.
- Use `FIELD` with a visible label. Put units beside the value and validation near the field. Keep the primary touch target at least 44 px tall. Leave more space for controls used while riding.
- Use `SEGMENT_TRACK` with `SEGMENT`. A destination uses a link with `aria-current="page"`. A mode uses a button with `aria-pressed`. A setting uses a labelled button with `role="switch"`, `aria-checked` and `SwitchIndicator` bound to the same value.
- Keep visible keyboard focus, a logical tab order and an accessible name for icon buttons. Check focus return after closing a dialog. Respect reduced motion and reserve space for fixed navigation and device safe areas.
- Keep navigation usable during loading. Reserve the final area for previews, charts and thumbnails. Show one loading state per dependent group. Distinguish an empty result from an offline or failed request. Keep filters and retry actions available.

```tsx
import { BUTTON_PRIMARY, CARD, FIELD, SECTION_TITLE } from '../components/ui/styles'

<section className={CARD + ' grid gap-4 p-4'}>
  <h2 className={SECTION_TITLE}>{title}</h2>
  <label>{label}<input className={FIELD + ' mt-1'} /></label>
  <button className={BUTTON_PRIMARY} type="button" onClick={save}>{saveLabel}</button>
</section>
```

## Navigation and feature coverage

Plan uses a compact rail on desktop and a collapsible sheet on phones. Preserve access to map gestures, route editing and the elevation profile. Ride uses Today, Ride, Train, Progress and Rider. Keep the current section visible when moving between its pages. Wrap destinations on phones so people can see every option without sideways scrolling.

| Section | Destinations and actions |
| --- | --- |
| Today | Daily recommendation, workout destination, weekly activity and training shortcuts |
| Ride | Open worlds, saved routes, free ride start and direction, races and World Tour |
| Train | Calendar with weekly summary and scheduled workout, Workouts, Goals & journeys, Readiness |
| Progress | Overview, Activities, Performance, Training load, Recovery and Cycling passport. Keep trophies on Overview and preserve period and ride filters across views. |
| Rider | Bike & kit, Rider profile, Devices, Connected apps when accounts are enabled, World and sound, Settings |
| Companion | Remote, map, workout, race, scene controls, button editor and connection status as available |

Rider opens the 3D preview, kit editor shortcut and bike finishes together. Profile keeps FTP and account-specific weight controls. Devices keeps trainer, sensor and controller pairing. World and sound includes weather, quality, season, time of day, cameras and audio. Settings includes camera inversion, diagnostics, release notes, beta features and device history. Keep guest backup, import and delete actions accessible.

Preserve old links. `#/coach` and `#/train` open the calendar. `#/bike` and `#/rider` open the kit and finish controls. `#/preferences` and `#/settings` open Settings. `#/garage` retains the combined legacy view.

## Verification

Run the following from the frontend directory with a device-only preview running. Supply its origin to the browser check. Install the dependencies in both this directory and `e2e` and install Playwright Chromium first.

```sh
npx tsc -p tsconfig.app.json --noEmit
npm test -- --maxWorkers=2
node e2e/scripts/design-system.mjs http://127.0.0.1:5376
```

The [browser check](e2e/scripts/design-system.mjs) compares shared tokens across entry points, checks Plan's light mode, visits Rider destinations and legacy links, and opens and dismisses the kit editor. It uses isolated browser storage.

Before releasing, check English, French and Spanish at narrow phone, tablet and desktop widths. Verify keyboard interaction, slow loads, offline states and reduced motion. Check hosted guests, signed-in accounts, shared routes, imports and exports, device pairing, Companion and the return from Ride to Plan separately.

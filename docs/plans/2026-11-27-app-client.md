# App client Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build slice 5b: a `client` workspace bundled by esbuild into a React 19 shell (login page, empty page with a lens slot, theme control and logout) that is phone-first, themed, accessible and inside the server's CSP, built by the image in a stage of its own, and run with the server by `npm run dev`.

**Architecture:** Everything with logic is a pure `.ts` module under `client/src/`, tested at Tier 1 with `node:test`: the theme choice, the API client over an injected `fetch`, and the shell's and the login form's state as reducers. React components (`.tsx`) are thin views over those reducers and are not tested apart, since this slice adds no component-test library. `client/build.ts`, run by Node, calls esbuild and writes `index.html`; one test builds the client and serves it with the real server. The image gains a first stage that runs that build; its second stage takes `client/dist/` and nothing else.

**Tech Stack:** Node 24, TypeScript, React 19 and react-dom, esbuild (CSS Modules through `local-css`), `eslint-plugin-react-hooks`, `node:test`. All six packages were approved on 2026-11-27 and 2026-11-28 (spec, "UI library"). No other dependency.

**Spec:** `docs/specs/2026-11-27-app-client.md`. Read it whole before Task 1. The plan argues from it and doesn't repeat its reasoning. The design principles come from `~/Source/foerier/docs/frontend-design.md`, sections 2 (scaling and tokens), 4.1 (cascade layers), 6 (resilience) and 7 (fonts). Read those sections for the CSS tasks; their technology choices don't apply here.

## Global Constraints

- **Versions and dependencies:**
  - `client/package.json` depends on `react` and `react-dom`, pinned exactly at `19.3.1` (the current stable release on 2026-11-29), and on nothing else.
  - `esbuild` (pinned exactly, `0.28.2`), `@types/react`, `@types/react-dom` and `eslint-plugin-react-hooks` are root `devDependencies`.
  - `shared`, `sync` and `server` keep no third-party dependency.
- **The CSP is the server's, unchanged:** `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`.
  - `index.html` holds no inline script, no inline style and no `style` attribute.
  - No component uses the `style` prop or `dangerouslySetInnerHTML`.
  - Nothing is loaded from another origin.
- **Built output:**
  - Hashed files go under `assets/`, named `<name>-<hash>.<ext>` by esbuild's own 8-character hash. Only those match the server's `HASHED_NAME` (`/-[A-Z0-9]{8}\.[a-z0-9.]+$/` under `assets/`) and get the immutable cache.
  - `index.html` sits at the top level and is `no-cache`.
  - Source maps ship beside what they map.
- **Requests** go to the same origin with `credentials: "same-origin"`. A `POST` sends `Content-Type: application/json` and a JSON body: `{"username","password"}` exactly for login, `{}` for logout. Logout also sends `X-CSRF-Token` with the session's `csrf`.
- **The theme:**
  - The choice is stored under the `localStorage` key `money.theme`, as `light` or `dark`. System is the absence of the key.
  - `data-theme="light|dark"` goes on `<html>` for an override, and there is no attribute for system.
  - Reading or writing storage never throws.
- **Sizes and layout:**
  - `:root { font-size: 100% }`.
  - The global grid is in `rem` and a component's internals in `em`. Breakpoints are in `em`.
  - `px` only for borders and the 44 px touch floor.
  - Touch targets are at least 44 px, aiming for 48, on the hit area.
- **Cascade layers,** declared once in this order: `reset, tokens, base, layout, components, utilities`.
- **Erasable TypeScript only.** Relative imports end in `.ts` or `.tsx`, and type-only imports use `import type`.
- **Browser code** (`client/src/**`, except tests) imports no `node:` module and uses no `process`, enforced by ESLint. It logs nothing: no `console` calls.
- **Tests** run through `npm test` (TZ pinned). Every new test is seen to fail before the code that passes it is written.
- **Commits are conventional:** `feat(client): …`, `test(client): …`, `feat(server): …`, `chore(tooling): …`, `docs: …`. The pre-commit hook runs the whole suite; never `--no-verify`.
- **Nothing names a bank, a host, a container or a volume.** Only the fixture people's invented logins appear.

## Rulings made while planning

These are the plan's own calls, where the spec is silent or the code has moved since. Each goes into the durable docs in Task 8.

1. **`npm run dev` replaces `npm run server`.** Once the server refuses to start without `CLIENT_DIR/index.html`, a server with no client can't start. `scripts/dev-server.ts` becomes `scripts/dev.ts`.
2. **The image's second stage installs with `npm ci --omit=dev --ignore-scripts --no-audit --no-fund -w shared -w sync -w server --include-workspace-root=false`.**
   - A plain `--omit=dev` would install React, because `client` is a workspace with runtime dependencies.
   - Tried on 2026-11-29 in a scratch copy with the client workspace added: it installs only `node_modules/@money/{server,shared,sync}`, and needs no `client/package.json` in the stage. So `/app/client` can hold the built files and nothing else.
3. **The name in the top bar is the session's `person`,** the configuration key, which is a first name. CSS capitalises it.
4. **Typechecking the client:**
   - One `client/tsconfig.json`, with the DOM's types and Node's, because `build.ts` and the tests run in Node. ESLint keeps `node:` and `process` out of browser code.
   - The root `tsconfig.json` doesn't include `client`, so the server is still checked without the DOM.
   - `npm run typecheck` runs both.
5. **The pre-paint theme script:**
   - It is `client/src/theme/boot.ts`, built as an IIFE to `assets/boot-<hash>.js`.
   - It loads as a classic `<script src>` in `<head>`, without `defer`, before the stylesheet.
   - It shares `theme.ts` with the app.
6. **The theme control is a native `<select>`,** labelled "Theme", with System, Light and Dark. It is accessible and fillable by touch, and needs no widget library.
7. **The font:**
   - Inter's latest release, `InterVariable.woff2`, is committed with its licence at `client/src/fonts/`.
   - The licence is also copied into the build as `Inter-OFL.txt`.
   - It is preloaded from `index.html`.
   - The fallback is local Arial with `size-adjust` and `ascent`/`descent`/`line-gap` overrides. Their values come from the font's own metrics, as the next/font metrics data gives them, and the sources go in a comment. Task 9 checks them visually.
8. **The shell can be in four states:** loading, unavailable, signed out and signed in. A `503`, a network failure or a response of unexpected shape on `/api/session` shows "unavailable" with a retry, never the login page: a login against a server that can't serve would only fail.
9. **The copy is placeholder copy, written once in `client/src/copy.ts`,** for the UX work to replace.
   - Login refused: "That username and password don't match."
   - Limited: "Too many attempts. Try again in a minute." when `Retry-After` is at most 60 seconds; otherwise "Too many attempts. Try again in N minutes.", rounded up; "Too many attempts. Try again later." when the header is missing or not whole seconds.
   - Unavailable: "The app can't be reached right now."
   - The main area: "The screens are coming."
   - `<noscript>`: "This app needs JavaScript."

## Review Focus

The inputs the spec implies but doesn't spell out, most likely to bite first. Each has its test in the task named.

1. **Storage that fails in each of its ways** (Task 2):
   - the `localStorage` getter itself throws, as Safari does with site data blocked;
   - `getItem` or `setItem` throws;
   - the stored value is garbage (`"blue"`, `""`).
     Each leaves the system theme and never throws.
2. **A `429` whose `Retry-After` is missing, an HTTP-date, `"-5"` or `"1.5"`** gives "try again later", never `NaN` or a negative number of minutes (Task 3).
3. **`/api/session` answering `200` with a wrong shape** (a missing `csrf`, or `accounts` not an array of strings), or `503`, or the network failing: each gives "unavailable", never the login page or a blank one (Tasks 3 and 5).
4. **A double submit**, by Enter twice or by a password manager's auto-submit plus a tap, sends one login request, not two. The form's reducer refuses a submit while one is pending (Task 5).
5. **A `401` from logout or from any request after the session secret was rotated** returns to the login page cleanly, with no error state, and the next login works (Tasks 3 and 5).

---

## File structure

```text
client/package.json              @money/client: react, react-dom, pinned
client/tsconfig.json             DOM + Node types, jsx react-jsx
client/build.ts                  esbuild over the two entries, then index.html; a CLI when run directly
client/build.test.ts             renderIndexHtml, Tier 1
client/src/
  main.tsx                       createRoot, the Shell
  copy.ts                        every sentence the shell shows
  api.ts                         the server's four routes over an injected fetch
  theme/theme.ts                 the choice, storage, the attribute
  theme/boot.ts                  the pre-paint script's entry
  shell/state.ts                 the shell's reducer
  shell/Shell.tsx                loading | unavailable | Login | Home
  shell/TopBar.tsx, LensSlot.tsx, ThemeControl.tsx, *.module.css
  login/form.ts                  the login form's reducer and its messages
  login/Login.tsx, Login.module.css
  home/Home.tsx, Home.module.css
  styles/index.css               @layer order, then the layer files
  styles/reset.css, tokens.css, base.css, layout.css, utilities.css, fonts.css
  fonts/InterVariable.woff2, fonts/OFL.txt
scripts/client-build.test.ts     builds into a server world and checks what is served
scripts/dev.ts                   npm run dev (replaces scripts/dev-server.ts)
```

Tests sit beside each pure module as `*.test.ts`.

---

### Task 1: The client workspace and its tooling

**Files:**

- Create: `client/package.json`, `client/tsconfig.json`, `client/src/main.tsx` (renders nothing yet, so the toolchain has a file to check)
- Modify: `package.json` (workspaces, scripts, devDependencies), `package-lock.json`, `tsconfig.json` (unchanged `include`; confirm `client` is absent), `eslint.config.js`, `.gitignore` (`client/dist/`), `.prettierignore` if needed, `scripts/workspaces.ts`, `scripts/workspaces.test.ts`, `CLAUDE.md` (the development dependencies line)

**Interfaces:**

- Produces:
  - `CLIENT_RUNTIME_DEPENDENCIES = ["react", "react-dom"]` in `scripts/workspaces.ts`.
  - `dependencyProblems` also reports any `client` dependency not in that list, under the message `@money/client depends on <name>, which is not on the client's list. Add it on purpose, in scripts/workspaces.ts.`.
  - npm scripts: `typecheck` = `npm run check:workspaces && tsc --noEmit && tsc --noEmit -p client`; `test` gains `'client/**/*.test.ts'`; `build:client` = `node client/build.ts client/dist` (its file arrives in Task 4).

- [ ] **Step 1: Write the failing tests** in `scripts/workspaces.test.ts`:
  - `"a client dependency not on the list is a problem"`: a workspace `{ dir: "client", dependencies: { react: "19.3.1", lodash: "4.0.0" } }` gives exactly one problem, naming `lodash`.
  - `"the client's listed dependencies are no problem"`: `react` and `react-dom` give none.
  - `"an optional or peer dependency of the client counts too"`.
- [ ] **Step 2: Run** `npm test`. Expected: the three fail.
- [ ] **Step 3: Implement** the list and the check in `scripts/workspaces.ts`.
- [ ] **Step 4: Add the workspace.**
  - `client/package.json`: name `@money/client`, private, type module, the two pinned dependencies.
  - Install the four development packages at the root.
  - `client/tsconfig.json`:
    - It extends nothing, since the root one sets `types: ["node"]` and `include` lists the server's folders.
    - Its own options: `strict`, `noEmit`, `module`/`moduleResolution` `bundler`, `jsx: "react-jsx"`, `lib: ["esnext", "dom", "dom.iterable"]`, `types: ["node"]`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `skipLibCheck`.
    - `include: ["."]`.
- [ ] **Step 5: ESLint.**
  - Add `eslint-plugin-react-hooks`'s recommended flat configuration for `client/**/*.{ts,tsx}`, using the form the installed version's README gives.
  - Add, for `client/src/**` excluding `**/*.test.ts`: `no-restricted-imports` with the pattern `node:*`, `no-restricted-globals` for `process`, and `no-console`.
  - Ignore `client/dist/`.
- [ ] **Step 6: Run** `npm run typecheck && npm run lint && npm run format:check && npm test`. Expected: all pass.
  - Then check that the browser-code rules bite: add `import "node:fs"` to `client/src/main.tsx`, run `npm run lint`, and see it fail. Remove the import.
- [ ] **Step 7: Commit:** `chore(tooling): the client workspace, its dependencies, and the rules that bound it`.

### Task 2: The theme choice

**Files:**

- Create: `client/src/theme/theme.ts`, `client/src/theme/theme.test.ts`, `client/src/theme/boot.ts`

**Interfaces:**

- Produces:
  - `type ThemeChoice = "system" | "light" | "dark"` and `THEME_KEY = "money.theme"`.
  - `readChoice(getStorage: () => Pick<Storage, "getItem">): ThemeChoice`. It never throws; a missing, unknown or unreadable value gives `"system"`.
  - `writeChoice(getStorage: () => Pick<Storage, "setItem" | "removeItem">, choice: ThemeChoice): boolean`. It never throws; `"system"` removes the key; the result is `false` when storage refused.
  - `themeAttribute(choice: ThemeChoice): "light" | "dark" | null` and `effectiveTheme(choice: ThemeChoice, prefersDark: boolean): "light" | "dark"`.
  - `applyChoice(root: { dataset: DOMStringMap }, choice: ThemeChoice): void`. It sets `dataset.theme`, or deletes it for system.
- `boot.ts` is its entry for the pre-paint script: `applyChoice(document.documentElement, readChoice(() => localStorage))`.

- [ ] **Step 1: Write the failing tests:**
  - `"a stored light or dark is that choice"`.
  - `"nothing stored is system"`.
  - `"a stored value it does not know is system"`, for `"blue"`, `""` and `"Light"`.
  - `"a storage getter that throws is system"`: `getStorage` throws a `DOMException` named `SecurityError`.
  - `"getItem that throws is system"`.
  - `"writing light stores it, writing system removes the key"`.
  - `"setItem that throws is false, not an exception"`, and likewise for the getter.
  - `"the attribute is null for system"`.
  - `"effectiveTheme follows the system only for system"`, over all six combinations.
  - `"applyChoice deletes the attribute for system"`, with a plain `{ dataset: {} }`.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests fail.
- [ ] **Step 3: Implement** `theme.ts` and `boot.ts`.
  - Each `catch` that falls back says why in a comment ("storage blocked: the system setting wins, as the spec says").
  - Nothing else is caught.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(client): the theme choice, remembered on the device and never throwing`.

### Task 3: The API client

**Files:**

- Create: `client/src/api.ts`, `client/src/api.test.ts`

**Interfaces:**

- Produces:
  - `type Session = { person: string; accounts: string[]; csrf: string }`.
  - `type SessionResult = { kind: "signed-in"; session: Session } | { kind: "signed-out" } | { kind: "unavailable" }`.
  - `type LoginResult = { kind: "ok" } | { kind: "refused" } | { kind: "limited"; retryAfter: number | null } | { kind: "unavailable" }`.
  - `type LogoutResult = { kind: "ok" } | { kind: "signed-out" } | { kind: "unavailable" }`.
  - `makeApi(fetch: typeof globalThis.fetch): { session(): Promise<SessionResult>; login(username: string, password: string): Promise<LoginResult>; logout(csrf: string): Promise<LogoutResult> }`.
  - `parseRetryAfter(value: string | null): number | null`: whole seconds only (`/^\d+$/`), else `null`.
- **Status mapping:**
  - Session: `200` with the exact shape gives signed-in; `401` gives signed-out.
  - Login: `204` gives ok, `401` refused, `429` limited.
  - Logout: `204` gives ok, `401` signed-out.
  - A `503`, or `fetch` rejecting, gives unavailable.
  - Anything else gives unavailable too: a `200` of the wrong shape, a `403`, a `400`, a `500`. It never throws to the caller, so the shell has one error state. Ruling 8 has the reasoning.

- [ ] **Step 1: Write the failing tests,** over a fake `fetch` that records each `(url, init)` and answers from a script:
  - `"session sends a same-origin GET with credentials"`: the URL is `/api/session`, the method is GET, `credentials: "same-origin"`.
  - `"session 200 with the right shape is signed in"`.
  - `"session 200 missing csrf is unavailable"`, and the same for `accounts: [1]` and for `person: null`.
  - `"session 200 with an extra key is still signed in"`: the server may add fields, so only the three it relies on are checked.
  - `"session 401 is signed out"` and `"session 503 is unavailable"`.
  - `"a fetch that rejects is unavailable"`.
  - `"login posts exactly username and password as JSON"`: the body parses to exactly those two keys, with `Content-Type: application/json`, `credentials: "same-origin"`, and no CSRF header.
  - `"login 204 is ok"`, `"login 401 is refused"`.
  - `"login 429 carries Retry-After in seconds"`, for `"300"`.
  - `"login 429 with Retry-After missing, a date, -5 or 1.5 has retryAfter null"`.
  - `"logout posts {} with the CSRF header"`: the header is `X-CSRF-Token: <csrf>`.
  - `"logout 401 is signed out"` and `"logout 403 is unavailable"`.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests fail.
- [ ] **Step 3: Implement** `api.ts`. The shape check uses no library: `typeof`, `Array.isArray`, `every`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(client): the API client, over an injected fetch`.

### Task 4: The build, the styles' foundation and the font

**Files:**

- Create: `client/build.ts`, `client/build.test.ts`, `client/src/styles/*.css`, `client/src/fonts/InterVariable.woff2`, `client/src/fonts/OFL.txt`, `scripts/client-build.test.ts`
- Modify: `client/src/main.tsx` (import `./styles/index.css`, render an empty root)

**Interfaces:**

- Produces:
  - `renderIndexHtml(assets: { script: string; style: string; boot: string; font: string }): string`. The arguments are paths relative to the output directory.
  - `buildClient(options: { outdir: string; mode: "production" | "development" }): Promise<{ files: string[] }>`. It empties `outdir`, then writes `index.html`, `Inter-OFL.txt` and `assets/…`. `files` holds the relative paths written, sorted.
  - `watchClient(options: { outdir: string }, onBuilt: (files: string[]) => void): Promise<{ stop(): Promise<void> }>`. Development mode. It rewrites `index.html` after each rebuild and removes hashed files that are no longer referenced.
  - Run directly (`import.meta.main`), `node client/build.ts <outdir>` builds in production mode and prints one line: `client built files=<n>`.
- **The esbuild settings:**
  - Two builds: `src/main.tsx` as ESM and `src/theme/boot.ts` as an IIFE.
  - `bundle`, `minify` in production, `sourcemap: "linked"`.
  - `entryNames` and `assetNames` set to `assets/[name]-[hash]`.
  - `loader` `.woff2` as `file`.
  - `metafile` to find the output names.
  - `define` for `process.env.NODE_ENV` as `"production"` or `"development"`.
  - CSS Modules by the `.module.css` suffix, which is esbuild's default `local-css` handling.
- **`index.html`:**
  - `<!doctype html>`, `lang="en"`, `charset`, `viewport` (`width=device-width, initial-scale=1`), and `<meta name="color-scheme" content="light dark">`.
  - The boot script, then the font preload (`rel="preload" as="font" type="font/woff2" crossorigin`), then the stylesheet link.
  - In the body: `<div id="root"></div>`, the module script, and the `<noscript>` line.
  - No `style` attribute, no inline `<script>` body, no `<style>`.

- [ ] **Step 1: Fetch the font.**
  - Download Inter's latest release from `https://github.com/rsms/inter/releases`. Take `InterVariable.woff2` and the licence file.
  - Commit them as `client/src/fonts/InterVariable.woff2` and `client/src/fonts/OFL.txt`.
  - Record the release version and the woff2's SHA-256 in the commit message.
  - If the download fails, stop and report: it is not a dependency in npm's sense, but no other source is acceptable.
- [ ] **Step 2: Write the failing Tier 1 tests** in `client/build.test.ts`:
  - `"index.html names the four assets in order"`: boot before preload, preload before stylesheet, the module script in the body.
  - `"index.html holds no inline script, style or style attribute"`. It asserts that every `<script` has a `src` and an empty body, that there is no `<style`, and that no ` style=` appears.
  - `"index.html references only relative paths"`: no `//` and no `http`.
- [ ] **Step 3: Write the failing build test** in `scripts/client-build.test.ts`, over `makeServerWorld()`:
  - It builds into `world.clientDir`, in production mode.
  - `"/ is index.html, no-cache, with the CSP"`.
  - `"every script, stylesheet and font index.html names is served with its content type"`: `text/javascript; charset=utf-8`, `text/css; charset=utf-8`, `font/woff2`.
  - `"hashed files under assets/ are immutable"`: `public, max-age=31536000, immutable`, for every file under `assets/`, source maps included.
  - `"every file the build wrote is served"`: each path in `files` answers `200`.
  - `"index.html and the stylesheets name no other origin"`: no `http:`, `https:` or `//` URL in an `href`, a `src` or a CSS `url()`.
    - The scripts aren't scanned. React's production build holds `react.dev` links in its error strings, and a string isn't a load.
    - What the scripts load at run time is bounded by the CSP, and Task 9 watches the console for a violation.
- [ ] **Step 4: Run** `npm test`. Expected: both files fail (no `build.ts`).
- [ ] **Step 5: Implement the styles' foundation**, following foerier's sections 2, 4.1, 6 and 7:
  - `index.css` declares `@layer reset, tokens, base, layout, components, utilities;` and imports each file into its layer.
  - `tokens.css` defines:
    - primitives: a colour scale, a type scale in `rem`, spacing, radii;
    - a semantic layer: surface, text, muted text, accent, danger, border and focus ring, for light under `:root` and dark under `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }` and again under `:root[data-theme="dark"]`, each setting `color-scheme`;
    - `--touch-min: 44px` and `--touch-aim: 48px`.
  - `fonts.css` declares `@font-face` Inter (`font-display: swap`, weight `100 900`) and the metric-adjusted Arial fallback (ruling 7).
  - `base.css` sets `:root { font-size: 100% }`, the body font with tabular figures available as a utility, a visible `:focus-visible` ring, and reduced motion: transitions and animations off under `prefers-reduced-motion: reduce`.
  - New features are guarded by `@supports`.
- [ ] **Step 6: Implement** `build.ts`.
- [ ] **Step 7: Run** `npm test` and `npm run build:client`. Expected: PASS, and `client/dist/` holds `index.html`, `Inter-OFL.txt` and `assets/` only.
- [ ] **Step 8: Commit:** `feat(client): the build, the styles' layers and tokens, and Inter`.

### Task 5: The shell

**Files:**

- Create:
  - `client/src/copy.ts`, `client/src/shell/state.ts` with its test, `client/src/login/form.ts` with its test.
  - The components and their CSS Modules: `Shell.tsx`, `TopBar.tsx`, `LensSlot.tsx`, `ThemeControl.tsx`, `Login.tsx`, `Home.tsx`.
- Modify: `client/src/main.tsx`

**Interfaces:**

- Consumes: `makeApi` and its results (Task 3); `readChoice`, `writeChoice` and `applyChoice` (Task 2).
- Produces:
  - `type ShellState = { kind: "loading" } | { kind: "unavailable" } | { kind: "signed-out" } | { kind: "signed-in"; session: Session }`.
  - `type ShellEvent = { kind: "session"; result: SessionResult } | { kind: "signed-out" } | { kind: "retry" }`.
  - `shellReducer(state, event): ShellState`.
  - `type FormState = { status: "idle" } | { status: "submitting" } | { status: "refused" } | { status: "limited"; retryAfter: number | null } | { status: "unavailable" }`.
  - `type FormEvent = { kind: "submit" } | { kind: "result"; result: LoginResult } | { kind: "edit" }`.
  - `formReducer(state, event): FormState` and `canSubmit(state, username, password): boolean`.
  - `messageOf(state: FormState): string | null`, from `copy.ts`.
  - `retryMessage(seconds: number | null): string`.
- **Behaviour:**
  - On mount, `Shell` dispatches the session result.
  - A login `ok` asks `/api/session` again and dispatches it, since the cookie is the server's to read.
  - Logout `ok`, or any `signed-out`, dispatches `signed-out`.
  - A form `edit` clears a refused, limited or unavailable message.

- [ ] **Step 1: Write the failing tests:**
  - **The shell's reducer:**
    - `"loading then signed in"`, `"loading then signed out"`, `"loading then unavailable"`.
    - `"retry from unavailable is loading"`.
    - `"signed-out from signed in drops the session"`: the new state holds no `session`.
  - **The form's reducer:**
    - `"submit while submitting changes nothing, and canSubmit is false"` (Review Focus 4).
    - `"canSubmit is false with an empty username or password"`.
    - `"a refused result shows the refused message"`.
    - `"limited with 45, 300 and null seconds"`, which give the three sentences of ruling 9.
    - `"edit after refused is idle"`.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests fail.
- [ ] **Step 3: Implement** the reducers and `copy.ts`.
- [ ] **Step 4: Implement the components.**
  - **The login page:**
    - A `<form>` whose `onSubmit` calls `preventDefault` and submits by `fetch`.
    - Labelled inputs with `name="username"` and `autocomplete="username"`, and `name="password"` with `type="password"` and `autocomplete="current-password"`. A submit button.
    - The message in an `aria-live="polite"` region.
    - The button is disabled while submitting.
  - **The top bar,** from left to right:
    - `LensSlot`, an empty element with its own fixed size and an `aria-hidden` placeholder;
    - the name, capitalised by CSS;
    - `ThemeControl`;
    - a logout button.
      At 360 px it fits in one row, and wraps rather than overflowing at 200 % text size.
  - **The main area** holds the one line from `copy.ts`.
  - **Touch targets:** every control's hit area is at least `var(--touch-min)` high and wide.
  - **`ThemeControl`** calls `writeChoice` and then `applyChoice(document.documentElement, choice)`.
  - **The layout** uses container queries for the top bar, with an `@supports not (container-type: inline-size)` fallback to one column.
- [ ] **Step 5: Run** `npm test`, `npm run typecheck`, `npm run lint` and `npm run build:client`. Expected: all pass, including the build test of Task 4.
- [ ] **Step 6: Commit:** `feat(client): the shell, the login page and the empty page`.

### Task 6: The server requires a built client, and `npm run dev`

**Files:**

- Modify:
  - `server/src/settings.ts` (`directoryProblems`) and `server/src/main.test.ts` (and any server test whose `CLIENT_DIR` is empty at startup).
  - `package.json` (`dev`; `server` removed).
- Create: `scripts/dev.ts`
- Delete: `scripts/dev-server.ts`

**Interfaces:**

- Produces:
  - `directoryProblems` adds `CLIENT_DIR holds no index.html` when the directory exists but `index.html` isn't a regular file in it.
  - `npm run dev` = `node scripts/dev.ts`.

- [ ] **Step 1: Write the failing test** in `server/src/main.test.ts`: `"serve refuses to start when CLIENT_DIR holds no index.html"`, with the message and exit code 1. The existing tests' setup writes an `index.html`.
- [ ] **Step 2: Run** `npm test`. Expected: the new test fails.
- [ ] **Step 3: Implement** the check.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Write `scripts/dev.ts`.**
  - It keeps `dev-server.ts`'s environment rule: only the server's own variables, so a bank credential in the shell never reaches it.
  - It keeps the secret on the first run.
  - Then `watchClient` into `tmp/dev/client`, waiting for the first build before starting the server.
  - Then `node --watch server/src/cli.ts serve`, as a child.
  - One line after each rebuild: `client rebuilt files=<n>, reload the page`.
  - Ctrl-C stops both.
- [ ] **Step 6: Verify by hand.**
  - Run `npm run dev`, then `curl -si http://localhost:8080/`: it is `200` with the CSP, and the HTML names `assets/`.
  - Edit a CSS file and see the rebuild line.
  - Stop the run with Ctrl-C and see that no process is left (`lsof -i :8080` is empty).
- [ ] **Step 7: Commit:** `feat(server): the server requires a built client; npm run dev runs both`.

### Task 7: The image builds the client

**Files:**

- Modify: `Dockerfile`, `.dockerignore`, `scripts/check-image.sh`

**Interfaces:**

- Consumes: `npm run build:client` (Task 4).

- [ ] **Step 1: The new checks in `scripts/check-image.sh`,** made before the Dockerfile changes, so they are seen to fail against today's image:
  - **Step 3's "/app/client is empty" becomes:** `/app/client` holds `index.html`, `Inter-OFL.txt` and `assets/`, and nothing else, and nothing in it is writable by the image's user.
  - **In step 7, with the server running:**
    - `/` is `200` with `Content-Security-Policy` exactly as the server sends it.
    - Every `src` and `href` in `index.html` is `200`, with a script, stylesheet or font content type.
    - `index.html` holds no `<script` without `src`, no `<style` and no ` style=`.
    - The `ask` helper's output already gives the status and body, and gains the `content-type` and `content-security-policy` headers.
- [ ] **Step 2: Run** `docker build -t money:local . && scripts/check-image.sh money:local`. Expected: FAIL at the client directory check.
- [ ] **Step 3: The Dockerfile.**
  - **A first stage,** `FROM` the same pinned `node` image `AS client`:
    - It copies `package.json`, `package-lock.json`, `client/` and the workspaces' `package.json` files.
    - It runs `npm ci --ignore-scripts --no-audit --no-fund`, then `npm run build:client`.
  - **The second stage** is today's, with its install changed to ruling 2's command, and `COPY --from=client /app/client/dist /app/client`.
  - The comments say why for both stages.
  - `.dockerignore` lets `client/` in, still excluding `node_modules`, tests and `client/dist`.
  - Check whether esbuild's binary needs its install script under `--ignore-scripts`. Its platform package is an optional dependency, so it shouldn't. If it does, allow the scripts in the first stage only, and say so in a comment.
- [ ] **Step 4: Run** the same command. Expected: `image checked`. The step-4 listing still shows `node_modules` holding `.package-lock.json @money`, and nothing from React.
- [ ] **Step 5: Commit:** `feat: the image builds the client in a stage of its own, and its check serves it`.

### Task 8: The durable documents

**Files:**

- Modify: `docs/architecture.md`, `docs/app.md`, `docs/infra.md`, `docs/testing.md`, `README.md`, `CLAUDE.md`, and `docs/specs/2026-11-27-app-client.md` (a closing "What moved" section only)

- [ ] **Step 1: Write, per the spec's "Departures and additions", plus the rulings above:**
  - **architecture.md:** the status line; `client`'s two runtime dependencies in the dependency table.
  - **app.md:**
    - The client section: bundler, library, shell, principles in short, filtering in the browser, the open question closed.
    - Static files: `CLIENT_DIR` must hold `index.html`.
    - Development: `npm run dev`.
  - **infra.md:** the two-stage image and the filtered install.
  - **testing.md:**
    - the client's Tier 1 modules;
    - the build test;
    - the image check's new steps, and which of them were seen to fail;
    - Tier 3 still later;
    - `npm run dev` in "Running everything locally".
  - **README.md:** `npm run dev` instead of `npm run server`, its address, the logins, a reload after a change, and Safari if Task 9 finds it refuses the cookie.
  - **CLAUDE.md:**
    - the Commands list (`npm run dev`, `npm run build:client`);
    - the development dependencies line;
    - `client/` in the layout, no longer "not built yet";
    - "TypeScript without a build step", which names `client` as the bundled one.
- [ ] **Step 2: Search the durable docs** for anything this slice made untrue: `grep -rn "npm run server\|dev-server\|not built yet\|is empty until\|404 until" README.md CLAUDE.md docs/*.md`. Each hit is fixed or deliberately kept.
- [ ] **Step 3: Run** `npm run format:check`.
- [ ] **Step 4: Commit:** `docs: the app client`.

### Task 9: In a browser, then the owner's part

This task is the controller's own, not a subagent's.

- [ ] **Step 1: The builder's checks**, with `npm run dev` and a browser tool, each noted in the ledger with what was seen:
  - at 360 px and at desktop width;
  - at 200 % text size;
  - light, dark and both overrides, across a reload, with no flash of the wrong theme;
  - reduced motion;
  - storage blocked;
  - JavaScript off, which shows the `<noscript>` line;
  - each fixture login;
  - a wrong password, and six wrong ones, which give the limited message;
  - logout;
  - `npm run dev`'s secret rotated by hand, which returns the page to the login;
  - the console showing no CSP violation and no React warning.
- [ ] **Step 2: Fix what Step 1 finds**, each fix a commit with its test where one can hold it.
- [ ] **Step 3: Stop for the owner.** They check:
  - a real phone on the same network: `npm run dev` listens on localhost only, so through a tunnel or `adb reverse`;
  - Safari, and whether it keeps the `__Host-` cookie on `http://localhost`;
  - their password manager filling and submitting the login.
    Wait for their report, and fix what it finds before the reviews.

## After the tasks

1. **The whole-branch code review**, as superpowers:subagent-driven-development's final review describes.
2. **`/security-review` of the whole path,** as the spec's "The second security review" section sets out: the bundle as served under the real CSP, the cookie in a real browser, login and logout as the page makes them, and what the served files and source maps reveal.
3. **Merge as CLAUDE.md requires:** leave the worktree keeping it, rebase onto `main`, `git merge --ff-only` in the main checkout, the full suite and the image check there, then push after asking the owner, and watch the run.
4. **The front door gets its route to the web container only after that,** in the infra repo, by the owner's session there.

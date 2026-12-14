// The app behind the login: loads the person's data once and holds it in memory, shows the
// top bar with the lens switch and the menu, with what the lens has left to categorise, and
// the current screen. The screen is the address: the History API sets it, and back and
// forward read it. Once a release has been seen or the data is a day old, the next screen is
// loaded as a new page (../fresh.ts).
import { useEffect, useReducer, useRef, useState } from "react";
import type { JSX, RefObject } from "react";

import type { Api, Data, LogoutResult, Session } from "../api.ts";
import { Categories } from "../categories/Categories.tsx";
import { copy, labels } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { assetsIn, isNewRelease, loadsInFull, reloadsOnReturn } from "../fresh.ts";
import { storeOf } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { Inbox } from "../inbox/Inbox.tsx";
import { uncategorisedCount } from "../inbox/queue.ts";
import { readLens, writeLens } from "../lens.ts";
import { pageMemory } from "../remember.ts";
import { commonOverlaps } from "../rules/overlaps.ts";
import { Rules } from "../rules/Rules.tsx";
import { pathOf, screenOf } from "../router.ts";
import type { Screen } from "../router.ts";
import { LensSwitch } from "../shell/LensSwitch.tsx";
import shell from "../shell/Shell.module.css";
import { Settings } from "../settings/Settings.tsx";
import { TopBar } from "../shell/TopBar.tsx";
import { Transactions } from "../transactions/Transactions.tsx";
import { enterScreen, layerOpen, loadScreen } from "../ui/backCloses.ts";
import controls from "../ui/controls.module.css";
import styles from "./App.module.css";
import type { ScreenProps } from "./screen.ts";

type Phase = { kind: "loading" } | { kind: "unavailable" } | { kind: "ready"; store: Store };

type Event =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "loaded"; data: Data }
  | { kind: "store"; update: (current: Store) => Store };

// How often a page in view asks whether there has been a release.
const RELEASE_CHECK_MS = 15 * 60 * 1000;

// The kinds of <input> that take no typed text.
const NOT_TYPED = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

// Whether focus is in a field that takes typed text, which a reload would empty.
const typing = (element: Element | null): boolean =>
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLInputElement && !NOT_TYPED.has(element.type));

const SCREENS: Record<Screen, (props: ScreenProps) => JSX.Element> = {
  inbox: Inbox,
  transactions: Transactions,
  rules: Rules,
  categories: Categories,
  settings: Settings,
};

const reducer = (phase: Phase, event: Event): Phase => {
  switch (event.kind) {
    case "loading":
      return { kind: "loading" };
    case "unavailable":
      return { kind: "unavailable" };
    case "loaded":
      return { kind: "ready", store: storeOf(event.data) };
    case "store":
      // Applied to the store as it is now, not as it was when the save began.
      if (phase.kind !== "ready") throw new Error("a store update arrived before the data");
      return { kind: "ready", store: event.update(phase.store) };
  }
};

export function App({
  api,
  session,
  focusOnReady,
  onSignedOut,
  headingRef,
}: {
  api: Api;
  session: Session;
  // Whether the first page this app shows takes focus: after a login it should; on a fresh
  // load the browser starts the page itself.
  focusOnReady: boolean;
  onSignedOut: () => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const [phase, dispatch] = useReducer(reducer, { kind: "loading" });
  const [screen, setScreen] = useState<Screen>(() => screenOf(location.pathname));
  const [chosenLens, setChosenLens] = useState<string | null>(() =>
    readLens(() => globalThis.localStorage),
  );
  const [memory] = useState(pageMemory);
  const shown = useRef(false);
  // Set when a screen is reached with a hash: the screen puts focus on what the hash names.
  const hashArrival = useRef(false);
  // When the data arrived, by the clock, or null before it has.
  const loadedAt = useRef<number | null>(null);
  // Whether the server has been seen serving assets other than this page's.
  const releaseSeen = useRef(false);
  // The screen shown, for the listeners added once.
  const shownScreen = useRef(screen);
  useEffect(() => {
    shownScreen.current = screen;
  }, [screen]);

  // Loading asks for the data: on the first render, and after every retry. An answer that
  // arrives after the app has moved on is dropped.
  useEffect(() => {
    if (phase.kind !== "loading") return;
    let current = true;
    void api.data().then((result) => {
      if (!current) return;
      if (result.kind === "ok") {
        loadedAt.current = Date.now();
        dispatch({ kind: "loaded", data: result.data });
      } else if (result.kind === "signed-out") onSignedOut();
      else dispatch({ kind: "unavailable" });
    });
    return () => {
      current = false;
    };
  }, [api, phase.kind, onSignedOut]);

  // Whether there has been a release: asked when the page comes back into view, and every
  // so often while it is in view. Coming back to a day-old page reloads it at once, unless it
  // holds something a reload would lose.
  useEffect(() => {
    // The whole document, as index.html is read whole: the main script is in <body>.
    const running = assetsIn(document.documentElement.outerHTML);
    const check = (): void => {
      void api.servedAssets().then((served) => {
        if (isNewRelease(running, served)) releaseSeen.current = true;
      });
    };
    const onVisibility = (): void => {
      if (document.visibilityState !== "visible") return;
      const holding = layerOpen() || typing(document.activeElement) || api.saving();
      if (reloadsOnReturn(loadedAt.current, Date.now(), holding)) location.reload();
      else check();
    };
    // A page the browser kept as it was and shows again on back or forward (the back-forward
    // cache) is the page that was left: if it was left because it had fallen behind, it still
    // has, so it is loaded again rather than shown.
    const onPageShow = (event: PageTransitionEvent): void => {
      if (!event.persisted) return;
      if (loadsInFull(releaseSeen.current, loadedAt.current, Date.now(), api.saving())) {
        location.reload();
      } else check();
    };
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") check();
    }, RELEASE_CHECK_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [api]);

  // Back and forward. A move to another screen loads it as a new page once the page has
  // fallen behind; one that only closes a sheet or the menu stays on the screen.
  useEffect(() => {
    const onPop = (): void => {
      const next = screenOf(location.pathname);
      if (
        next !== shownScreen.current &&
        loadsInFull(releaseSeen.current, loadedAt.current, Date.now(), api.saving())
      ) {
        location.reload();
        return;
      }
      setScreen(next);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
    };
  }, [api]);

  // After a change of page or screen, focus goes to the new heading, as in the shell. Not
  // for the first page of a load, unless a login brought us here, and not for a screen reached
  // with a hash, which puts focus on what the hash names itself.
  useEffect(() => {
    if (phase.kind === "loading") return;
    if (hashArrival.current) hashArrival.current = false;
    else if (shown.current || focusOnReady) {
      if (headingRef.current === null) throw new Error(`the ${phase.kind} page has no heading`);
      headingRef.current.focus();
    }
    shown.current = true;
  }, [phase.kind, screen, focusOnReady, headingRef]);

  const navigate = (next: Screen, hash?: string): void => {
    if (next === screen && hash === undefined) return;
    const url = pathOf(next) + (hash === undefined ? "" : `#${hash}`);
    if (loadsInFull(releaseSeen.current, loadedAt.current, Date.now(), api.saving())) {
      loadScreen(url);
      return;
    }
    enterScreen(url);
    hashArrival.current = hash !== undefined && next !== screen;
    setScreen(next);
  };

  if (phase.kind === "loading") return <main className={shell.centred} aria-busy="true" />;
  if (phase.kind === "unavailable") {
    return (
      <main className={shell.centred}>
        <div className={shell.stack}>
          <h1 ref={headingRef} tabIndex={-1} className={shell.line}>
            {copy.unavailable}
          </h1>
          <button
            type="button"
            className={controls.button}
            onClick={() => {
              dispatch({ kind: "loading" });
            }}
          >
            {labels.retry}
          </button>
        </div>
      </main>
    );
  }

  const { store } = phase;
  const { lenses } = store.data;
  const lens = lenses.find((set) => set.key === chosenLens) ?? lenses[0];

  const changeLens = (key: string): void => {
    // With storage blocked the choice lasts only for this page.
    writeLens(() => globalThis.localStorage, key);
    setChosenLens(key);
  };

  const logOut = async (): Promise<LogoutResult> => {
    const result = await api.logout(session.csrf);
    // Logged out, or already: either way the login page.
    if (result.kind !== "unavailable") onSignedOut();
    return result;
  };

  // A person none of whose accounts is in the configuration yet: nothing to show, but the
  // top bar stays, so they can log out.
  if (lens === undefined) {
    return (
      <>
        <TopBar
          person={session.person}
          lensSwitch={null}
          screen={screen}
          inboxLeft={null}
          rulesOverlapping={null}
          onNavigate={navigate}
          onLogOut={logOut}
        />
        <main className={styles.main}>
          <h1 ref={headingRef} tabIndex={-1}>
            {copy.noLens}
          </h1>
          <p>{copy.noLensHelp}</p>
        </main>
      </>
    );
  }

  const Current = SCREENS[screen];
  return (
    <>
      <TopBar
        person={session.person}
        lensSwitch={
          <LensSwitch lenses={lenses} lens={lens} person={session.person} onChange={changeLens} />
        }
        screen={screen}
        inboxLeft={uncategorisedCount(rowsOf(store, lens))}
        rulesOverlapping={commonOverlaps(store, lens).length}
        onNavigate={navigate}
        onLogOut={logOut}
      />
      <main className={styles.main}>
        <Current
          key={lens.key}
          store={store}
          lens={lens}
          person={session.person}
          api={api}
          csrf={session.csrf}
          onStore={(update) => {
            dispatch({ kind: "store", update });
          }}
          navigate={navigate}
          headingRef={headingRef}
          memory={memory}
        />
      </main>
    </>
  );
}

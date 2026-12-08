// The app behind the login: loads the person's data once and holds it in memory, shows the
// top bar with the lens switch and the menu, with what the lens has left to categorise, and
// the current screen. The screen is the address: the History API sets it, and back and
// forward read it.
import { useEffect, useReducer, useRef, useState } from "react";
import type { JSX, RefObject } from "react";

import type { Api, Data, LogoutResult, Session } from "../api.ts";
import { Categories } from "../categories/Categories.tsx";
import { copy, labels } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { storeOf } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { Inbox } from "../inbox/Inbox.tsx";
import { uncategorisedCount } from "../inbox/queue.ts";
import { readLens, writeLens } from "../lens.ts";
import { Rules } from "../rules/Rules.tsx";
import { pathOf, screenOf } from "../router.ts";
import type { Screen } from "../router.ts";
import { LensSwitch } from "../shell/LensSwitch.tsx";
import shell from "../shell/Shell.module.css";
import { Settings } from "../settings/Settings.tsx";
import { TopBar } from "../shell/TopBar.tsx";
import { Transactions } from "../transactions/Transactions.tsx";
import { enterScreen } from "../ui/backCloses.ts";
import controls from "../ui/controls.module.css";
import styles from "./App.module.css";
import type { ScreenProps } from "./screen.ts";

type Phase = { kind: "loading" } | { kind: "unavailable" } | { kind: "ready"; store: Store };

type Event =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "loaded"; data: Data }
  | { kind: "store"; update: (current: Store) => Store };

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
  const shown = useRef(false);
  // Set when a screen is reached with a hash: the screen puts focus on what the hash names.
  const hashArrival = useRef(false);

  // Loading asks for the data: on the first render, and after every retry. An answer that
  // arrives after the app has moved on is dropped.
  useEffect(() => {
    if (phase.kind !== "loading") return;
    let current = true;
    void api.data().then((result) => {
      if (!current) return;
      if (result.kind === "ok") dispatch({ kind: "loaded", data: result.data });
      else if (result.kind === "signed-out") onSignedOut();
      else dispatch({ kind: "unavailable" });
    });
    return () => {
      current = false;
    };
  }, [api, phase.kind, onSignedOut]);

  // Back and forward.
  useEffect(() => {
    const onPop = (): void => {
      setScreen(screenOf(location.pathname));
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
    };
  }, []);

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
    enterScreen(pathOf(next) + (hash === undefined ? "" : `#${hash}`));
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
        />
      </main>
    </>
  );
}

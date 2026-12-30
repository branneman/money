// The app behind the login: loads the person's data once and holds it in memory, shows the
// top bar with the lens switch and the menu, with what the lens has left to categorise, and
// the current screen. The place is the address (../router.ts): the History API sets it, and
// back and forward read it. Once a release has been seen or the data is a day old, the next
// screen is loaded as a new page (../fresh.ts).
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { JSX, RefObject } from "react";

import type { Api, Data, LogoutResult, Session } from "../api.ts";
import { Categories } from "../categories/Categories.tsx";
import { copy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { assetsIn, isNewRelease, loadsInFull, reloadsOnReturn } from "../fresh.ts";
import { storeOf } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { Income } from "../income/Income.tsx";
import { Inbox } from "../inbox/Inbox.tsx";
import { uncategorisedCount } from "../inbox/queue.ts";
import { readLens, writeLens } from "../lens.ts";
import { pageMemory } from "../remember.ts";
import { commonOverlaps } from "../rules/overlaps.ts";
import { Rules } from "../rules/Rules.tsx";
import { placeOf, urlOf, withoutRule } from "../router.ts";
import type { Place, Screen } from "../router.ts";
import { LensSwitch } from "../shell/LensSwitch.tsx";
import shell from "../shell/Shell.module.css";
import { Settings } from "../settings/Settings.tsx";
import { TopBar } from "../shell/TopBar.tsx";
import { Unavailable } from "../shell/Unavailable.tsx";
import { Totals } from "../totals/Totals.tsx";
import { Trips } from "../trips/Trips.tsx";
import { WhatRecurs } from "../recurs/WhatRecurs.tsx";
import { foundCount } from "../recurs/found-count.ts";
import { Pots } from "../pots/Pots.tsx";
import { potsWaiting } from "../pots/input.ts";
import { Transactions } from "../transactions/Transactions.tsx";
import { enterScreen, layerOpen, loadScreen, replaceAddress, watchPops } from "../ui/backCloses.ts";
import { WallChart } from "../wall-chart/WallChart.tsx";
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

// The place the address names now.
const placeHere = (): Place => placeOf(location.pathname, location.search, location.hash);

// The next place, or the one held when the address names that already, so the screen is not
// drawn again for nothing.
const movedTo =
  (next: Place) =>
  (current: Place): Place =>
    urlOf(current) === urlOf(next) ? current : next;

// A rule named on the Rules screen takes focus itself, beside the list or in its sheet, so a
// move to it leaves the screen's heading alone.
const focusesItself = (place: Place): boolean => place.screen === "rules" && place.rule !== null;

const SCREENS: Record<Screen, (props: ScreenProps) => JSX.Element> = {
  inbox: Inbox,
  transactions: Transactions,
  rules: Rules,
  categories: Categories,
  totals: Totals,
  "wall-chart": WallChart,
  income: Income,
  trips: Trips,
  "what-recurs": WhatRecurs,
  pots: Pots,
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
  const [place, setPlace] = useState<Place>(placeHere);
  const screen: Screen = place.screen;
  const [chosenLens, setChosenLens] = useState<string | null>(() =>
    readLens(() => globalThis.localStorage),
  );
  const [memory] = useState(pageMemory);
  // When the page began, for what is read against today.
  const [clock] = useState(() => new Date());
  const shown = useRef(false);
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

  // Back and forward, once the layers have followed them: the place is read from the address.
  // A move to another screen loads it as a new page once the page has fallen behind; one that
  // only closes a sheet, an edit or the menu stays on the screen.
  useEffect(
    () =>
      watchPops(() => {
        const next = placeHere();
        if (
          next.screen !== shownScreen.current &&
          loadsInFull(releaseSeen.current, loadedAt.current, Date.now(), api.saving())
        ) {
          location.reload();
          return;
        }
        setPlace(movedTo(next));
      }),
    [api],
  );

  // The address is written as the place writes it, so one an older page made (`/rules#<id>`),
  // or one with more in it than a place, reads as the place it names.
  useEffect(() => {
    const written = urlOf(place);
    if (location.pathname + location.search + location.hash !== written) {
      replaceAddress(written);
    }
  }, [place]);

  // After a change of page or screen, focus goes to the new heading, as in the shell. Not
  // for the first page of a load, unless a login brought us here, and not for a rule named on
  // the Rules screen, which puts focus on the rule itself. A change of place within a screen,
  // a tab or a rule chosen, leaves focus where it is.
  useEffect(() => {
    if (phase.kind === "loading") return;
    if ((shown.current || focusOnReady) && !focusesItself(place)) {
      if (headingRef.current === null) throw new Error(`the ${phase.kind} page has no heading`);
      headingRef.current.focus();
    }
    shown.current = true;
    // The place is read as it is when the screen changes, and not followed within a screen.
  }, [phase.kind, screen, focusOnReady, headingRef]);

  // Another screen, or a place on one, as a new entry: the menu, or a link from a screen.
  const navigate = (next: Place, options?: { inPage?: boolean }): void => {
    const url = urlOf(next);
    if (url === urlOf(place)) return;
    // A full load forgets the page's memory, which carries the view this move opens on.
    if (
      options?.inPage !== true &&
      loadsInFull(releaseSeen.current, loadedAt.current, Date.now(), api.saving())
    ) {
      loadScreen(url);
      return;
    }
    enterScreen(url);
    setPlace(next);
  };

  // Another place on the screen, in the entry the app is at: a tab, a rule chosen.
  const replace = (next: Place): void => {
    replaceAddress(urlOf(next));
    setPlace(movedTo(next));
  };

  // What is found in the lens's history and not yet answered, for the menu. Counted once for
  // each store and lens, and not on every draw.
  const recursFound = useMemo(() => {
    if (phase.kind !== "ready") return null;
    const { lenses } = phase.store.data;
    const shown = lenses.find((set) => set.key === chosenLens) ?? lenses[0];
    return shown === undefined ? null : foundCount(phase.store, shown, clock);
  }, [phase, chosenLens, clock]);
  // What waits on a pot in the lens, for the menu, on the same clock as the Pots screen.
  const potsLeft = useMemo(() => {
    if (phase.kind !== "ready") return null;
    const { lenses } = phase.store.data;
    const shown = lenses.find((set) => set.key === chosenLens) ?? lenses[0];
    return shown === undefined ? null : potsWaiting(phase.store, shown, clock);
  }, [phase, chosenLens, clock]);

  if (phase.kind === "loading") return <main className={shell.centred} aria-busy="true" />;
  if (phase.kind === "unavailable") {
    return (
      <Unavailable
        api={api}
        headingRef={headingRef}
        onRetry={() => {
          dispatch({ kind: "loading" });
        }}
      />
    );
  }

  const { store } = phase;
  const { lenses } = store.data;
  const lens = lenses.find((set) => set.key === chosenLens) ?? lenses[0];

  // The lens an address's rule is in, shown for it.
  const showLens = (key: string): void => {
    // With storage blocked the choice lasts only for this page.
    writeLens(() => globalThis.localStorage, key);
    setChosenLens(key);
  };

  // The lens switch: each screen starts again, so a rule named in the address, which is the
  // last lens's, is no longer named.
  const changeLens = (key: string): void => {
    showLens(key);
    replace(withoutRule(place));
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
          recursFound={null}
          potsWaiting={null}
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
        recursFound={recursFound}
        potsWaiting={potsLeft}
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
          place={place}
          navigate={navigate}
          replace={replace}
          showLens={showLens}
          now={clock}
          headingRef={headingRef}
          memory={memory}
        />
      </main>
    </>
  );
}

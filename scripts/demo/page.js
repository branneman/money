// Runs in the recorded page before its own scripts (docs/demo.md). It pins the clock, so the
// film shows the same dates on every run, and gives the recorder `window.demo`: finding an
// element by what a person sees, and a layer over the page for the pointer, a caption and
// the title cards. The layer is a popover, so it sits in the top layer, above a sheet's
// dialog too, and it is raised again on every change, above a dialog opened after it.
// DEMO_NOW, the pinned time in ms, is declared by the recorder in front of this file.
/* global DEMO_NOW, window, document, requestAnimationFrame, HTMLSelectElement, Event, CSS */

(() => {
  const RealDate = Date;
  const offset = DEMO_NOW - RealDate.now();
  class PinnedDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + offset);
      else super(...args);
    }
    static now() {
      return RealDate.now() + offset;
    }
  }
  window.Date = PinnedDate;

  const squash = (text) => text.replace(/\s+/g, " ").trim();

  const visible = (element) => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0;
  };

  const named = (element, name, exact) => {
    const text = squash(element.textContent ?? "");
    const label = squash(element.getAttribute("aria-label") ?? "");
    if (exact) return text === name || label === name;
    return text.includes(name) || label.includes(name);
  };

  const controlOf = (label) =>
    label.htmlFor !== ""
      ? document.getElementById(label.htmlFor)
      : label.querySelector("input, select, textarea");

  // A label's own words, without those of a control inside it, such as a select's options.
  const labelled = (label, name, exact) => {
    const words = label.cloneNode(true);
    for (const control of words.querySelectorAll("input, select, textarea")) control.remove();
    const text = squash(words.textContent ?? "");
    return exact ? text === name : text.includes(name);
  };

  // A target is { role, name, exact? }: a button, a link, a field or select by its label,
  // a heading, or text, the innermost element that shows it.
  const candidates = (target) => {
    const exact = target.exact !== false;
    switch (target.role) {
      case "button":
        return [...document.querySelectorAll("button")].filter((e) => named(e, target.name, exact));
      case "link":
        return [...document.querySelectorAll("a")].filter((e) => named(e, target.name, exact));
      case "heading":
        return [...document.querySelectorAll("h1, h2, h3")].filter((e) =>
          named(e, target.name, exact),
        );
      case "field":
        return [
          ...[...document.querySelectorAll("label")]
            .filter((label) => labelled(label, target.name, exact))
            .map(controlOf),
          ...document.querySelectorAll(`[aria-label="${CSS.escape(target.name)}"]`),
        ].filter((e) => e !== null);
      case "text": {
        const all = [...document.querySelectorAll("body *")].filter(
          (e) => e.closest("[data-demo-layer]") === null && named(e, target.name, exact),
        );
        return all.filter((e) => !all.some((other) => other !== e && e.contains(other)));
      }
      default:
        throw new Error(`no such role: ${target.role}`);
    }
  };

  const find = (target) => {
    const element = candidates(target).find(visible);
    if (element === undefined) return null;
    const box = element.getBoundingClientRect();
    return { x: box.left, y: box.top, width: box.width, height: box.height };
  };

  // Chooses an option of a select by its text, as a person's choice would: the value, then
  // the change event React listens for.
  const choose = (target, optionText) => {
    const select = candidates(target).find(visible);
    if (!(select instanceof HTMLSelectElement)) return false;
    const option = [...select.options].find((o) => squash(o.textContent ?? "") === optionText);
    if (option === undefined) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
    setter.call(select, option.value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  };

  let layer = null;
  let pointer = null;
  let ring = null;
  let caption = null;
  let card = null;

  const style = (element, properties) => Object.assign(element.style, properties);

  const build = () => {
    layer = document.createElement("div");
    layer.setAttribute("popover", "manual");
    layer.setAttribute("data-demo-layer", "");
    style(layer, {
      position: "fixed",
      inset: "0",
      width: "100vw",
      height: "100vh",
      margin: "0",
      padding: "0",
      border: "none",
      background: "transparent",
      overflow: "visible",
      pointerEvents: "none",
      fontFamily: "var(--font-sans)",
    });

    card = document.createElement("div");
    style(card, {
      position: "absolute",
      inset: "0",
      display: "none",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: "1rem",
      background: "var(--color-ground)",
      color: "var(--color-ink)",
      textAlign: "center",
    });

    caption = document.createElement("div");
    style(caption, {
      position: "absolute",
      left: "50%",
      bottom: "1.5rem",
      transform: "translateX(-50%)",
      display: "none",
      maxWidth: "80%",
      padding: "0.6rem 1.2rem",
      borderRadius: "999px",
      background: "var(--color-bar)",
      color: "var(--color-on-bar)",
      fontSize: "1.125rem",
      fontWeight: "500",
      lineHeight: "1.4",
      textAlign: "center",
      whiteSpace: "nowrap",
    });

    ring = document.createElement("div");
    style(ring, {
      position: "absolute",
      width: "28px",
      height: "28px",
      marginLeft: "-14px",
      marginTop: "-14px",
      borderRadius: "50%",
      background: "var(--color-ink)",
      opacity: "0.2",
      display: "none",
    });

    pointer = document.createElement("div");
    style(pointer, { position: "absolute", width: "24px", height: "24px", display: "none" });
    pointer.innerHTML =
      '<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M3 2 L3 19 L7.5 14.8 L10.6 21.6 L13.6 20.3 L10.6 13.6 L16.8 13.4 Z" ' +
      'fill="#F6F5F2" stroke="#1E1E1E" stroke-width="1.4" stroke-linejoin="round"/></svg>';

    layer.append(card, caption, ring, pointer);
    document.body.append(layer);
  };

  const raise = () => {
    if (layer === null || !layer.isConnected) build();
    if (layer.matches(":popover-open")) layer.hidePopover();
    layer.showPopover();
  };

  // The pointer's tip at (x, y); pressed draws the ring of a press around it.
  const point = (x, y, pressed) => {
    raise();
    style(pointer, { display: "block", left: `${x - 3}px`, top: `${y - 2}px` });
    style(ring, { display: pressed ? "block" : "none", left: `${x}px`, top: `${y}px` });
  };

  const hidePointer = () => {
    raise();
    style(pointer, { display: "none" });
    style(ring, { display: "none" });
  };

  const say = (text) => {
    raise();
    caption.textContent = text ?? "";
    style(caption, { display: text === null ? "none" : "block" });
  };

  // A title card over the whole page: the mark and the name, then each line under it.
  const showCard = (lines) => {
    raise();
    card.replaceChildren();
    if (lines === null) {
      style(card, { display: "none" });
      return;
    }
    const mark = document.createElement("div");
    style(mark, { display: "flex", alignItems: "center", gap: "0.75rem" });
    const icon = document.createElement("img");
    icon.src = document.querySelector('link[rel="icon"]')?.href ?? "";
    style(icon, { width: "3rem", height: "3rem" });
    const name = document.createElement("div");
    name.textContent = "Money";
    style(name, { fontSize: "3rem", fontWeight: "700", letterSpacing: "-0.01em" });
    mark.append(icon, name);
    card.append(mark);
    for (const [index, line] of lines.entries()) {
      const text = document.createElement("div");
      text.textContent = line;
      style(text, {
        fontSize: index === 0 ? "1.5rem" : "1.125rem",
        lineHeight: "1.35",
        color: index === 0 ? "var(--color-ink)" : "var(--color-ink-muted)",
        maxWidth: "44rem",
      });
      card.append(text);
    }
    style(card, { display: "flex" });
  };

  // Two frames of the page's own rendering, so what a change caused is painted.
  const painted = () =>
    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  window.demo = { find, choose, point, hidePointer, say, showCard, painted };
})();

/* global getComputedStyle, HTMLSelectElement */
import type { Page } from "@playwright/test";

/**
 * The size and overlap rules of 66-UI-SPEC "Checks that must pass", as one call
 * that returns what is wrong. Chromium only. e2e/phone-layout.spec.ts proves
 * each rule against a planted fault.
 */

export interface PhoneSize {
  name: string;
  width: number;
  height: number;
  /** Which way the stand-in notch sits (see setNotch in phone.ts). */
  notch: "upright" | "sideways" | "none";
}

export const PHONE_SIZES: readonly PhoneSize[] = [
  { name: "375x667", width: 375, height: 667, notch: "none" },
  { name: "667x375", width: 667, height: 375, notch: "none" },
  { name: "390x844", width: 390, height: 844, notch: "upright" },
  { name: "844x390", width: 844, height: 390, notch: "sideways" },
];

/** Browser bars showing: for the voting, voted and discussion states. */
export const SHORT_SIZES: readonly PhoneSize[] = [
  { name: "375x548", width: 375, height: 548, notch: "none" },
  { name: "667x325", width: 667, height: 325, notch: "none" },
];

export interface LayoutOptions {
  /** Starts every line of the result, for example `voted`. */
  state: string;
  /** Lines holding one of these are dropped. Say why where you pass it. */
  ignore?: readonly (string | RegExp)[];
}

/** One line per broken rule, for example `voted: vote-submit overlaps phone-bar by 12x4`. */
export async function checkLayout(page: Page, { state, ignore = [] }: LayoutOptions): Promise<string[]> {
  const found = await page.evaluate(measure);
  return found
    .filter((line) => !ignore.some((skip) => (typeof skip === "string" ? line.includes(skip) : skip.test(line))))
    .map((line) => `${state}: ${line}`);
}

/** Runs in the page, so it can use nothing from this module. */
function measure(): string[] {
  const IDS = [
    "boss-name", "boss-hp", "warning-line", "sprite-box", "hero-line", "hero-place", "ticket-row", "vote-button",
    "vote-submit", "voted-line", "ability-caption", "action-button", "menu-button", "status-row", "votes-list",
    "tally-chip", "action-row", "finalize-ticket", "phone-bar", "lobby-tab", "lobby-bar-button",
  ];
  const CONTROLS =
    "button, a[href], input:not([type=hidden]), textarea, select, [role=button], [role=tab], [role=radio], [role=checkbox], [role=switch], [role=menuitem]";

  interface Rect { l: number; t: number; r: number; b: number }
  const out: string[] = [];
  const rect = (el: Element): Rect => {
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  };
  const empty = (r: Rect) => r.r - r.l <= 0.5 || r.b - r.t <= 0.5;
  const common = (a: Rect, b: Rect): Rect => ({
    l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b),
  });
  const meets = (a: Rect, b: Rect) => !empty(common(a, b));
  /** How far `inner` pokes out of `outer`, and on which side. */
  const sticksOut = (inner: Rect, outer: Rect) =>
    ([
      ["left", outer.l - inner.l], ["top", outer.t - inner.t], ["right", inner.r - outer.r], ["bottom", inner.b - outer.b],
    ] as const).reduce((worst, side) => (side[1] > worst[1] ? side : worst));
  const round = (n: number) => Math.round(n * 10) / 10;
  const nest = (a: Element, b: Element) => a.contains(b) || b.contains(a);

  // An open Radix dialog is the whole screen. Popovers share the role but sit in a popper wrapper.
  const root =
    [...document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')]
      .filter((d) => !d.closest("[data-radix-popper-content-wrapper]"))
      .pop() ?? document.body;

  const screenReaderOnly = (el: Element) => {
    for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
      if (node.classList.contains("sr-only")) return true;
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      if (style.overflow === "hidden" && style.position === "absolute" && box.width <= 1 && box.height <= 1) return true;
    }
    return false;
  };
  const shown = (el: Element) => {
    const box = el.getBoundingClientRect();
    return (
      box.width > 0 && box.height > 0 &&
      el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
      !screenReaderOnly(el)
    );
  };

  const all = [root, ...root.querySelectorAll("*")].filter((el) => !["SCRIPT", "STYLE"].includes(el.tagName) && shown(el));
  const listed = all.filter((el) => IDS.includes(el.getAttribute("data-testid") ?? ""));
  const withId = (id: string) => listed.filter((el) => el.getAttribute("data-testid") === id);
  const controls = all.filter((el) => el.matches(CONTROLS));

  const name = (el: Element) => {
    const id = el.getAttribute("data-testid");
    if (id && withId(id).length === 1) return id;
    const label = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 30);
    return `${id ?? el.tagName.toLowerCase()} "${label}"`;
  };

  const scrolls = (overflow: string) => overflow === "auto" || overflow === "scroll";

  /** What is left of an element's box after its ancestors cut it: all of them, or only those that scroll. */
  const clip = (el: Element, which: "all" | "scroll", stop: Element = document.body): Rect => {
    let box = rect(el);
    let position = getComputedStyle(el).position;
    for (let p = el.parentElement; p && p !== stop && p !== document.body; p = p.parentElement) {
      if (position === "fixed") break;
      const style = getComputedStyle(p);
      // An absolute box is not cut by a static ancestor.
      if (position === "absolute" && style.position === "static") continue;
      position = style.position;
      const cuts = (overflow: string) => (which === "all" ? overflow !== "visible" : scrolls(overflow));
      const edge = rect(p);
      if (cuts(style.overflowX)) box = { ...box, l: Math.max(box.l, edge.l), r: Math.min(box.r, edge.r) };
      if (cuts(style.overflowY)) box = { ...box, t: Math.max(box.t, edge.t), b: Math.min(box.b, edge.b) };
    }
    return box;
  };

  /** Outside a phone shell, a page that scrolls (the results screens) is a scroll container too. */
  const reachable = (el: Element): Rect => {
    let box = clip(el, "scroll");
    const page = document.documentElement;
    if (el.closest("[data-phone-shell]") || getComputedStyle(el).position === "fixed") return box;
    if (page.scrollHeight > window.innerHeight) box = common(box, { ...box, t: 0, b: window.innerHeight });
    if (page.scrollWidth > window.innerWidth) box = common(box, { ...box, l: 0, r: window.innerWidth });
    return box;
  };

  // 1. No overlap between the marked boxes. The sprite box has its own rule (8).
  const overlaps = () => {
    const boxes = listed
      .filter((el) => el.getAttribute("data-testid") !== "sprite-box")
      .map((el) => ({ el, box: clip(el, "all") }))
      .filter(({ box }) => !empty(box));
    boxes.forEach((a, i) => {
      for (const b of boxes.slice(i + 1)) {
        if (nest(a.el, b.el)) continue;
        const both = common(a.box, b.box);
        const w = both.r - both.l;
        const h = both.b - both.t;
        if (w > 0.5 && h > 0.5) out.push(`${name(a.el)} overlaps ${name(b.el)} by ${Math.round(w)}x${Math.round(h)}`);
      }
    });
  };

  // 2. Fully inside the screen less the safe areas, and not cut off by a box that does not scroll.
  const onScreen = () => {
    const probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;padding:var(--safe-top,0px) var(--safe-right,0px) var(--safe-bottom,0px) var(--safe-left,0px)";
    document.body.appendChild(probe);
    const inset = getComputedStyle(probe);
    const safe: Rect = {
      l: parseFloat(inset.paddingLeft),
      t: parseFloat(inset.paddingTop),
      r: window.innerWidth - parseFloat(inset.paddingRight),
      b: window.innerHeight - parseFloat(inset.paddingBottom),
    };
    probe.remove();
    for (const el of new Set([...listed, ...controls])) {
      const box = reachable(el);
      if (empty(box)) continue;
      const [side, by] = sticksOut(box, safe);
      if (by > 0.5) {
        out.push(`${name(el)} is outside the safe area by ${round(by)}px (${side})`);
        continue;
      }
      const left = clip(el, "all");
      const lost = Math.max(box.r - box.l - Math.max(0, left.r - left.l), box.b - box.t - Math.max(0, left.b - left.t));
      if (lost > 0.5) out.push(`${name(el)} is cut off by ${round(lost)}px`);
    }
  };

  // 3. The centre of every control belongs to the control.
  const tappable = () => {
    for (const el of controls) {
      const box = common(clip(el, "all"), { l: 0, t: 0, r: window.innerWidth, b: window.innerHeight });
      if (empty(box)) continue;
      // Disabled buttons often let presses through; they must still not be covered.
      const style = (el as HTMLElement).style;
      const before = style.cssText;
      if (el.matches(":disabled, [aria-disabled=true]")) style.setProperty("pointer-events", "auto", "important");
      const hit = document.elementFromPoint((box.l + box.r) / 2, (box.t + box.b) / 2);
      style.cssText = before;
      if (hit && el.contains(hit)) continue;
      if (el.getAttribute("data-testid") === "sprite-box" && hit?.closest("[data-over-boss]")) continue;
      out.push(`${name(el)} is covered at its centre by ${hit ? name(hit) : "nothing"}`);
    }
  };

  // 4. Buttons, links, inputs and tabs are at least 44x44. Neighbours may touch (hero places do).
  const targetSize = () => {
    for (const el of controls) {
      const box = el.getBoundingClientRect();
      if (box.width < 43.5 || box.height < 43.5) {
        out.push(`${name(el)} is ${round(box.width)}x${round(box.height)}, under 44x44`);
      }
    }
  };

  // 5. No page scroll in a phone shell.
  const pageScroll = () => {
    const shells = [root, ...root.querySelectorAll("*")].filter((el) => el.hasAttribute("data-phone-shell"));
    if (!shells.length) return;
    for (const el of [document.documentElement, ...shells]) {
      const what = el === document.documentElement ? "the page" : "the data-phone-shell";
      const down = el.scrollHeight - el.clientHeight;
      const across = el.scrollWidth - el.clientWidth;
      if (down > 0) out.push(`${what} scrolls by ${down}px down`);
      if (across > 0) out.push(`${what} scrolls by ${across}px across`);
    }
  };

  const ownText = (el: Element) =>
    [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
  const field = (el: Element) =>
    el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;

  // 6. No text under 12px, and no text cut short without an ellipsis or line clamp.
  const text = () => {
    for (const el of all) {
      const nodes = ownText(el);
      const typed = field(el) && !["checkbox", "radio", "range"].includes((el as HTMLInputElement).type) &&
        !!((el as HTMLInputElement).value || el.getAttribute("placeholder"));
      if (!nodes.length && !typed) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 11.95) out.push(`${name(el)} has ${round(size)}px text`);

      const boxes = nodes.flatMap((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return [...range.getClientRects()];
      });
      let across = true;
      let down = true;
      let allowed = false;
      for (let p: Element | null = el; p && p !== document.body && !allowed; p = p.parentElement) {
        const style = getComputedStyle(p);
        allowed = style.textOverflow === "ellipsis" || !["", "none"].includes(style.getPropertyValue("-webkit-line-clamp"));
        if (allowed) break;
        across &&= !scrolls(style.overflowX);
        down &&= !scrolls(style.overflowY);
        const edge = rect(p);
        const cutAcross = across && style.overflowX !== "visible" && boxes.some((b) => b.left < edge.l - 1.5 || b.right > edge.r + 1.5);
        const cutDown = down && style.overflowY !== "visible" && boxes.some((b) => b.top < edge.t - 1.5 || b.bottom > edge.b + 1.5);
        if (cutAcross || cutDown) {
          out.push(`${name(el)} has clipped text`);
          break;
        }
      }
    }
  };

  // 7. No keyboard hints and no rotate prompt.
  const keyboardHints = () => {
    const texts = all.flatMap((el) => [
      ...ownText(el).map((n) => n.textContent!.trim()),
      ...(field(el) && el.getAttribute("placeholder") ? [el.getAttribute("placeholder")!] : []),
    ]);
    const joined = texts.join(" ").replace(/\s+/g, " ");
    const rotate = /rotate your device/i.exec(joined);
    if (rotate) out.push(`rotate prompt "${rotate[0]}"`);
    for (const pattern of [
      /\bhit tab\b/i,
      /\besc\b/i,
      /\bclick\b/i,
      /\bpress (?:(?:the|any) )?(?:tab|escape|enter|return|space(?:bar)?|shift|ctrl|control|alt|arrows?|key)\b/i,
      /\b[Pp](?:ress|RESS) [A-Z0-9]\b/,
    ]) {
      const hit = pattern.exec(joined);
      if (hit) out.push(`keyboard hint "${hit[0]}"`);
    }
    for (const one of texts) {
      const key = /^([EQ])$|[[(]([EQ])[\])]/.exec(one);
      if (key) out.push(`keyboard hint "${key[1] ?? key[2]}"`);
    }
  };

  // 8. The boss stays at least 96px tall, and only what "Over the boss" lists may cover it.
  const bossVisible = () => {
    const paints = (el: Element) => {
      if (["IMG", "CANVAS", "VIDEO", "svg", "INPUT", "BUTTON"].includes(el.tagName) || ownText(el).length) return true;
      const style = getComputedStyle(el);
      const solid = (colour: string) => colour !== "transparent" && !/, 0\)$/.test(colour);
      return (
        solid(style.backgroundColor) ||
        style.backgroundImage !== "none" ||
        (parseFloat(style.borderTopWidth) > 0 && solid(style.borderTopColor))
      );
    };
    // Layers over the boss let taps through, which would hide them from the hit test below.
    const force = document.createElement("style");
    force.textContent = "* { pointer-events: auto !important; }";
    document.head.appendChild(force);
    for (const sprite of withId("sprite-box")) {
      const height = sprite.getBoundingClientRect().height;
      if (height < 95.5) out.push(`sprite-box is ${round(height)}px tall, under 96`);
      const area = clip(sprite, "all");
      const reported: Element[] = [];
      for (const el of all) {
        if (nest(el, sprite) || el.closest("[data-over-boss]") || reported.some((r) => r.contains(el))) continue;
        const box = clip(el, "all");
        if (!meets(area, box)) continue;
        // A marked box may not even reach into the sprite box from underneath.
        if (!listed.includes(el)) {
          if (!paints(el)) continue;
          const both = common(area, box);
          const stack = document.elementsFromPoint((both.l + both.r) / 2, (both.t + both.b) / 2);
          const above = stack.indexOf(el);
          const boss = stack.findIndex((s) => sprite.contains(s));
          if (above < 0 || (boss >= 0 && boss < above)) continue;
        }
        reported.push(el);
        out.push(`sprite-box is covered by ${name(el)}`);
      }
    }
    force.remove();
  };

  // 9. Discussion: the votes list keeps 88px and the action row is one 48px row.
  const discussion = () => {
    for (const el of withId("votes-list")) {
      const height = el.getBoundingClientRect().height;
      if (height < 87.5) out.push(`votes-list is ${round(height)}px tall, under 88`);
    }
    for (const el of withId("action-row")) {
      const height = el.getBoundingClientRect().height;
      if (Math.abs(height - 48) > 0.5) out.push(`action-row is ${round(height)}px tall, not 48`);
    }
  };

  // 10. The hero line's contents stay inside its band.
  const heroBand = () => {
    for (const line of withId("hero-line")) {
      const reported: Element[] = [];
      for (const el of all) {
        if (el === line || !line.contains(el) || el.closest("[data-over-boss]")) continue;
        if (reported.some((r) => r.contains(el))) continue;
        const box = clip(el, "all", line);
        if (empty(box)) continue;
        const [side, by] = sticksOut(box, rect(line));
        if (by <= 0.5) continue;
        reported.push(el);
        out.push(`hero-line: ${name(el)} sticks out of its band by ${round(by)}px (${side})`);
      }
    }
  };

  overlaps();
  onScreen();
  tappable();
  targetSize();
  pageScroll();
  text();
  keyboardHints();
  bossVisible();
  discussion();
  heroBand();
  return out;
}

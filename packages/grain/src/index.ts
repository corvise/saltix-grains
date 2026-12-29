/**
 * `@saltix/grain`: the bridge between a grain and the Saltix wallet it runs in
 * (Saltix 12-grains §5, docs/protocol/grains.md: bridge version 1; the chat, 22-grain-chats §5, version 2; the page's frame, its
 * insets and the wallet's controls, and the app's own manage page, version 3: `grain.layout()`, `grain.manage.open()`; the
 * camera, the microphone and the location, version 4; the app's folder of the person's cloud, version 5: `grain.files`,
 * `grain.cloud`, and the person's own database of the app on them, `grain.db`; an address and signatures on other EVM
 * networks, version 6: `grain.evm`, and a provider of EIP-1193 on them, `grain.evm.provider`).
 *
 * In a wallet the page has `window.saltix`, defined before its scripts run; in the simulator
 * (an iframe named `saltix-simulator`) requests go to the simulator page instead. Outside both,
 * `inWallet()` is false, and `appLink()` gives the link that opens the app in Saltix or says where Saltix is had — its
 * text the app's address, `appAddress()` (a grain not in the network, by its manifest's place: `walletLink()`).
 *
 * Every method returns a promise that rejects with a `GrainError` carrying the wallet's code.
 */
import { type EvmAccounts, type EvmProvider, type EvmProviderOptions, announceEvm, evmProvider, evmSigning } from "./evm.js";
import { ErrorCode, GrainError, hex, unhex } from "./wire.js";

export { ErrorCode, GrainError } from "./wire.js";
export {
  EvmNodeError, announceEvm, evmProvider,
  type EvmAccount, type EvmAccounts, type EvmMessage, type EvmNumber, type EvmProvider, type EvmProviderOptions, type EvmSigned,
  type EvmTransaction, type EvmTypedData, type EvmWallet,
} from "./evm.js";

/** The bridge version from which the wallet gives an address and signatures on other EVM networks: `grain.evm`. */
export const EVM_BRIDGE = 6;

// ── the page's frame (12-grains §5, §7; bridge version 3) ──
//
// Saltix opens every grain as a full app, its own controls (`⌄ | ⋯` for an app it keeps running, `⋯ | ✕` for a draft)
// floating in the top right corner, and lays the page
// out as browsers do: inside the safe area by default (below the status bar, a cutout and a band that holds the
// controls; above the navigation bar or gesture area and the keyboard), edge to edge only for a page that declares
// `viewport-fit=cover` in its viewport meta (`viewportFitCover`). Such a page keeps its text and controls inside the safe
// area, and every tappable element out of the controls' box. Saltix sets the CSS variables (`LAYOUT_VARIABLES`) on the
// page's `:root` itself; what the page reads, and every fallback, is decided in one place (`layoutOf`):
// - Saltix with bridge 3 or newer: the wallet's `safe_area` and `controls` (0 and none inside the safe area);
// - Saltix with bridge 1 or 2: its header sits above the page, so nothing of the page is under the system's bars: a
//   safe area of 0 and no controls;
// - a plain browser (no wallet): the browser's own insets (`env(safe-area-inset-*)`) and no controls.
// In CSS pixels, which equal dp in a grain's view. This file is copied whole into projects (`grain init`): it stays one
// module.

/** How far the status bar, the navigation bar and a display cutout reach into the page from each edge. */
export interface SafeArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** The wallet's controls over the page: `top` from the page's top edge, `right` from its right edge. */
export interface Controls {
  top: number;
  right: number;
  width: number;
  height: number;
}

/** Where the page is drawn, and what is over it. */
export interface Layout {
  safeArea: SafeArea;
  /** The wallet's controls over the page, or null where there are none (a page inside the safe area, Saltix bridge 1–2,
   *  a plain browser). */
  controls: Controls | null;
  /** Where the values come from: Saltix with bridge 3 or newer (`wallet`), an older Saltix (`legacy`), or no wallet
   *  (`browser`). */
  source: "wallet" | "legacy" | "browser";
}

/** What the wallet answers in `grain_info` and in the `insets` event, as far as the layout reads it. */
export interface LayoutInfo {
  bridge?: number;
  safe_area?: Partial<SafeArea> | null;
  controls?: Partial<Controls> | null;
}

/**
 * The wallet's controls (12-grains §7, §11): two 48 dp targets — Minimize then ⋯ where the wallet keeps grains running,
 * ⋯ then ✕ where it does not (a draft) —, in a box 96 × 48 dp, 8 dp from the right inset and 4 dp below the top inset.
 */
export const CONTROLS_BOX = { width: 96, height: 48, right: 8, below: 4 } as const;

/** The first bridge version that tells the page its frame (`safe_area` with its four sides, `controls`, `insets`). */
export const FULL_SCREEN_BRIDGE = 3;

/** The band above a page inside the safe area (12-grains §7, §11): the controls' box and 4 px above and below it. */
export const BAND = CONTROLS_BOX.below + CONTROLS_BOX.height + CONTROLS_BOX.below;

/** ASCII letters in lower case, nothing else changed: the viewport meta's keys and values compare so (12-grains §7). */
const asciiLower = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

/**
 * Whether a viewport meta's `content` asks Saltix to draw the page edge to edge (12-grains §7), as Saltix reads it: split
 * at commas, semicolons and whitespace into `key=value` pairs (whitespace allowed around `=`), keys and values ASCII
 * case-insensitive, the last `viewport-fit` deciding; only `cover` is edge to edge. No meta (`null`) is not.
 */
export function viewportFitCover(content: string | null | undefined): boolean {
  if (content == null) return false;
  let fit: string | null = null;
  for (const m of content.matchAll(/([^\s,;=]+)\s*=\s*([^\s,;=]*)/g)) {
    if (asciiLower(m[1]!) === "viewport-fit") fit = m[2]!;
  }
  return fit !== null && asciiLower(fit) === "cover";
}

/** The content of a document's last viewport meta, or null when it has none. */
export function viewportOf(doc: { querySelectorAll?(selector: string): ArrayLike<{ getAttribute(name: string): string | null }> } | undefined): string | null {
  const metas = doc?.querySelectorAll?.('meta[name="viewport" i]');
  if (!metas || metas.length === 0) return null;
  return metas[metas.length - 1]!.getAttribute("content") ?? "";
}

/** The system's UI over a window, CSS px: `bars` from each edge (status and navigation bars, a cutout, the gesture
 *  area), an open `keyboard` from the bottom, the largest radius of the screen's corners on its top and bottom edges. */
export interface SystemInsets {
  bars: SafeArea;
  keyboard?: number;
  cornerTop?: number;
  cornerBottom?: number;
}

/** A page's frame as Saltix lays it out: `view`, how far the page's viewport is inset in the window; `safe_area` and
 *  `controls`, what the page is told; `capsule`, where the controls are drawn, from the window's top and right edges. */
export interface Frame {
  cover: boolean;
  view: SafeArea;
  safe_area: SafeArea;
  controls: Controls | null;
  capsule: Controls;
}

/** ⌈r · (1 − 1/√2)⌉: how deep a rounded corner of radius `r` reaches in at its arc's 45° point (12-grains §11). */
export const cornerDepth = (r: number): number => (r > 0 ? Math.ceil(r * (1 - Math.SQRT1_2) - 1e-9) : 0);

/**
 * The frame Saltix gives a page under `system`: edge to edge when it declared `viewport-fit=cover` (`cover`), inside the
 * safe area and below the band otherwise. The controls sit at one place in the window in both. For tools that play the
 * wallet (the simulator, `grain dev`): the same rule as Saltix's.
 */
export function frameFor(system: SystemInsets, cover: boolean): Frame {
  const b = system.bars;
  const s: SafeArea = {
    top: Math.max(length(b.top), cornerDepth(length(system.cornerTop))),
    bottom: Math.max(length(b.bottom), cornerDepth(length(system.cornerBottom))),
    left: length(b.left),
    right: length(b.right),
  };
  const keyboard = length(system.keyboard);
  const capsule = controlsFor(s);
  if (cover) {
    return {
      cover: true, view: { top: 0, bottom: keyboard, left: 0, right: 0 },
      safe_area: { ...s, bottom: Math.max(0, s.bottom - keyboard) }, controls: capsule, capsule,
    };
  }
  return {
    cover: false, view: { top: s.top + BAND, bottom: Math.max(s.bottom, keyboard), left: s.left, right: s.right },
    safe_area: { ...ZERO }, controls: null, capsule,
  };
}

// ── the colours around a page (12-grains §7), for tools that play the wallet: the same order as Saltix's ──

/** What Saltix reads of a page for its colour (its frame script, 12-grains §7), as plain values. */
export interface PageLook {
  /** The page's `<meta name="theme-color">` elements in document order: their `content`, and whether their `media`
   *  matches (true for one without a `media`). */
  themeColors: readonly { content: string | null; matches: boolean }[];
  /** Whether the document has a body yet: until it has, only a theme-color says anything. */
  body: boolean;
  /** The computed `background-color` of `<body>` and of `<html>`. */
  bodyBackground?: string | null;
  rootBackground?: string | null;
  /** The computed `color-scheme` of `<html>`, and whether the reader's system prefers a dark one. */
  colorScheme?: string | null;
  prefersDark?: boolean;
}

/**
 * The page's colour as Saltix takes it (12-grains §7): the first theme-color whose `media` matches and which is a valid,
 * opaque colour, else the background of `<body>`, then of `<html>`, else the canvas the page is drawn on (`#121212` for
 * a dark `color-scheme`, or a light and dark one read dark, `#ffffff` otherwise); null while there is no body to tell.
 * `opaque` reads a CSS colour as the browser does: `#rrggbb` in lower case when it is valid and opaque, else null (in a
 * page, a canvas's `fillStyle`, as Saltix's own script does).
 */
export function pageColorOf(page: PageLook, opaque: (css: string) => string | null): string | null {
  for (const meta of page.themeColors) {
    if (!meta.matches || !meta.content) continue;
    const color = opaque(meta.content);
    if (color) return color;
  }
  if (!page.body) return null;
  const background = (page.bodyBackground ? opaque(page.bodyBackground) : null) ?? (page.rootBackground ? opaque(page.rootBackground) : null);
  if (background) return background;
  const scheme = page.colorScheme ?? "";
  const dark = /\bdark\b/.test(scheme) && (!/\blight\b/.test(scheme) || page.prefersDark === true);
  return dark ? "#121212" : "#ffffff";
}

/** What the wallet draws around a page in its colours (12-grains §7); null: the wallet's own background, or icons by its
 *  theme. */
export interface FrameColors {
  /** The band above a page inside the safe area: `grain_setHeader`'s colour, else the page's. */
  band: string | null;
  /** The margins around a page inside the safe area: the page's colour. */
  around: string | null;
  /** Whether the status bar's icons and the controls are drawn for a dark colour at the top (the band's). */
  topDark: boolean | null;
  /** Whether the navigation bar's icons are drawn for a dark page. */
  bottomDark: boolean | null;
}

/** sRGB decoded, as Android's `Color.luminance()`: below one half is dark. */
function isDark(color: string): boolean {
  const n = parseInt(color.slice(1, 7), 16);
  const linear = (c: number) => {
    const x = c / 255;
    return x >= 0.04045 ? ((x + 0.055) / 1.055) ** 2.4 : x / 12.92;
  };
  return 0.2126 * linear((n >> 16) & 255) + 0.7152 * linear((n >> 8) & 255) + 0.0722 * linear(n & 255) < 0.5;
}

/**
 * The wallet's colours around a page, as Saltix draws them (its Android app's frame): `header` is the colour the page
 * last gave with `grain_setHeader` (it holds until the next call, whatever the page's head says meanwhile), `page` its
 * own colour (`pageColorOf`), each `#rrggbb` or null.
 */
export function frameColors(header: string | null, page: string | null): FrameColors {
  const top = header ?? page;
  return { band: top, around: page, topDark: top === null ? null : isDark(top), bottomDark: page === null ? null : isDark(page) };
}

/** The CSS custom properties `grain.layout()` sets on `:root`, in pixels. */
export const LAYOUT_VARIABLES = {
  safeTop: "--saltix-safe-top",
  safeBottom: "--saltix-safe-bottom",
  safeLeft: "--saltix-safe-left",
  safeRight: "--saltix-safe-right",
  controlsTop: "--saltix-controls-top",
  controlsRight: "--saltix-controls-right",
  controlsWidth: "--saltix-controls-width",
  controlsHeight: "--saltix-controls-height",
} as const;

const ZERO: SafeArea = { top: 0, bottom: 0, left: 0, right: 0 };

/** Where Saltix draws its controls over a page whose insets are `safeArea`: what a wallet reports as `controls`. For
 *  tools that play the wallet (the simulator, `grain dev`). */
export function controlsFor(safeArea: SafeArea): Controls {
  return { top: safeArea.top + CONTROLS_BOX.below, right: safeArea.right + CONTROLS_BOX.right, width: CONTROLS_BOX.width, height: CONTROLS_BOX.height };
}

/** A length the wallet gave: a finite number of 0 or more, anything else 0 (a field it does not give is 0). */
const length = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/**
 * The layout from what the wallet answered (`grain_info`, or an `insets` event with the bridge it came under), or from
 * nothing (`info` null: no wallet) with the browser's own insets. Every fallback is here, and nowhere else.
 */
export function layoutOf(info: LayoutInfo | null, insets: SafeArea = ZERO): Layout {
  if (info === null) return { safeArea: { ...insets }, controls: null, source: "browser" };
  if ((info.bridge ?? 1) < FULL_SCREEN_BRIDGE) return { safeArea: { ...ZERO }, controls: null, source: "legacy" };
  const s = info.safe_area ?? {};
  const c = info.controls;
  return {
    safeArea: { top: length(s.top), bottom: length(s.bottom), left: length(s.left), right: length(s.right) },
    controls: c ? { top: length(c.top), right: length(c.right), width: length(c.width), height: length(c.height) } : null,
    source: "wallet",
  };
}

const px = (n: number) => `${n}px`;

/** The values `grain.layout()` gives the CSS variables: pixels, or in a plain browser the browser's own insets, so that
 *  they follow its viewport without a script. Controls that are not there are 0. */
export function cssVariables(layout: Layout): Record<string, string> {
  const v = LAYOUT_VARIABLES;
  const s = layout.safeArea;
  const c = layout.controls ?? { top: 0, right: 0, width: 0, height: 0 };
  const safe: Record<keyof SafeArea, string> = layout.source === "browser"
    ? { top: "env(safe-area-inset-top, 0px)", bottom: "env(safe-area-inset-bottom, 0px)", left: "env(safe-area-inset-left, 0px)", right: "env(safe-area-inset-right, 0px)" }
    : { top: px(s.top), bottom: px(s.bottom), left: px(s.left), right: px(s.right) };
  return {
    [v.safeTop]: safe.top, [v.safeBottom]: safe.bottom, [v.safeLeft]: safe.left, [v.safeRight]: safe.right,
    [v.controlsTop]: px(c.top), [v.controlsRight]: px(c.right), [v.controlsWidth]: px(c.width), [v.controlsHeight]: px(c.height),
  };
}

/** The variables of `layout` as one `:root` rule, as `layoutSheet` writes it. */
export function layoutCss(layout: Layout): string {
  return `:root{${Object.entries(cssVariables(layout)).map(([name, value]) => `${name}:${value}`).join(";")}}`;
}

/** Where `grain.layout()` keeps its CSS variables: `set` replaces them with a layout's, `remove` takes them away for good. */
export interface LayoutSheet {
  set(layout: Layout): void;
  remove(): void;
}

interface StyleElement {
  textContent: string | null;
  isConnected?: boolean;
  setAttribute(name: string, value: string): void;
  remove(): void;
}

interface SheetDoc {
  adoptedStyleSheets?: ArrayLike<unknown> | null;
  head?: { appendChild(node: unknown): unknown } | null;
  documentElement?: { appendChild?(node: unknown): unknown } | null;
  createElement?(tag: string): StyleElement;
}

/**
 * A stylesheet of the page's own for the CSS variables, never `:root`'s inline style (12-grains §5, §7). Saltix sets
 * the variables on `:root` itself and keeps them current, and its values win over the page's own stylesheets, so these
 * count only where it sets none (a web wallet, an older Saltix, a plain browser), and never hide a value it sets later.
 * Inline values would beat Saltix's, and outlive `stop()`.
 *
 * It is a constructed sheet, first in `document.adoptedStyleSheets`: every sheet after it in the list (Saltix's among
 * them) wins over it, and it wins over the page's `<style>` and `<link>` sheets (their fallbacks for a plain browser);
 * a page's CSP does not refuse it. A browser without constructed sheets gets a `<style data-saltix-layout>` at the end
 * of the head. `remove()` takes away that sheet or element, and nothing else.
 */
export function layoutSheet(): LayoutSheet {
  const g = globalThis as unknown as { document?: SheetDoc; CSSStyleSheet?: new () => { replaceSync(text: string): void } };
  let sheet: { replaceSync(text: string): void } | null = null;
  let element: StyleElement | null = null;
  // Constructed sheets until one fails here (another document's constructor, an old browser): then the <style> alone.
  let adopt = true;
  let removed = false;
  return {
    set(layout) {
      const doc = g.document;
      if (removed || !doc) return;
      const css = layoutCss(layout);
      if (adopt && doc.adoptedStyleSheets != null && typeof g.CSSStyleSheet === "function") {
        try {
          sheet ??= new g.CSSStyleSheet();
          sheet.replaceSync(css);
          const list = Array.from(doc.adoptedStyleSheets);
          // Put back first if the page replaced the list: below the wallet's sheet again.
          if (!list.includes(sheet)) doc.adoptedStyleSheets = [sheet, ...list];
          return;
        } catch {
          sheet = null;
          adopt = false;
        }
      }
      if (element?.isConnected === false) element = null;
      if (!element) {
        const parent = doc.head ?? doc.documentElement;
        if (!doc.createElement || !parent?.appendChild) return;
        element = doc.createElement("style");
        element.setAttribute("data-saltix-layout", "");
        parent.appendChild(element);
      }
      element.textContent = css;
    },
    remove() {
      removed = true;
      const doc = g.document;
      if (sheet && doc?.adoptedStyleSheets != null) {
        const list = Array.from(doc.adoptedStyleSheets);
        if (list.includes(sheet)) doc.adoptedStyleSheets = list.filter((s) => s !== sheet);
      }
      element?.remove();
      sheet = null;
      element = null;
    },
  };
}

interface Doc {
  body?: { appendChild(node: unknown): unknown };
  createElement?(tag: string): { style: { cssText: string }; remove(): void };
}

/** The browser's own insets in pixels, measured where there is a document (0 elsewhere). */
export function browserInsets(): SafeArea {
  const g = globalThis as unknown as { document?: Doc; getComputedStyle?: (e: unknown) => Record<string, string> };
  const d = g.document;
  if (!d?.body || !d.createElement || typeof g.getComputedStyle !== "function") return { ...ZERO };
  const probe = d.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;" +
    "padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
  d.body.appendChild(probe);
  const style = g.getComputedStyle(probe);
  const read = (v: string | undefined) => length(parseFloat(v ?? ""));
  const out = { top: read(style.paddingTop), bottom: read(style.paddingBottom), left: read(style.paddingLeft), right: read(style.paddingRight) };
  probe.remove();
  return out;
}

export type Theme = "dark" | "light";
export type Network = "mainnet" | "testnet" | "devnet";

export interface GrainInfo {
  slug: string;
  version: number;
  form: "hosted" | "sealed";
  /** How the wallet sees the grain: on its verified list, in the network's registry, or neither (12-grains §9). */
  listing: "verified" | "listed" | "unlisted";
  host: string;
  host_version: string;
  bridge: number;
  language: string;
  theme: Theme;
  /** How far the system's UI reaches into the page (bridge 3; `left` and `right` from bridge 3): 0 inside the safe area,
   *  the real reach for a page that declared `viewport-fit=cover`, and 0 in bridge 1–2, whose header sits above the
   *  page. Read it through `grain.layout()`, which takes a missing field as 0. */
  safe_area: SafeArea;
  /** The wallet's controls over the page (bridge 3): keep every tappable element out of this box. Null inside the safe
   *  area (they sit in the band above the page), absent before bridge 3. */
  controls?: Controls | null;
  network: Network;
  start: string | null;
}

/** What `login` returns: check it on your server (`@saltix/grain-server`). */
export interface Login {
  /** The user's key in this grain, hex. */
  key: string;
  signature: string;
  /** Unix ms the wallet signed at. */
  at: number;
  origin: string;
  /**
   * The account's member proof (hex of its Borsh) when it is on the grain's team or a private grain's member, `null`
   * for anyone else (12-grains §5.1a). Absent from Saltix 0.1.53 and older, which attach none: forward it as it came,
   * absent included, so your server tells the two apart.
   */
  member?: string | null;
}

/** What a signed-in account may do, by the grain's registry (12-grains §5.1a): its owner, a developer, a viewer, a
 *  private grain's user, or `none` (anyone else, and anyone whose wallet proved nothing). */
export type Rights = "owner" | "developer" | "viewer" | "user" | "none";

/** The rights of the grain's team: its owner, developers and viewers. */
export const TEAM: readonly Rights[] = ["owner", "developer", "viewer"];

/** What `signIn` resolved with. */
export interface SignIn {
  /** Whether your server gave a session (its `signed_in`). */
  signedIn: boolean;
  /** What the account may do, as your server read the registry (its `rights`; `none` when it said nothing). */
  rights: Rights;
  /** The wallet attaches no member proofs (Saltix 0.1.53 and older): `none` may be a member it cannot show. Ask to update
   *  Saltix; never say the app is not for them. */
  legacy: boolean;
  /** Your server's whole answer: a session token, your own fields. */
  answer: Record<string, unknown>;
}

/** What a page shows once its sign-in resolved (`gateOf`): the app, a refusal page, the update to ask for, that the user
 *  declined to sign in, that it is not in a wallet, or that the sign-in failed (try again). */
export type Gate = "open" | "refused" | "update" | "declined" | "outside" | "failed";

/**
 * What a page that is for `admits` only shows (`TEAM` for its team; add `"user"` for a private grain's users, `"none"`
 * for anyone signed in), from its sign-in's outcome (`signIn`'s result, or what it rejected with): `open` for a
 * signed-in account whose rights are among `admits`; `update` for an older Saltix that cannot prove membership;
 * `refused` for anyone else; `declined`, `outside` and `failed` for a sign-in that did not happen. Until it is known, a
 * page shows only a splash: check first, render after.
 */
export function gateOf(outcome: SignIn | unknown, admits: readonly Rights[]): Gate {
  if (outcome instanceof GrainError) {
    if (outcome.code === ErrorCode.UserRejected) return "declined";
    if (outcome.code === ErrorCode.NoWallet) return "outside";
    return "failed";
  }
  const s = outcome as Partial<SignIn> | null;
  if (!s || typeof s !== "object" || typeof s.signedIn !== "boolean" || typeof s.rights !== "string") return "failed";
  if (s.signedIn && admits.includes(s.rights)) return "open";
  if (s.legacy && s.rights === "none") return "update";
  return "refused";
}

export type PayRequest =
  | { invoice: string }
  | { to: string; asset?: "SALT" | "WORK"; amount: string; memo?: string };

export interface Paid {
  id: string;
  status?: "unknown" | "already_sent";
}

export type Haptic = "light" | "medium" | "heavy" | "success" | "warning" | "error" | "selection";

/** Where the camera, the microphone or the location stands for the page (12-grains §6.1; bridge version 4): `granted`
 *  (allowed — kept, or for this time — with the phone's own permission held), `ask` (the wallet will ask the person, or
 *  the phone its own permission, at the page's next `getUserMedia` or `geolocation`), `denied` (the person said no:
 *  only the app's Access in the wallet changes it), `undeclared` (the manifest does not list it: refused at once). */
export type AccessState = "granted" | "ask" | "denied" | "undeclared";
export interface Permissions {
  camera: AccessState;
  microphone: AccessState;
  location: AccessState;
}

/** The bridge version from which the wallet answers `getUserMedia` and `geolocation` by 12-grains §6.1 and tells
 *  where each stands (`grain.permissions`). */
export const ACCESS_BRIDGE = 4;

export interface Events {
  theme: { theme: Theme };
  /** The app came onto the screen or left it. Leaving, the wallet ends every capture of the camera or a microphone the
   *  page holds (12-grains §6.1): ask again when it is shown. */
  visibility: { visible: boolean };
  /** The person changed the app's Access in the wallet (bridge 4): where each kind stands now. */
  permissions: Permissions;
  /** The page's insets or the wallet's controls changed (bridge 3): the phone turned, unfolded or folded, the window
   *  resized, a keyboard opened or closed, the page's frame changed. `grain.layout()` follows it. */
  insets: { safe_area: SafeArea; controls: Controls | null };
  /** A frame to the grain's alias at the relay (`relay.open`), opened by the wallet: `payload` is hex. */
  relay: { from: string; payload: string };
  /** An entry of the app's folder changed (bridge 5): a write's or a fetch's progress (`done` of `total` bytes), its
   *  bytes here (`here`), where the network stands with them (`kept`), or a change another device of the person made. */
  files: FilesEvent;
  /** The person's address on other EVM networks, or what they agreed to of it, changed (bridge 6): what
   *  `grain.evm.account()` answers from now on. */
  evm: EvmAccounts;
}

const RIGHTS: readonly Rights[] = ["owner", "developer", "viewer", "user", "none"];

/** The sections of the app's manage page a grain may open it at (`grain.manage.open`, 12-grains §5). */
export const MANAGE_SECTIONS = ["members"] as const;
export type ManageSection = (typeof MANAGE_SECTIONS)[number];

/** The most a frame through the relays carries, in bytes (12-grains §11). */
export const MAX_RELAY_PAYLOAD = 48_000;

// ── The app's folder of the person's cloud (Saltix 65-cloud §7; bridge version 5) ──
//
// What an app keeps of one person beyond its records — pictures, documents, its database's logs — is in that person's
// cloud, in the app's own folder, sealed under the person's keys: the app reaches that folder alone, and its owner holds
// nothing of it. A page writes a file in pieces (binary messages) and reads it at its own origin's reserved path, as
// any resource of the page.

/** The bridge version from which the wallet keeps the app's files in the person's cloud: `grain.files`, `grain.cloud`,
 *  and `grain.db` on them. An older wallet answers `Unsupported` (4200). */
export const FILES_BRIDGE = 5;

/** A write's piece at most, and its head (the write, 16 bytes, and the offset, 8 bytes big-endian) (65-cloud §7.1). */
const FILE_PIECE = 1 << 20;
const FILE_HEAD = 16 + 8;
/** Where a page reads a file of its folder, and one the person picked from the cloud, at its own origin. */
const FILES_AT = "/.well-known/saltix-files/";
const CLOUD_AT = "/.well-known/saltix-cloud/";

/** Where the network stands with an entry's bytes: kept, being sent, waiting to be sent, or past the person's storage. */
export type FileKept = "kept" | "sending" | "waiting" | "quota";

/** An entry of the app's folder (`grain.files.list`). */
export interface FileEntry {
  /** From the app's folder down, its names joined by `/`. */
  path: string;
  kind: "file" | "folder";
  /** Bytes; 0 of a folder. */
  size: number;
  /** A file's media type; "" of a folder. */
  type: string;
  /** Unix ms: a file's bytes', a folder's name's or place's. */
  modified: number;
  /** This device holds the bytes. */
  here: boolean;
  kept: FileKept;
}

/** A page of a folder's entries, and the cursor of the next (`null` at the last). */
export interface FilesPage {
  files: FileEntry[];
  next: string | null;
}

/** The bytes of the app's folder, its allowance, and what it may still put now — nothing of the rest of the person's
 *  storage. */
export interface FilesUsage {
  used: number;
  allowance: number;
  room: number;
}

/** A file the person picked from their cloud for the app (`grain.cloud.pick`): read it at `grain.cloud.url(token)`
 *  while the app runs; it is read and never changed. */
export interface CloudFile {
  token: string;
  name: string;
  size: number;
  type: string;
}

/** The `files` event (bridge 5). */
export interface FilesEvent {
  path: string;
  kept?: FileKept;
  here?: boolean;
  done?: number;
  total?: number;
}

/**
 * A path as the wallet takes it: its names in NFC (65-cloud §3), so that what one device wrote another reads by the same
 * words whatever its keyboard composed. The wallet refuses a path that is not one (`InvalidParams`): 1 to 16 names of
 * 1–255 bytes, at most 1 024 bytes, no `/` or `\` inside a name, never `.` or `..`.
 */
export const filePath = (path: string): string => path.normalize("NFC");

/** The address of a file of the app's folder at the page's own origin: an `<img>`, a `<video>` or a `fetch` reads it. */
export const fileUrl = (path: string): string => FILES_AT + filePath(path).split("/").map(encodeURIComponent).join("/");

/** One binary message of a write's piece (65-cloud §7.1). */
function filePiece(write: string, offset: number, bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(FILE_HEAD + bytes.length);
  out.set(unhex(write), 0);
  new DataView(out.buffer).setBigUint64(16, BigInt(offset));
  out.set(bytes, FILE_HEAD);
  return out;
}

/** What a page writes, as its size, its type and its bytes a piece at a time. */
interface Body {
  size: number;
  type: string;
  piece(start: number, end: number): Promise<Uint8Array>;
}

function bodyOf(data: Blob | ArrayBuffer | ArrayBufferView | string): Body {
  if (typeof data === "string") {
    const bytes = new TextEncoder().encode(data);
    return { size: bytes.length, type: "text/plain", piece: async (a, b) => bytes.subarray(a, b) };
  }
  if (typeof Blob !== "undefined" && data instanceof Blob) {
    return { size: data.size, type: data.type.split(";")[0] ?? "", piece: async (a, b) => new Uint8Array(await data.slice(a, b).arrayBuffer()) };
  }
  const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array((data as ArrayBufferView).buffer, (data as ArrayBufferView).byteOffset, (data as ArrayBufferView).byteLength);
  return { size: bytes.length, type: "", piece: async (a, b) => bytes.subarray(a, b) };
}

async function writePiece(p: Provider, write: string, offset: number, bytes: Uint8Array): Promise<void> {
  try {
    await p.write!(write, offset, bytes);
  } catch (e) {
    if (e instanceof GrainError) throw e;
    const err = e as { code?: number; message?: string };
    throw new GrainError(typeof err.code === "number" ? err.code : ErrorCode.Failed, err.message ?? String(e));
  }
}

interface Provider {
  request(args: { method: string; params?: object }): Promise<unknown>;
  on?(event: string, handler: (data: unknown) => void): void;
  off?(event: string, handler: (data: unknown) => void): void;
  /** A piece of a write `grain_files_put` opened, as one binary message (bridge 5); resolves once the wallet holds it. */
  write?(write: string, offset: number, bytes: Uint8Array): Promise<void>;
  isGrain?: boolean;
}

/** The simulator's frame name: requests then go to the parent page. */
export const SIMULATOR_FRAME = "saltix-simulator";

function simulatorProvider(): Provider | null {
  const w = globalThis as unknown as Window;
  if (typeof w.parent === "undefined" || w.parent === w || w.name !== SIMULATOR_FRAME) return null;
  let next = 0;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  const listeners = new Map<string, Set<(data: unknown) => void>>();
  w.addEventListener("message", (event: MessageEvent) => {
    if (event.source !== w.parent) return;
    const m = event.data as { saltixSim?: number; id?: number; result?: unknown; error?: { code: number; message: string; data?: Record<string, unknown> }; event?: string; data?: unknown };
    if (!m || m.saltixSim !== 1) return;
    if (m.event) {
      listeners.get(m.event)?.forEach((h) => h(m.data));
      return;
    }
    const p = m.id === undefined ? undefined : pending.get(m.id);
    if (!p) return;
    pending.delete(m.id!);
    if (m.error) p.reject(new GrainError(m.error.code, m.error.message, m.error.data));
    else p.resolve(m.result);
  });
  return {
    isGrain: true,
    request: ({ method, params }) =>
      new Promise((resolve, reject) => {
        const id = ++next;
        pending.set(id, { resolve, reject });
        // Saltix knows when the user last touched the app; across frames the simulator cannot see it, so the page says
        // whether its tap is still fresh (the browser's transient activation, about 5 seconds), or null.
        const activation = (globalThis.navigator as { userActivation?: { isActive: boolean } } | undefined)?.userActivation?.isActive ?? null;
        w.parent.postMessage({ saltixSim: 1, id, method, params: params ?? {}, activation }, "*");
      }),
    // A piece goes to the simulator as the wallet takes it, one binary message: its bytes moved, never copied.
    write: (write, offset, bytes) =>
      new Promise((resolve, reject) => {
        const id = ++next;
        pending.set(id, { resolve: () => resolve(), reject });
        const message = filePiece(write, offset, bytes);
        w.parent.postMessage({ saltixSim: 1, id, piece: message.buffer }, "*", [message.buffer]);
      }),
    on: (event, handler) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(handler);
    },
    off: (event, handler) => listeners.get(event)?.delete(handler),
  };
}

let cached: Provider | null | undefined;

function provider(): Provider | null {
  if (cached !== undefined) return cached;
  const w = globalThis as unknown as { saltix?: Provider };
  cached = w.saltix?.isGrain ? w.saltix : simulatorProvider();
  return cached;
}

/** For tests: forget the provider found, and the guidance given. */
export function _reset(): void {
  cached = undefined;
  guided = false;
}

/** Whether the page runs in a wallet (or the simulator) that speaks the grain bridge. */
export function inWallet(): boolean {
  return provider() !== null;
}

/** The link that opens the grain whose manifest is at `manifestUrl` in a wallet (12-grains §4). */
export function walletLink(manifestUrl: string, start?: string): string {
  checkStart(start);
  return "salt:grain?manifest=" + encodeURIComponent(manifestUrl) + (start ? "&start=" + start : "");
}

/** Whether `text` is a name of the network — `handleProblem` in @saltix/grain-server, which a page cannot import —: 1 to
 *  32 of `a-z`, `0-9` and `_`, a letter first, no `__` and no `_` at the end. */
const nameOk = (text: string): boolean => /^[a-z][a-z0-9_]{0,31}$/.test(text) && !text.includes("__") && !text.endsWith("_");

/**
 * The address of the app `name`, as a person reads, types and copies it (Saltix 67-sites §3): `chess.salt`,
 * `my-shop.salt` of `my_shop` — a name's `_` is written `-` there —, and with `start` `chess.salt?start=room-7`, which
 * opens the app with it (`grain.info().start`). **An app is written for a person this one way**: `@chess` says an
 * account, whoever holds the name. People type it in the field of Saltix's browser or of its Apps section and tap it in
 * a chat; what they tap anywhere else is `appLink`.
 */
export function appAddress(name: string, start?: string): string {
  if (!nameOk(name)) {
    throw new GrainError(ErrorCode.InvalidParams, "name: a name of the network (1 to 32 of a-z, 0-9 and _, a letter first, no __ and no _ at the end)");
  }
  checkStart(start);
  return name.replace(/_/g, "-") + ".salt" + (start ? "?start=" + start : "");
}

/**
 * The link that carries the app's address to a person wherever they read it — a page of the internet, a post, a letter
 * (67-sites §3.1): `https://saltix.io/open#chess.salt`. Where Saltix is, it opens the app, taken by the system itself or
 * handed over by the page; where it is not, that page of Saltix's site shows the address and says where Saltix is had.
 * The address stands after the `#`, which a browser sends to no server. A link's own text is the address (`appAddress`).
 */
export function appLink(name: string, start?: string): string {
  return "https://saltix.io/open#" + appAddress(name, start);
}

/**
 * The link one program hands another to open a registered grain by its slug (12-grains §4): `salt:grain/<slug>[?start=…]`,
 * which every Saltix reads. No person is shown it, and a tap on it does nothing where no Saltix is: what a person reads
 * is the app's address (`appAddress`), what they tap the link that carries it (`appLink`). A slug of the registry's form
 * before it, which is no name, has this link alone.
 */
export function slugLink(slug: string, start?: string): string {
  // The SDK's one rule of a slug (`slugOk` in @saltix/grain-server, which a page cannot import): a name of the network,
  // or a slug of the registry's form before it.
  if (!nameOk(slug) && !/^[a-z0-9][a-z0-9-]{2,31}$/.test(slug)) {
    throw new GrainError(ErrorCode.InvalidParams, "slug: a name of the network (1 to 32 of a-z, 0-9 and _, a letter first), or 3 to 32 of [a-z0-9-]");
  }
  checkStart(start);
  return "salt:grain/" + slug + (start ? "?start=" + start : "");
}

/**
 * An address in a few characters, as Saltix shows one where no name stands for it (the owner on the Connect sheet,
 * 19-connect §12.1; a contact without a profile): its prefix and kind, 4 characters of the account id, `…`, and the last
 * 6 (`tsalt1qabcd…uvwxyz`). Six at the end, not four: an address ground to look alike at a glance costs about 32^6 tries
 * there instead of 32^4. One too short to shorten is given whole.
 */
export function shortAddress(address: string): string {
  const separator = address.lastIndexOf("1");
  const head = separator >= 1 && separator < address.length - 1 ? separator + 2 + 4 : 8;
  return address.length <= head + 6 + 1 ? address : `${address.slice(0, head)}…${address.slice(-6)}`;
}

/**
 * The link that opens a registered grain's chat (22-grain-chats §6): `salt:grain/<slug>?chat`, with the server key's
 * certificate (the hex your server's `encodeCert` gives) so the wallet starts without fetching it. A grain whose
 * registry record names its server keys (24-app-studio §2) needs no certificate: the wallet writes to the first key.
 */
export function chatLink(slug: string, cert?: string): string {
  const link = slugLink(slug) + "?chat";
  if (cert === undefined) return link;
  if (!/^([0-9a-fA-F]{2})+$/.test(cert)) throw new GrainError(ErrorCode.InvalidParams, "cert: the hex of the certificate's Borsh");
  return link + "&cert=" + base64url(unhex(cert.toLowerCase()));
}

function base64url(bytes: Uint8Array): string {
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function checkStart(start?: string): void {
  if (start !== undefined && !/^[A-Za-z0-9_-]{1,64}$/.test(start)) throw new GrainError(ErrorCode.InvalidParams, "start: 1 to 64 of [A-Za-z0-9_-]");
}

async function call<T>(method: string, params: object = {}): Promise<T> {
  const p = provider();
  if (!p) throw new GrainError(ErrorCode.NoWallet, "not in a Saltix wallet");
  try {
    return (await p.request({ method, params })) as T;
  } catch (e) {
    if (e instanceof GrainError) throw e;
    const err = e as { code?: number; message?: string; data?: unknown };
    const data = typeof err.data === "object" && err.data !== null && !Array.isArray(err.data) ? (err.data as Record<string, unknown>) : undefined;
    throw new GrainError(typeof err.code === "number" ? err.code : ErrorCode.Failed, err.message ?? String(e), data);
  }
}

export const grain = {
  info: () => call<GrainInfo>("grain_info"),
  /**
   * Tell the wallet the page's first screen is drawn (`grain_ready`). It holds nothing and hides nothing: Saltix shows
   * its splash (the app's icon and name) only while the page loads, takes it away once it has loaded, and ignores this
   * call today (12-grains §7); the simulator does the same. A page that checks first shows a splash of its own until its
   * gate decides. Resolves when the wallet answered; rejects with `NoWallet` outside a wallet.
   */
  ready: () => call<null>("grain_ready"),
  close: () => call<null>("grain_close"),
  /** Changes nothing since bridge 3: a grain always opens as a full app. */
  expand: () => call<null>("grain_expand"),
  /** The colour at the top of the page (`#rrggbb`): the wallet draws the status bar's icons and its controls to contrast
   *  with it (bridge 3; before, the colour of its header above the grain). */
  setHeader: (color: string) => call<null>("grain_setHeader", { color }),
  /**
   * The page's frame as Saltix lays it out (12-grains §5, §7): inside the safe area by default, edge to edge with the
   * wallet's controls (`⌄ | ⋯`, or `⋯ | ✕` on a draft) floating in the top right corner for a page that declares
   * `viewport-fit=cover`. Resolves
   * with the safe area and the controls' box, and keeps both current (the `insets` event, window resizes and theme
   * changes), calling `onChange` with each new layout. It gives `:root` `--saltix-safe-top`, `--saltix-safe-bottom`,
   * `--saltix-safe-left`, `--saltix-safe-right`, `--saltix-controls-top`, `--saltix-controls-right`,
   * `--saltix-controls-width` and `--saltix-controls-height`, so CSS alone can keep text inside the safe area and a top
   * bar clear of the controls: the same values Saltix sets itself, which matter where it does not (a web wallet, an older
   * Saltix, a plain browser). They go in a stylesheet below Saltix's own (`layoutSheet`), never in `:root`'s inline
   * style: where Saltix sets a variable, its value always wins, the later ones too. The returned object's fields are the
   * current layout (a destructured copy is not); `stop()` stops following and takes away the variables it set, and only
   * those (Saltix's stay, and keep changing). In a wallet, a page that has not declared `viewport-fit=cover` is told so
   * on the console: it stays inside the safe area, where everything is 0.
   *
   * Outside Saltix bridge 3 it falls back (`layoutOf`): an older Saltix draws its header above the page, so the safe area
   * is 0 and there are no controls; a plain browser gives its own insets (`env(safe-area-inset-*)`) and no controls.
   */
  layout: (onChange?: (layout: Layout) => void): Promise<LayoutWatch> => watchLayout(onChange),
  haptic: (kind: Haptic = "light") => call<null>("grain_haptic", { kind }),
  copy: (text: string) => call<null>("grain_copy", { text }),
  share: (text: string, url?: string) => call<null>("grain_share", url ? { text, url } : { text }),
  /** Open an https link outside the grain. */
  openLink: (url: string) => call<null>("grain_openLink", { url }),
  /** The text of a QR code the user scans; rejects with `UserRejected` when they cancel. */
  scanQr: async (hint?: string) => (await call<{ text: string }>("grain_scanQr", hint ? { hint } : {})).text,
  /**
   * Sign in under the user's key in this grain. `challenge` (at most 64 bytes, hex or bytes) comes
   * from your server, which checks the answer with `@saltix/grain-server`.
   */
  login: (challenge: Uint8Array | string) =>
    call<Login>("grain_login", { challenge: typeof challenge === "string" ? challenge.toLowerCase() : hex(challenge) }),
  /**
   * Sign in through your server and learn what the account may do there (12-grains §5.1a): a challenge from
   * `<url>challenge`, the wallet's `grain_login` (with the team's member proof when the account is on it), checked at
   * `<url>session`, which answers `{signed_in, rights, …}` (`SignIns` and `signInAnswer` in `@saltix/grain-server`).
   * `extra` goes in the session's body too (the user's language). Show nothing but a splash until it resolves, then
   * `gateOf` says what to render. Rejects with `UserRejected` when the user declines, `NoWallet` outside a wallet, and
   * `Failed` when your server does not answer or refuses the login.
   */
  signIn: async (options: { url: string; extra?: Record<string, unknown>; fetch?: typeof fetch }): Promise<SignIn> => {
    const base = options.url.endsWith("/") ? options.url : options.url + "/";
    const go = options.fetch ?? globalThis.fetch.bind(globalThis);
    const post = async (route: string, body: object): Promise<Record<string, unknown>> => {
      let res: Response;
      try {
        res = await go(base + route, {
          method: "POST", mode: "cors", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
          headers: { "content-type": "application/json" }, body: JSON.stringify(body),
        });
      } catch {
        throw new GrainError(ErrorCode.Failed, "the app's server did not answer");
      }
      const data = (await res.json().catch(() => null)) as unknown;
      if (!res.ok || typeof data !== "object" || data === null || Array.isArray(data)) {
        const error = typeof data === "object" && data !== null && typeof (data as { error?: unknown }).error === "string" ? (data as { error: string }).error : `${res.status}`;
        throw new GrainError(ErrorCode.Failed, `the app's server refused the sign-in: ${error}`);
      }
      return data as Record<string, unknown>;
    };
    if (!provider()) throw new GrainError(ErrorCode.NoWallet, "not in a Saltix wallet");
    const { challenge } = await post("challenge", {});
    if (typeof challenge !== "string" || !/^([0-9a-f]{2}){1,64}$/.test(challenge)) throw new GrainError(ErrorCode.Failed, "the app's server gave no challenge");
    const login = await grain.login(challenge);
    // `member` goes as the wallet answered it, absent included: the server tells an older Saltix from a stranger by it.
    const body: Record<string, unknown> = { ...(options.extra ?? {}), challenge, key: login.key, signature: login.signature, at: login.at, origin: login.origin };
    const legacy = !Object.hasOwn(login, "member");
    if (!legacy) body.member = login.member ?? null;
    const answer = await post("session", body);
    const rights = typeof answer.rights === "string" && (RIGHTS as readonly string[]).includes(answer.rights) ? (answer.rights as Rights) : "none";
    return { signedIn: answer.signed_in === true, rights, legacy, answer };
  },
  /** The account's address, when the manifest asks for it and the user agrees. */
  requestAddress: async () => (await call<{ address: string }>("grain_requestAddress")).address,
  /** A contact's address the user picks. */
  pickContact: async () => (await call<{ address: string }>("grain_pickContact")).address,
  /**
   * A payment in the wallet's own sheet, confirmed with the user's PIN. Call it from a tap: the
   * wallet refuses a payment without one. Pass an invoice your server signed to have the sheet say
   * it is from your grain.
   */
  pay: (request: PayRequest) => call<Paid>("grain_pay", request),
  /** Strings synced across the user's devices: keys up to 128 bytes, values up to 60 KiB, 1 MiB in all. */
  storage: {
    get: async (key: string) => (await call<{ value: string | null }>("grain_storage_get", { key })).value,
    set: (key: string, value: string) => call<null>("grain_storage_set", { key, value }),
    remove: (key: string) => call<null>("grain_storage_remove", { key }),
    keys: async () => (await call<{ keys: string[] }>("grain_storage_keys")).keys,
  },
  /**
   * Real time between the grain's users, and with its server, through the relays (12-grains §5.4),
   * under the user's key in this grain. Frames are sealed by the wallet to the recipient's key.
   */
  relay: {
    /**
     * Register the grain's alias at the wallet's relay; resolves with the address others send to. With `grant` (the
     * hex your server's `issueSponsorCert`/`grantFor` gave for this user's grain key) the frames are paid from your
     * sponsor channel when the relay's free share is busy; without it they use the free share only.
     */
    open: async (options: { grant?: string } = {}) =>
      (await call<{ address: string }>("grain_relay_open", options.grant ? { grant: options.grant.toLowerCase() } : {})).address,
    /**
     * Send `payload` (at most `MAX_RELAY_PAYLOAD` bytes) to `to`: live only, or with `keep` kept in the
     * recipient's mailbox until its wallet takes it. Rejects when it did not go out.
     */
    send: (to: string, payload: Uint8Array, options: { keep?: boolean } = {}) => {
      if (payload.length === 0 || payload.length > MAX_RELAY_PAYLOAD) {
        return Promise.reject(new GrainError(ErrorCode.InvalidParams, `payload: 1 to ${MAX_RELAY_PAYLOAD} bytes`));
      }
      return call<null>("grain_relay_send", { to, payload: hex(payload), keep: options.keep ?? false });
    },
    /** Unregister the alias (it stays while the grain's notifications are allowed). */
    close: () => call<null>("grain_relay_close"),
    /** Frames to the alias, as bytes; returns what stops listening. */
    onFrame(handler: (from: string, payload: Uint8Array) => void): () => void {
      const wrapped = (data: unknown) => {
        const { from, payload } = data as Events["relay"];
        handler(from, unhex(payload));
      };
      provider()?.on?.("relay", wrapped);
      return () => {
        provider()?.off?.("relay", wrapped);
      };
    },
  },
  /** The grain's chat (22-grain-chats, bridge version 2): signed cards from your server and typed actions. */
  chat: {
    /**
     * Open the grain's chat in the wallet. Pass the spec, and the certificate when the server key has one, that your
     * server serves at `/.well-known/saltix-grain-chat` (hex) when the page has them, so the wallet need not fetch them;
     * it checks both against the registry's record and manifest either way.
     */
    open: (options: { cert?: string; spec?: string } = {}) => {
      const params: Record<string, string> = {};
      for (const name of ["cert", "spec"] as const) {
        const value = options[name];
        if (value === undefined) continue;
        if (!/^([0-9a-fA-F]{2})+$/.test(value)) return Promise.reject(new GrainError(ErrorCode.InvalidParams, `${name}: hex of its Borsh`));
        params[name] = value.toLowerCase();
      }
      return call<null>("grain_chat_open", params);
    },
  },
  /** The app's own manage page in the wallet (12-grains §5, 24-app-studio §4; bridge version 3). */
  manage: {
    /**
     * Open the grain's own manage page above it, at `section` (`"members"`) when given, so that the team adds people
     * where it sees them: the owner's wallet alone signs what changes the registry. Call it from a tap: the wallet opens
     * it only within 5 seconds of one, and only for the grain's team (its owner, developers and viewers); anyone else
     * gets `NotPermitted` (4100). An older wallet answers `Unsupported` (4200): say in words where the page is (My apps →
     * the app).
     */
    open: (options: { section?: ManageSection } = {}) => {
      if (options.section !== undefined && !MANAGE_SECTIONS.includes(options.section)) {
        return Promise.reject(new GrainError(ErrorCode.InvalidParams, `section: one of ${MANAGE_SECTIONS.join(", ")}`));
      }
      return call<null>("grain_manage_open", options.section === undefined ? {} : { section: options.section });
    },
  },
  /**
   * The camera, the microphone and the location (12-grains §6.1; bridge version 4). Ask for them as any page does —
   * `navigator.mediaDevices.getUserMedia`, `navigator.geolocation` — with the kind listed in `grain.json`'s
   * `permissions`; the wallet asks the person on its own sheet and keeps their answer for the app. `state()` says where
   * each stands, so the page says its own words before it asks (`navigator.permissions` in a web view answers `prompt`
   * whatever was decided). An older wallet answers `Unsupported` (4200) and refuses every capture.
   */
  permissions: {
    state: () => call<Permissions>("grain_permissions"),
  },
  /**
   * The app's folder of the person's cloud (Saltix 65-cloud §7; bridge version 5, the `storage` permission): files of
   * any size up to 2 GiB, kept on every device of the person and in the network, sealed under the person's keys — the
   * app's owner holds none of them. An app holds 100 MiB with nothing asked, more once the person allows it
   * (`allow`). A path is the names from the app's folder down, joined by `/`. An older wallet answers `Unsupported`.
   */
  files: {
    /** A folder's entries (the app's folder itself without `path`), a page at a time: pass `next` back as `after`. */
    list: (path?: string, after?: string) => {
      const params: Record<string, string> = {};
      if (path !== undefined) params.path = filePath(path);
      if (after !== undefined) params.after = after;
      return call<FilesPage>("grain_files_list", params);
    },
    /**
     * Write `data` at `path` — a new file, or one written over —, its folders made as needed. Resolves once the whole
     * file is on this device; the network takes it from there (`files` events say how far, `kept` once it holds it).
     * `NotPermitted` (4100) past the app's allowance, with what it would take more as its `data.needs`; `StorageFull`
     * (4507) past the person's storage.
     */
    put: async (path: string, data: Blob | ArrayBuffer | ArrayBufferView | string, options: { type?: string; onProgress?: (done: number, total: number) => void } = {}): Promise<void> => {
      const p = provider();
      if (!p) throw new GrainError(ErrorCode.NoWallet, "not in a Saltix wallet");
      if (!p.write) throw new GrainError(ErrorCode.Unsupported, "this wallet keeps no files: it is older than bridge 5");
      const body = bodyOf(data);
      const type = options.type ?? (body.type || "application/octet-stream");
      const { write } = await call<{ write: string }>("grain_files_put", { path: filePath(path), size: body.size, type });
      for (let offset = 0; offset < body.size; offset += FILE_PIECE) {
        const bytes = await body.piece(offset, Math.min(body.size, offset + FILE_PIECE));
        await writePiece(p, write, offset, bytes);
        options.onProgress?.(offset + bytes.length, body.size);
      }
    },
    /** The person picks files of their phone, put by the wallet into the folder at `path` (the app's folder without
     *  it). Call it from a tap. Resolves with the entries made; `UserRejected` (4001) when the person picked none. */
    pick: async (options: { path?: string; accept?: string[]; multiple?: boolean } = {}) =>
      (await call<{ files: FileEntry[] }>("grain_files_pick", { ...options, ...(options.path === undefined ? {} : { path: filePath(options.path) }) })).files,
    /** Resolves once this device holds the file's bytes, brought from the network where it did not (`files` events say
     *  how far); then `url(path)` reads it. `NothingAtPath` (4404) where nothing stands there. */
    get: async (path: string): Promise<void> => {
      await call<{ here: boolean }>("grain_files_get", { path: filePath(path) });
    },
    /** The file's bytes: `get`, then the reserved path read. */
    read: async (path: string): Promise<Blob> => {
      await call<{ here: boolean }>("grain_files_get", { path: filePath(path) });
      const res = await fetch(fileUrl(path));
      if (res.status === 404) throw new GrainError(ErrorCode.NothingAtPath, "nothing stands at that path");
      if (!res.ok) throw new GrainError(ErrorCode.Failed, `the file could not be read: ${res.status}`);
      return res.blob();
    },
    /** Where the page reads a file of the folder (a `src`, a `fetch`): `get` it first where it may not be here. */
    url: fileUrl,
    /** Rename or move an entry within the app's folder. */
    move: (from: string, to: string) => call<null>("grain_files_move", { from: filePath(from), to: filePath(to) }),
    /** Remove an entry for good — a folder with what it holds —, from every device of the person and the network. */
    remove: (path: string) => call<null>("grain_files_remove", { path: filePath(path) }),
    /** What the app's folder holds, its allowance, and what it may still put now. */
    usage: () => call<FilesUsage>("grain_files_usage"),
    /** Ask the person, on the wallet's own sheet, to let the app hold `bytes` of their storage (they choose 1, 2 or 5
     *  GiB, or all that is left). Call it from a tap. Resolves with the allowance they gave. */
    allow: async (bytes: number) => (await call<{ allowance: number }>("grain_files_allow", { bytes })).allowance,
  },
  /** Files the person picks from their whole cloud for the app (Saltix 65-cloud §7.3; bridge version 5). */
  cloud: {
    /** The wallet's picker of the person's cloud, above the app. Call it from a tap. Each file picked comes as a token
     *  the page reads it under (`url`) while the app runs — and nothing else of the cloud. */
    pick: async (options: { accept?: string[]; multiple?: boolean } = {}) =>
      (await call<{ files: CloudFile[] }>("grain_cloud_pick", options)).files,
    /** Where the page reads a file the person picked. */
    url: (token: string) => CLOUD_AT + encodeURIComponent(token),
  },
  /**
   * The person's own database of the app (Saltix 65-cloud §7.4; bridge version 5): collections of records each person
   * keeps in their own cloud, sealed under their keys, on every device of theirs — never on the app's server, and the
   * app's owner holds none of it. `open` it once a page; see `GrainDb`.
   */
  db: {
    open: (name = "main", schema: DbSchema = {}, options: DbOptions = {}): Promise<GrainDb> => GrainDb.open(name, schema, options),
  },
  /**
   * The person's address on other EVM networks — Ethereum, Arbitrum, BNB Smart Chain and more — and their signatures there
   * (Saltix 70-evm-for-apps; bridge version 6). The app names the networks in `evm.json` beside its start page
   * (`{"v": 1, "chains": [42161]}`); the person agrees to them once and confirms each signature on Saltix's own sheet. **Saltix
   * signs and hands the bytes back**: it reaches no such network, so balances, gas, nonces and the sending are the app's,
   * by a node of its own — `provider` does that part. A refusal says why in its `data.why`. An older wallet answers
   * `Unsupported` (4200).
   */
  evm: {
    account: (options: { ask?: boolean } = {}) => call<EvmAccounts>("grain_evm_account", options.ask ? { ask: true } : {}),
    ...evmSigning((kind, request) => call(`grain_evm_${kind}`, request)),
    watch: (onChange: (answer: EvmAccounts) => void): (() => void) => {
      const p = provider();
      const handler = (data: unknown) => onChange(data as EvmAccounts);
      p?.on?.("evm", handler);
      return () => p?.off?.("evm", handler);
    },
    /**
     * A provider for a library of Ethereum's (viem, ethers, wagmi): EIP-1193 over the four calls above and the app's own
     * nodes, one a network (`rpc`), whose origins are among `entry.sealed.connect`. In a Saltix of bridge 6 it announces
     * itself by EIP-6963, as "Saltix" (`io.saltix`), so that a library lists it by itself; anywhere else it announces
     * nothing, reads by the nodes and rejects what needs a wallet with `NoWallet`.
     */
    provider: (options: EvmProviderOptions): EvmProvider => {
      const made = evmProvider(grain.evm, options);
      call<GrainInfo>("grain_info").then((info) => { if (info.bridge >= EVM_BRIDGE) announceEvm(made); }, () => {});
      return made;
    },
  },
  /** Notifications from your server while the grain is closed (12-grains §5.5). */
  notifications: {
    /** Ask the user once whether the grain may notify them; resolves with the answer. */
    allow: async () => (await call<{ allowed: boolean }>("grain_notifications_allow")).allowed,
  },
  on<E extends keyof Events>(event: E, handler: (data: Events[E]) => void): void {
    provider()?.on?.(event, handler as (data: unknown) => void);
  },
  off<E extends keyof Events>(event: E, handler: (data: Events[E]) => void): void {
    provider()?.off?.(event, handler as (data: unknown) => void);
  },
};

/** What `grain.layout()` resolves with: the current layout, kept current until `stop()`, which also takes away the CSS
 *  variables it set. */
export interface LayoutWatch extends Layout {
  stop(): void;
}

interface WindowEvents {
  addEventListener?(type: string, handler: () => void): void;
  removeEventListener?(type: string, handler: () => void): void;
}

/** The console's word, once per page, to a page in a wallet that asks for its layout without declaring
 *  `viewport-fit=cover`: Saltix keeps it inside the safe area, where every value is 0. */
let guided = false;
export const COVER_GUIDANCE =
  "grain.layout(): this page does not declare viewport-fit=cover, so Saltix lays it out inside the safe area, below " +
  "its controls: the safe area is 0 and no controls are over it. To draw it edge to edge, add " +
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"> and keep its content ' +
  "inside --saltix-safe-* and clear of --saltix-controls-* (AGENTS.md).";

function guide(): void {
  const g = globalThis as unknown as { document?: Parameters<typeof viewportOf>[0]; console?: { warn(m: string): void } };
  if (guided || !g.document?.querySelectorAll) return;
  if (viewportFitCover(viewportOf(g.document))) return;
  guided = true;
  g.console?.warn(COVER_GUIDANCE);
}

async function watchLayout(onChange?: (layout: Layout) => void): Promise<LayoutWatch> {
  const p = provider();
  const w = globalThis as unknown as WindowEvents;
  if (p) guide();
  let current: Layout = layoutOf(p ? { bridge: 1 } : null, p ? undefined : browserInsets());
  let bridge = 1;
  let stopped = false;
  // Each change bumps `seq`: a read that started before a newer `insets` event does not undo it.
  let seq = 0;
  let reading = false;
  let again = false;
  // The variables go below Saltix's own (`layoutSheet`), so they count only where it sets none.
  const sheet = layoutSheet();

  const apply = (next: Layout) => {
    if (stopped) return;
    current = next;
    sheet.set(next);
    onChange?.(next);
  };
  const read = async (): Promise<Layout> => {
    if (!p) return layoutOf(null, browserInsets());
    try {
      const info = await call<LayoutInfo>("grain_info");
      bridge = info.bridge ?? 1;
      return layoutOf(info);
    } catch {
      return current;
    }
  };
  // One `grain_info` at a time, and one more after it when something changed meanwhile: a window being dragged sends
  // resizes by the dozen, and the wallet rate-limits its bridge.
  const refresh = (): void => {
    if (stopped) return;
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    const mine = ++seq;
    void read().then((next) => {
      if (seq === mine) apply(next);
    }).finally(() => {
      reading = false;
      if (again) {
        again = false;
        refresh();
      }
    });
  };
  const onInsets = (data: unknown) => {
    const e = data as Partial<Events["insets"]>;
    seq++;
    apply(layoutOf({ bridge: Math.max(bridge, FULL_SCREEN_BRIDGE), safe_area: e.safe_area, controls: e.controls }));
  };

  // Listening first: an `insets` event that comes while `grain_info` is answered wins over its answer.
  p?.on?.("insets", onInsets);
  p?.on?.("theme", refresh);
  w.addEventListener?.("resize", refresh);
  const first = ++seq;
  const initial = await read();
  if (seq === first) apply(initial);
  return {
    get safeArea() {
      return current.safeArea;
    },
    get controls() {
      return current.controls;
    },
    get source() {
      return current.source;
    },
    stop() {
      stopped = true;
      p?.off?.("insets", onInsets);
      p?.off?.("theme", refresh);
      w.removeEventListener?.("resize", refresh);
      // Only what this layout set goes: Saltix's own variables, and its later changes, stay in force.
      sheet.remove();
    },
  };
}

// ── The person's own database of the app: grain.db (Saltix 65-cloud §7.4) ──
//
// Each person's data with an app is a database of that person's own. It answers from the page's own storage on this
// device (IndexedDB, one profile an app), at once and without the network, and lives in the app's folder of the person's
// cloud as each device's log of changes and the snapshots that fold them: `.db/<name>/log/<device>/<n>` and
// `.db/<name>/snap/<stamp>`. Every device that holds the same changes holds the same records, in whatever order they
// came: of two writes of one field the higher stamp stands, a deletion stands against every write stamped below it, and
// a field written above it brings the record back with what was written after. The wallet keeps sealed files and knows
// nothing of tables; the app's owner holds nothing of it.

/** A record's JSON, at most; a record's id, in UTF-8 bytes (65-cloud §11). */
export const DB_RECORD_MAX = 256 * 1024;
export const DB_ID_MAX = 128;
/** A device's changes go to its log this long after it writes, and as the page is hidden (`DB_FLUSH`). */
export const DB_FLUSH_MS = 5_000;
/** A device that finds more logs than this writes a snapshot of them and removes what it holds (`DB_SNAP_LOGS`). */
export const DB_SNAP_LOGS = 32;
/** A deletion's mark is kept this long; a snapshot names the time before it its floor (`TOMBSTONE_DAYS`). */
export const TOMBSTONE_DAYS = 90;
const DAY_MS = 86_400_000;
/** What a query gives at most at once, and by default. */
export const DB_PAGE_MAX = 1_000;
const DB_PAGE = 100;

/** A record: an object of JSON. */
export type DbRecord = Record<string, unknown>;

/** Each collection's indexes, by name: the fields each orders by, in turn. */
export interface DbSchema {
  [collection: string]: { indexes?: Record<string, readonly string[]> };
}

/**
 * A query of one collection: by an index — `equals` on its first fields, then a `range` or a `prefix` on the next —, or
 * by id without one (`prefix` on the id); in the index's order (then the id's), or the other way (`order: "desc"`);
 * `limit` records (100 by default, at most 1 000) after the cursor `after`, which a page's `next` gives.
 */
export interface DbQuery {
  index?: string;
  equals?: readonly unknown[];
  range?: { gt?: unknown; gte?: unknown; lt?: unknown; lte?: unknown };
  prefix?: string;
  order?: "asc" | "desc";
  limit?: number;
  after?: string | null;
}

export interface DbRow<T = DbRecord> {
  id: string;
  value: T;
}

export interface DbPage<T = DbRecord> {
  records: DbRow<T>[];
  next: string | null;
}

/** A record's state: the stamps of its deletion and its presence, and each field's last write — a value, or none where
 *  it was removed. Stamps are 32 hex characters (`stamp`), so that their order is their text's. */
interface RecordState {
  d?: string;
  p?: string;
  f: Record<string, [string, unknown] | [string]>;
}

/** A change, as a device's log carries it: a deletion at `del`; fields `set` and `unset`, and the record's presence, at
 *  `s`. A put is both: its deletion one stamp below its fields. */
interface Change {
  c: string;
  id: string;
  del?: string;
  s?: string;
  set?: DbRecord;
  unset?: string[];
}

/** Where the database is kept on the device: IndexedDB in a page (`indexedStore`), memory where none is (a test). */
export interface DbStore {
  load(): Promise<{ records: [string, RecordState][]; meta: [string, unknown][] }>;
  save(records: [string, RecordState | null][], meta: [string, unknown][]): Promise<void>;
}

/** Where the database keeps its logs and snapshots: the app's folder (`grain.files`), or a test's. A listing names
 *  each entry by its last name. */
export interface DbFiles {
  list(path: string): Promise<{ name: string; kind: "file" | "folder" }[]>;
  put(path: string, text: string): Promise<void>;
  read(path: string): Promise<string>;
  remove(path: string): Promise<void>;
  watch(onChange: (path: string) => void): () => void;
}

export interface DbOptions {
  /** Where it is kept on the device; IndexedDB by default. */
  store?: DbStore;
  /** Where its logs and snapshots go; the app's folder by default. */
  files?: DbFiles;
  /** What went wrong in the background — a log the network did not take, the allowance passed —: the changes stay on the
   *  device and go at the next turn. */
  onError?: (error: GrainError) => void;
  /** The clock, Unix ms; `Date.now` by default. */
  now?: () => number;
}

const STAMP = /^[0-9a-f]{32}$/;
const DEVICE = /^[0-9a-f]{16}$/;
const COLLECTION = /^[A-Za-z0-9_.-]{1,64}$/;
const stampOf = (ms: number, count: number, device: string) => ms.toString(16).padStart(12, "0") + count.toString(16).padStart(4, "0") + device;
const stampMs = (stamp: string) => parseInt(stamp.slice(0, 12), 16);
const later = (a: string | undefined, b: string | undefined) => (a === undefined ? b : b === undefined || a >= b ? a : b);
const keyOf = (collection: string, id: string) => collection + "\u0000" + id;
/** A log's or a snapshot's text as JSON, or null: what does not read is passed by, never read again and again. */
const jsonOf = (text: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(text) as unknown;
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};
/** A timer that holds no process open (a test's, a tool's); a page's timers have no such word. */
const later_ = (f: () => void, ms: number): ReturnType<typeof setTimeout> => {
  const t = setTimeout(f, ms);
  (t as { unref?: () => void }).unref?.();
  return t;
};
const bytes = (text: string) => new TextEncoder().encode(text).length;

function newDevice(): string {
  const b = new Uint8Array(8);
  globalThis.crypto.getRandomValues(b);
  return hex(b);
}

/** A hybrid logical clock (65-cloud §7.4): the milliseconds, a count within one, and the device. */
class Clock {
  constructor(readonly device: string, private ms = 0, private count = 0) {}

  next(now: number): string {
    if (now > this.ms) {
      this.ms = now;
      this.count = 0;
    } else if (this.count < 0xffff) this.count++;
    else {
      this.ms++;
      this.count = 0;
    }
    return stampOf(this.ms, this.count, this.device);
  }

  /** What another device stamped: this clock goes on above it. */
  observe(stamp: string): void {
    const ms = stampMs(stamp), count = parseInt(stamp.slice(12, 16), 16);
    if (ms > this.ms || (ms === this.ms && count > this.count)) {
      this.ms = ms;
      this.count = count;
    }
  }

  get value(): string {
    return stampOf(this.ms, this.count, this.device);
  }
}

function fieldsOf(state: RecordState | undefined): Record<string, [string, unknown] | [string]> {
  const f: Record<string, [string, unknown] | [string]> = Object.create(null);
  if (state) for (const k of Object.keys(state.f)) f[k] = state.f[k]!;
  return f;
}

/** A state with a change taken: every write the higher stamp's. */
function withChange(state: RecordState | undefined, ch: Change): RecordState {
  const out: RecordState = { d: later(state?.d, ch.del), p: state?.p, f: fieldsOf(state) };
  if (ch.s !== undefined) {
    out.p = later(out.p, ch.s);
    for (const k of Object.keys(ch.set ?? {})) if (!out.f[k] || out.f[k]![0] < ch.s) out.f[k] = [ch.s, ch.set![k]];
    for (const k of ch.unset ?? []) if (!out.f[k] || out.f[k]![0] < ch.s) out.f[k] = [ch.s];
  }
  return tidy(out);
}

/** Two states as one: what a snapshot holds taken with what the device holds. */
function withState(state: RecordState | undefined, other: RecordState): RecordState {
  const out: RecordState = { d: later(state?.d, other.d), p: later(state?.p, other.p), f: fieldsOf(state) };
  for (const k of Object.keys(other.f)) if (!out.f[k] || out.f[k]![0] < other.f[k]![0]) out.f[k] = other.f[k]!;
  return tidy(out);
}

function tidy(state: RecordState): RecordState {
  if (state.d === undefined) delete state.d;
  if (state.p === undefined) delete state.p;
  return state;
}

/** The record a state shows, or null where it shows none: present above its deletion, its fields written above it. */
function shown(state: RecordState | undefined): DbRecord | null {
  if (!state?.p || (state.d !== undefined && state.p <= state.d)) return null;
  const out: DbRecord = {};
  for (const k of Object.keys(state.f)) {
    const w = state.f[k]!;
    if (w.length === 2 && (state.d === undefined || w[0] > state.d)) Object.defineProperty(out, k, { value: w[1], enumerable: true, writable: true, configurable: true });
  }
  return out;
}

/** What a snapshot keeps of a state under `floor` (Unix ms), or null: a deletion older than the floor goes with its
 *  record, and nothing a deletion hides is kept. */
function folded(state: RecordState, floor: number): RecordState | null {
  const live = state.p !== undefined && (state.d === undefined || state.p > state.d);
  if (!live && (state.d === undefined || stampMs(state.d) < floor)) return null;
  const f: Record<string, [string, unknown] | [string]> = Object.create(null);
  for (const k of Object.keys(state.f)) {
    const w = state.f[k]!;
    if (state.d !== undefined && w[0] <= state.d) continue;
    if (w.length === 1 && stampMs(w[0]) < floor) continue;
    f[k] = w;
  }
  return tidy({ d: state.d, p: state.p, f });
}

/** A field's or an id's place in an index: null, false, true, numbers, then strings. */
const rank = (v: unknown) => (v === null ? 0 : typeof v === "boolean" ? 1 : typeof v === "number" ? 2 : typeof v === "string" ? 3 : -1);
function order(a: unknown, b: unknown): number {
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 1) return Number(a) - Number(b);
  if (ra === 2) return (a as number) - (b as number);
  if (ra === 3) return (a as string) < (b as string) ? -1 : (a as string) > (b as string) ? 1 : 0;
  return 0;
}
const orderKeys = (a: readonly unknown[], b: readonly unknown[]) => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const o = order(a[i], b[i]);
    if (o !== 0) return o;
  }
  return a.length - b.length;
};

function refuse(message: string): never {
  throw new GrainError(ErrorCode.InvalidParams, message);
}

function checkId(id: unknown): string {
  if (typeof id !== "string" || id.length === 0 || bytes(id) > DB_ID_MAX || id.includes("\u0000")) refuse(`an id: 1 to ${DB_ID_MAX} bytes`);
  return id;
}

function checkCollection(c: unknown): string {
  if (typeof c !== "string" || !COLLECTION.test(c)) refuse("a collection: 1 to 64 of A-Z, a-z, 0-9, _, . and -");
  return c;
}

/** A record as a change carries it: a plain object of JSON, at most `DB_RECORD_MAX`, a copy of what the page gave. */
function recordOf(value: unknown, removing = false): { set: DbRecord; unset: string[] } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) refuse("a record: an object");
  const set: DbRecord = Object.create(null);
  const unset: string[] = [];
  for (const k of Object.keys(value)) {
    if (k === "__proto__") refuse("a record's field: never __proto__");
    const v = (value as DbRecord)[k];
    if (v === undefined) {
      if (removing) unset.push(k);
      continue;
    }
    set[k] = v;
  }
  let text: string;
  try {
    text = JSON.stringify(set);
  } catch {
    refuse("a record: JSON");
  }
  if (bytes(text) > DB_RECORD_MAX) refuse(`a record: at most ${DB_RECORD_MAX} bytes of JSON`);
  return { set: JSON.parse(text, (k, v) => (k === "__proto__" ? undefined : v)) as DbRecord, unset };
}

/** A change a log carries, held whole or not at all: another device's words are read as any input. */
function changeOf(x: unknown): Change | null {
  if (typeof x !== "object" || x === null) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.c !== "string" || !COLLECTION.test(o.c) || typeof o.id !== "string" || o.id.length === 0 || bytes(o.id) > DB_ID_MAX) return null;
  if (o.del !== undefined && (typeof o.del !== "string" || !STAMP.test(o.del))) return null;
  if (o.s !== undefined && (typeof o.s !== "string" || !STAMP.test(o.s))) return null;
  if (o.del === undefined && o.s === undefined) return null;
  if (o.set !== undefined && (typeof o.set !== "object" || o.set === null || Array.isArray(o.set) || Object.hasOwn(o.set, "__proto__"))) return null;
  if (o.unset !== undefined && (!Array.isArray(o.unset) || o.unset.some((k) => typeof k !== "string" || k === "__proto__"))) return null;
  if ((o.set !== undefined || o.unset !== undefined) && o.s === undefined) return null;
  return { c: o.c, id: o.id, del: o.del as string | undefined, s: o.s as string | undefined, set: o.set as DbRecord | undefined, unset: o.unset as string[] | undefined };
}

function stateOf(x: unknown): RecordState | null {
  if (typeof x !== "object" || x === null) return null;
  const o = x as Record<string, unknown>;
  if (o.d !== undefined && (typeof o.d !== "string" || !STAMP.test(o.d))) return null;
  if (o.p !== undefined && (typeof o.p !== "string" || !STAMP.test(o.p))) return null;
  if (typeof o.f !== "object" || o.f === null || Array.isArray(o.f)) return null;
  const f: Record<string, [string, unknown] | [string]> = Object.create(null);
  for (const k of Object.keys(o.f)) {
    const w = (o.f as Record<string, unknown>)[k];
    if (k === "__proto__" || !Array.isArray(w) || (w.length !== 1 && w.length !== 2) || typeof w[0] !== "string" || !STAMP.test(w[0])) return null;
    f[k] = w as [string, unknown] | [string];
  }
  return tidy({ d: o.d as string | undefined, p: o.p as string | undefined, f });
}

/** What the page keeps on the device: IndexedDB, a database a name (`saltix-db:<name>`) in the app's own profile. */
export function indexedStore(name: string): DbStore {
  let opened: Promise<IDBDatabase> | null = null;
  const db = () =>
    (opened ??= new Promise((resolve, reject) => {
      const req = indexedDB.open("saltix-db:" + name, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("records");
        req.result.createObjectStore("meta");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
  const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  const all = (store: IDBObjectStore) => new Promise<[string, unknown][]>((resolve, reject) => {
    const out: [string, unknown][] = [];
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return resolve(out);
      out.push([String(cursor.key), cursor.value]);
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });
  return {
    async load() {
      const tx = (await db()).transaction(["records", "meta"], "readonly");
      const [records, meta] = await Promise.all([all(tx.objectStore("records")), all(tx.objectStore("meta"))]);
      return { records: records as [string, RecordState][], meta };
    },
    async save(records, meta) {
      const tx = (await db()).transaction(["records", "meta"], "readwrite");
      const r = tx.objectStore("records"), m = tx.objectStore("meta");
      for (const [k, v] of records) (v === null ? r.delete(k) : r.put(v, k));
      for (const [k, v] of meta) m.put(v, k);
      await done(tx);
    },
  };
}

/** A store in memory: what a test or a tool without IndexedDB keeps a database in. */
export function memoryStore(): DbStore & { records: Map<string, RecordState>; meta: Map<string, unknown> } {
  const records = new Map<string, RecordState>(), meta = new Map<string, unknown>();
  const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  return {
    records,
    meta,
    async load() {
      return { records: [...records].map(([k, v]) => [k, copy(v)]), meta: [...meta].map(([k, v]) => [k, copy(v)]) };
    },
    async save(rs, ms) {
      for (const [k, v] of rs) (v === null ? records.delete(k) : records.set(k, copy(v)));
      for (const [k, v] of ms) meta.set(k, copy(v));
    },
  };
}

/** The app's folder as the database's files. */
const walletFiles: DbFiles = {
  async list(path) {
    const out: { name: string; kind: "file" | "folder" }[] = [];
    let after: string | undefined;
    do {
      let page: FilesPage;
      try {
        page = await grain.files.list(path, after);
      } catch (e) {
        if (e instanceof GrainError && e.code === ErrorCode.NothingAtPath) return out;
        throw e;
      }
      for (const f of page.files) out.push({ name: f.path.slice(f.path.lastIndexOf("/") + 1), kind: f.kind });
      after = page.next ?? undefined;
    } while (after !== undefined);
    return out;
  },
  put: (path, text) => grain.files.put(path, text, { type: "application/json" }),
  read: async (path) => (await grain.files.read(path)).text(),
  async remove(path) {
    try {
      await grain.files.remove(path);
    } catch (e) {
      if (!(e instanceof GrainError && e.code === ErrorCode.NothingAtPath)) throw e;
    }
  },
  watch(onChange) {
    const handler = (e: FilesEvent) => onChange(e.path);
    grain.on("files", handler);
    return () => grain.off("files", handler);
  },
};

/** A collection of the database: its records by id. */
export interface DbCollection<T extends DbRecord = DbRecord> {
  get(id: string): Promise<T | null>;
  /** The record whole: fields it does not name are gone. */
  put(id: string, value: T): Promise<void>;
  /** Some fields: those given are written, those given as `undefined` removed; a record that was not is made. */
  update(id: string, fields: Partial<T>): Promise<void>;
  delete(id: string): Promise<void>;
  query(q?: DbQuery): Promise<DbPage<T>>;
  /** The query's records now and whenever this device or another of the person's changes them; returns what stops. */
  watch(q: DbQuery, onPage: (page: DbPage<T>) => void): () => void;
}

/** The writes of one batch (`GrainDb.batch`), taken whole or not at all. */
export interface DbBatch {
  put(collection: string, id: string, value: DbRecord): void;
  update(collection: string, id: string, fields: DbRecord): void;
  delete(collection: string, id: string): void;
}

/**
 * The person's own database of the app (Saltix 65-cloud §7.4): `grain.db.open(name, schema)` once a page. It answers
 * from this device at once; its changes go to the person's cloud `DB_FLUSH_MS` after a write and as the page is hidden,
 * and another device's come by the folder's `files` events. Its room is the app's allowance (`grain.files.usage`).
 */
export class GrainDb {
  private readonly records = new Map<string, Map<string, RecordState>>();
  private readonly watchers = new Set<{ c: string; q: DbQuery; onPage: (page: DbPage) => void; last: string }>();
  private pending: Change[] = [];
  private outbox: { n: number; changes: Change[] } | null = null;
  /** Of each device, the highest of its logs this one holds with every log below it; its own: the last it wrote. */
  private seen: Record<string, number> = Object.create(null);
  /** The snapshots this device holds what of. */
  private snaps = new Set<string>();
  private floor = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private turn: Promise<void> = Promise.resolve();
  /** The wait before the next try after a failure, doubled each time up to ten minutes; what was last told. */
  private backoff = 0;
  private told: number | null = null;
  private closed = false;
  private readonly stops: (() => void)[] = [];

  private constructor(
    readonly name: string,
    private readonly schema: DbSchema,
    private readonly clock: Clock,
    private readonly store: DbStore,
    private readonly files: DbFiles,
    private readonly onError: (error: GrainError) => void,
    private readonly now: () => number,
  ) {}

  /** Open the database `name` (a name of the app's folder) with its indexes: what this device holds at once, then what
   *  the cloud holds. */
  static async open(name: string, schema: DbSchema = {}, options: DbOptions = {}): Promise<GrainDb> {
    if (typeof name !== "string" || name.length === 0 || name.length > 64 || !/^[A-Za-z0-9_.-]+$/.test(name) || name === "." || name === "..") {
      refuse("a database's name: 1 to 64 of A-Z, a-z, 0-9, _, . and -");
    }
    for (const c of Object.keys(schema)) {
      checkCollection(c);
      for (const [index, fields] of Object.entries(schema[c]!.indexes ?? {})) {
        if (!Array.isArray(fields) || fields.length === 0 || fields.some((f) => typeof f !== "string" || f.length === 0)) refuse(`index ${c}.${index}: one field or more`);
      }
    }
    const store = options.store ?? indexedStore(name);
    const { records, meta } = await store.load();
    const m = new Map(meta);
    const device = typeof m.get("device") === "string" && DEVICE.test(m.get("device") as string) ? (m.get("device") as string) : newDevice();
    const clock = new Clock(device);
    const db = new GrainDb(name, schema, clock, store, options.files ?? walletFiles, options.onError ?? (() => {}), options.now ?? Date.now);
    for (const [key, raw] of records) {
      const at = key.indexOf("\u0000");
      const state = stateOf(raw);
      if (at < 1 || !state) continue;
      db.place(key.slice(0, at), key.slice(at + 1), state);
    }
    const clockAt = m.get("clock");
    if (typeof clockAt === "string" && STAMP.test(clockAt)) clock.observe(clockAt);
    db.pending = ((m.get("pending") as unknown[]) ?? []).map(changeOf).filter((c): c is Change => c !== null);
    const outbox = m.get("outbox") as { n?: unknown; changes?: unknown[] } | null | undefined;
    if (outbox && typeof outbox.n === "number" && Array.isArray(outbox.changes)) db.outbox = { n: outbox.n, changes: outbox.changes.map(changeOf).filter((c): c is Change => c !== null) };
    const seen = m.get("seen");
    if (seen && typeof seen === "object") for (const [d, n] of Object.entries(seen)) if (DEVICE.test(d) && typeof n === "number") db.seen[d] = n;
    db.snaps = new Set(((m.get("snaps") as unknown[]) ?? []).filter((s): s is string => typeof s === "string" && STAMP.test(s)));
    db.floor = typeof m.get("floor") === "number" ? (m.get("floor") as number) : 0;
    if (!m.has("device")) await store.save([], [["device", device]]);
    db.listen();
    void db.turnNow();
    return db;
  }

  collection<T extends DbRecord = DbRecord>(name: string): DbCollection<T> {
    const c = checkCollection(name);
    return {
      get: async (id) => shown(this.records.get(c)?.get(checkId(id))) as T | null,
      put: async (id, value) => this.write([this.putChange(c, checkId(id), value)]),
      update: async (id, fields) => this.write([this.updateChange(c, checkId(id), fields)]),
      delete: async (id) => this.write([this.deleteChange(c, checkId(id))]),
      query: async (q = {}) => this.run(c, q) as DbPage<T>,
      watch: (q, onPage) => {
        this.run(c, q);
        const w = { c, q, onPage: onPage as (page: DbPage) => void, last: "" };
        this.watchers.add(w);
        this.tell(w);
        return () => {
          this.watchers.delete(w);
        };
      },
    };
  }

  /** Several writes taken whole or not at all: on this device in one step, and on another from one log. */
  async batch(writes: (b: DbBatch) => void): Promise<void> {
    const changes: Change[] = [];
    writes({
      put: (c, id, value) => changes.push(this.putChange(checkCollection(c), checkId(id), value)),
      update: (c, id, fields) => changes.push(this.updateChange(checkCollection(c), checkId(id), fields)),
      delete: (c, id) => changes.push(this.deleteChange(checkCollection(c), checkId(id))),
    });
    if (changes.length > 0) await this.write(changes);
  }

  /** This device's changes to the cloud now, and what other devices sealed brought here. */
  sync(): Promise<void> {
    return this.queue(async () => {
      await this.flush();
      await this.pull(false);
    });
  }

  /** `sync`, then every log folded into one snapshot, and what it holds removed: less to read for a new device. */
  compact(): Promise<void> {
    return this.queue(async () => {
      await this.flush();
      await this.pull(true);
    });
  }

  /** Stop, once what this device holds that the cloud does not has gone where it can (else it goes at the next open). */
  async close(): Promise<void> {
    if (this.closed) return;
    await this.queue(() => this.flush()).catch(() => {});
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    for (const stop of this.stops) stop();
    this.watchers.clear();
  }

  private putChange(c: string, id: string, value: DbRecord): Change {
    const { set } = recordOf(value);
    const del = this.clock.next(this.now());
    return { c, id, del, s: this.clock.next(this.now()), set };
  }

  private updateChange(c: string, id: string, fields: DbRecord): Change {
    const { set, unset } = recordOf(fields, true);
    const ch: Change = { c, id, s: this.clock.next(this.now()), set };
    if (unset.length > 0) ch.unset = unset;
    return ch;
  }

  private deleteChange(c: string, id: string): Change {
    return { c, id, del: this.clock.next(this.now()) };
  }

  private place(c: string, id: string, state: RecordState): void {
    let m = this.records.get(c);
    if (!m) this.records.set(c, (m = new Map()));
    m.set(id, state);
  }

  /** One thing at a time: a write, a flush, a pull. */
  private queue(work: () => Promise<void>): Promise<void> {
    const next = this.turn.then(work, work);
    this.turn = next.catch(() => {});
    return next;
  }

  private write(changes: Change[]): Promise<void> {
    if (this.closed) return Promise.reject(new GrainError(ErrorCode.Failed, "the database is closed"));
    return this.queue(async () => {
      const touched: [string, RecordState | null][] = [];
      for (const ch of changes) {
        const state = withChange(this.records.get(ch.c)?.get(ch.id), ch);
        this.place(ch.c, ch.id, state);
        touched.push([keyOf(ch.c, ch.id), state]);
      }
      this.pending.push(...changes);
      await this.store.save(touched, [["pending", this.pending], ["clock", this.clock.value]]);
      this.notify(new Set(changes.map((ch) => ch.c)));
      this.schedule(DB_FLUSH_MS);
    });
  }

  private schedule(ms: number, pull = false): void {
    if (this.closed || this.timer) return;
    this.timer = later_(() => {
      this.timer = null;
      void (pull ? this.turnNow() : this.queue(() => this.flush()).then(() => this.settled(), (e) => this.failed(e)));
    }, ms);
  }

  /** A whole turn: this device's changes out, the cloud's in. */
  private turnNow(): Promise<void> {
    return this.queue(async () => {
      await this.flush();
      await this.pull(false);
    }).then(() => this.settled(), (e) => this.failed(e));
  }

  private settled(): void {
    this.backoff = 0;
    this.told = null;
  }

  /** A turn that failed: told once a kind of failure, and tried again later — never where it cannot change while the
   *  page runs (no wallet, a wallet without files), where the database stays this device's alone. */
  private failed(e: unknown): void {
    const error = e instanceof GrainError ? e : new GrainError(ErrorCode.Failed, String(e));
    if (this.told !== error.code) {
      this.told = error.code;
      this.onError(error);
    }
    if (error.code === ErrorCode.NoWallet || error.code === ErrorCode.Unsupported) return;
    this.backoff = Math.min(Math.max(this.backoff * 2, DB_FLUSH_MS * 6), 600_000);
    this.schedule(this.backoff, true);
  }

  private get root(): string {
    return `.db/${this.name}`;
  }

  /** This device's changes into its logs — a log that did not go goes again under its number with the same words,
   *  never others, which another device may have read; then what was written meanwhile, in the next. */
  private async flush(): Promise<void> {
    for (;;) {
      if (!this.outbox && this.pending.length > 0) {
        this.outbox = { n: (this.seen[this.clock.device] ?? 0) + 1, changes: this.pending };
        this.pending = [];
        await this.store.save([], [["outbox", this.outbox], ["pending", this.pending]]);
      }
      if (!this.outbox) return;
      const { n, changes } = this.outbox;
      await this.files.put(`${this.root}/log/${this.clock.device}/${n}`, JSON.stringify({ v: 1, device: this.clock.device, n, changes }));
      this.seen[this.clock.device] = n;
      this.outbox = null;
      await this.store.save([], [["outbox", null], ["seen", this.seen]]);
    }
  }

  /** What the cloud holds of the database brought here: the snapshots this device has not read, each other device's
   *  logs after the last it holds with every one below it. A snapshot is written once the logs found pass
   *  `DB_SNAP_LOGS` (or `fold`). */
  private async pull(fold: boolean): Promise<void> {
    const touched = new Map<string, RecordState>();
    const changed = new Set<string>();
    const take = (c: string, id: string, state: RecordState) => {
      this.place(c, id, state);
      touched.set(keyOf(c, id), state);
      changed.add(c);
    };
    const snaps = (await this.files.list(`${this.root}/snap`)).filter((e) => e.kind === "file" && STAMP.test(e.name)).map((e) => e.name);
    for (const s of snaps) {
      if (this.snaps.has(s)) continue;
      const snap = jsonOf(await this.files.read(`${this.root}/snap/${s}`));
      if (snap && snap.v === 1 && Array.isArray(snap.records)) {
        if (typeof snap.floor === "number") this.floor = Math.max(this.floor, snap.floor);
        if (snap.covers && typeof snap.covers === "object") {
          for (const [d, n] of Object.entries(snap.covers)) if (DEVICE.test(d) && typeof n === "number" && n > (this.seen[d] ?? 0)) this.seen[d] = n;
        }
        for (const r of snap.records) {
          if (!Array.isArray(r) || r.length !== 3 || typeof r[0] !== "string" || !COLLECTION.test(r[0]) || typeof r[1] !== "string") continue;
          const state = stateOf(r[2]);
          if (!state) continue;
          take(r[0], r[1], withState(this.records.get(r[0])?.get(r[1]), state));
          for (const stamp of [state.d, state.p]) if (stamp) this.clock.observe(stamp);
        }
      }
      this.snaps.add(s);
    }
    const logs = new Map<string, number[]>();
    for (const d of await this.files.list(`${this.root}/log`)) {
      if (d.kind !== "folder" || !DEVICE.test(d.name)) continue;
      const ns = (await this.files.list(`${this.root}/log/${d.name}`)).filter((e) => e.kind === "file" && /^[1-9][0-9]{0,15}$/.test(e.name)).map((e) => Number(e.name)).sort((a, b) => a - b);
      logs.set(d.name, ns);
      if (d.name === this.clock.device) continue;
      for (const n of ns) {
        const next = (this.seen[d.name] ?? 0) + 1;
        if (n < next) continue;
        // A gap: the logs after it are read once it has come, so that what is held is every log up to a number.
        if (n > next) break;
        const log = jsonOf(await this.files.read(`${this.root}/log/${d.name}/${n}`));
        if (log && log.v === 1 && Array.isArray(log.changes)) {
          for (const raw of log.changes) {
            const ch = changeOf(raw);
            if (!ch || (ch.s !== undefined && stampMs(ch.s) < this.floor) || (ch.del !== undefined && stampMs(ch.del) < this.floor)) continue;
            take(ch.c, ch.id, withChange(this.records.get(ch.c)?.get(ch.id), ch));
            for (const stamp of [ch.del, ch.s]) if (stamp) this.clock.observe(stamp);
          }
        }
        this.seen[d.name] = n;
      }
    }
    await this.store.save([...touched], [["seen", this.seen], ["snaps", [...this.snaps]], ["floor", this.floor], ["clock", this.clock.value]]);
    if (changed.size > 0) this.notify(changed);
    let found = 0;
    for (const ns of logs.values()) found += ns.length;
    if (found > DB_SNAP_LOGS || (fold && found > 0)) await this.snapshot(snaps, logs);
  }

  /** The database as this device holds it, into a snapshot; then what it holds goes — the snapshots it read, the logs it
   *  holds every one of up to a number. */
  private async snapshot(snaps: string[], logs: Map<string, number[]>): Promise<void> {
    await this.flush();
    const floor = Math.max(this.floor, this.now() - TOMBSTONE_DAYS * DAY_MS);
    const records: [string, string, RecordState][] = [];
    const touched: [string, RecordState | null][] = [];
    for (const [c, m] of this.records) {
      for (const [id, state] of m) {
        const kept = folded(state, floor);
        if (kept) records.push([c, id, kept]);
        else m.delete(id);
        touched.push([keyOf(c, id), kept]);
      }
    }
    const covers = { ...this.seen };
    const name = this.clock.next(this.now());
    await this.files.put(`${this.root}/snap/${name}`, JSON.stringify({ v: 1, floor, covers, records }));
    for (const s of snaps) if (this.snaps.has(s)) await this.files.remove(`${this.root}/snap/${s}`);
    for (const [d, ns] of logs) for (const n of ns) if (n <= (covers[d] ?? 0)) await this.files.remove(`${this.root}/log/${d}/${n}`);
    this.floor = floor;
    this.snaps = new Set([name]);
    await this.store.save(touched, [["snaps", [...this.snaps]], ["floor", floor], ["clock", this.clock.value]]);
  }

  private listen(): void {
    // Another device's change comes as the folder's event; this device's own writes are passed by.
    const own = `${this.root}/log/${this.clock.device}/`;
    let soon: ReturnType<typeof setTimeout> | null = null;
    this.stops.push(this.files.watch((path) => {
      if (this.closed || !path.startsWith(this.root + "/") || path.startsWith(own) || soon) return;
      soon = later_(() => {
        soon = null;
        void this.queue(() => this.pull(false)).then(() => this.settled(), (e) => this.failed(e));
      }, 250);
    }));
    const p = provider();
    const onVisibility = (data: unknown) => {
      const visible = (data as { visible?: boolean }).visible;
      void this.queue(() => (visible === false ? this.flush() : this.pull(false))).then(() => this.settled(), (e) => this.failed(e));
    };
    p?.on?.("visibility", onVisibility);
    this.stops.push(() => p?.off?.("visibility", onVisibility));
    const doc = (globalThis as { document?: { visibilityState?: string; addEventListener?(t: string, h: () => void): void; removeEventListener?(t: string, h: () => void): void } }).document;
    const onHidden = () => {
      if (doc?.visibilityState === "hidden") void this.queue(() => this.flush()).then(() => this.settled(), (e) => this.failed(e));
    };
    doc?.addEventListener?.("visibilitychange", onHidden);
    this.stops.push(() => doc?.removeEventListener?.("visibilitychange", onHidden));
  }

  private notify(collections: Set<string>): void {
    for (const w of this.watchers) if (collections.has(w.c)) this.tell(w);
  }

  private tell(w: { c: string; q: DbQuery; onPage: (page: DbPage) => void; last: string }): void {
    const page = this.run(w.c, w.q);
    const text = JSON.stringify(page);
    if (text === w.last) return;
    w.last = text;
    w.onPage(page);
  }

  private run(c: string, q: DbQuery): DbPage {
    const fields = q.index === undefined ? null : this.schema[c]?.indexes?.[q.index];
    if (q.index !== undefined && !fields) refuse(`no index ${c}.${q.index} in the schema`);
    const equals = q.equals ?? [];
    if (!Array.isArray(equals) || (fields ? equals.length > fields.length : equals.length > 0)) refuse("equals: at most as many values as the index has fields");
    if (q.range !== undefined && q.prefix !== undefined) refuse("a range or a prefix, not both");
    if (fields && (q.range !== undefined || q.prefix !== undefined) && equals.length >= fields.length) refuse("a range or a prefix: on the field after those equals names");
    const limit = q.limit ?? DB_PAGE;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > DB_PAGE_MAX) refuse(`limit: 1 to ${DB_PAGE_MAX}`);
    const rows: { key: unknown[]; id: string; value: DbRecord }[] = [];
    for (const [id, state] of this.records.get(c) ?? []) {
      const value = shown(state);
      if (!value) continue;
      const key = fields ? fields.map((f) => (Object.hasOwn(value, f) ? value[f] : undefined)) : [];
      if (key.some((v) => rank(v) < 0)) continue;
      if (equals.some((v, i) => rank(v) < 0 || order(key[i], v) !== 0)) continue;
      const at = fields ? key[equals.length] : id;
      if (q.prefix !== undefined && !(typeof at === "string" && at.startsWith(q.prefix))) continue;
      const r = q.range;
      if (r && ((r.gt !== undefined && order(at, r.gt) <= 0) || (r.gte !== undefined && order(at, r.gte) < 0) ||
        (r.lt !== undefined && order(at, r.lt) >= 0) || (r.lte !== undefined && order(at, r.lte) > 0))) continue;
      rows.push({ key, id, value });
    }
    const sign = q.order === "desc" ? -1 : 1;
    const compare = (a: { key: unknown[]; id: string }, b: { key: unknown[]; id: string }) => sign * (orderKeys(a.key, b.key) || order(a.id, b.id));
    rows.sort(compare);
    let start = 0;
    if (q.after) {
      let cursor: { key: unknown[]; id: string };
      try {
        const [key, id] = JSON.parse(q.after) as [unknown[], string];
        if (!Array.isArray(key) || typeof id !== "string") throw new Error();
        cursor = { key, id };
      } catch {
        refuse("after: a page's next");
      }
      while (start < rows.length && compare(rows[start]!, cursor) <= 0) start++;
    }
    const page = rows.slice(start, start + limit);
    const last = page[page.length - 1];
    return {
      records: page.map((r) => ({ id: r.id, value: r.value })),
      next: start + limit < rows.length && last ? JSON.stringify([last.key, last.id]) : null,
    };
  }
}

export default grain;

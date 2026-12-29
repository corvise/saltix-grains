/*
 * A slot at a relay, as the page that opened it holds it (Saltix 09-relay §10.3): what a wallet delivers to a code comes
 * to it, a sign-in's (`session.ts`) and a request's of an EVM network (`ask.ts`) alike.
 *
 * The slot belongs to the connection that opened it, so a dropped connection — a phone's browser in the background —
 * opens the same slot again at the same relay, by the slot's word, and is given what came meanwhile. Whose code the slot
 * is, how long it lives and what its payloads mean are its holder's.
 */
import { b64url, equal, fromB64Loose } from "./codec.js";
import type { Dial, Frame, RelayLink } from "./relay.js";

/** The slot is opened again this often, so it never goes idle (5 minutes, 09-relay §10.3). */
export const KEEP_MS = 60_000;
/** A slot lives this long in all; the page gives up waiting then (09-relay §10.3). */
export const SLOT_LIFE_MS = 30 * 60_000;
/** How long the relay has to answer `link_open`. */
export const OPEN_MS = 10_000;
/** How long the relay has to answer the opening that keeps a slot, on the slot's own connection (`keepOpen`). One that
 *  says nothing so long died with no close — a phone's browser back from the wallet, a network changed —, and the page
 *  opens its slot on a new one by its word (09-relay §10.3 step 6b). */
export const ALIVE_MS = 3_000;
/** How long the relay's word on a delivery is waited for (19-connect §14.2). */
export const DELIVERED_MS = 5_000;
/** Waits between attempts to open the same slot again after its connection dropped. */
const REOPEN_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];
/** How often a hidden page looks whether it is in front again, between a dropped connection and `wake()`. */
const HIDDEN_CHECK_MS = 15_000;

/** What a page's code gives its slots: the relays, a clock, and whether the visitor sees the page. Given in part, the
 *  rest is the browser's own. */
export interface SlotHost {
  relays: readonly string[];
  dial: Dial;
  now: () => number;
  setTimeout: (f: () => void, ms: number) => unknown;
  clearTimeout: (t: unknown) => void;
  random: () => number;
  /** Whether the page is in front of the visitor: a hidden one dials nothing. */
  visible: () => boolean;
  telemetry: (event: string, meta?: Record<string, string | number | boolean>) => void;
}

/** `given` with the browser's own clock, timers and dice where it names none. */
export function slotHost(given: Pick<SlotHost, "relays" | "dial" | "telemetry"> & Partial<SlotHost>): SlotHost {
  return {
    relays: given.relays,
    dial: given.dial,
    telemetry: given.telemetry,
    now: given.now ?? (() => Date.now()),
    setTimeout: given.setTimeout ?? ((f, ms) => setTimeout(f, ms)),
    clearTimeout: given.clearTimeout ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>)),
    random: given.random ?? Math.random,
    visible: given.visible ?? (() => typeof document === "undefined" || document.visibilityState !== "hidden"),
  };
}

/** The relays in an order of their own at each asking, so that no one of them carries every page. */
export function shuffled(host: SlotHost): string[] {
  const a = [...host.relays];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(host.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** The relay's number among the page's own, from one: what telemetry says of it. */
export const placeOf = (host: SlotHost, base: string): number => host.relays.indexOf(base) + 1;

/** A connection that holds a slot, as the relay answered its opening. */
export interface Opened {
  link: RelayLink;
  /** The relay's node key, which the code names. */
  relay: Uint8Array;
  /** The slot's word — the opener's, 32 bytes of the relay's own (09-relay §10.3 step 6b) —, or null from a relay of
   *  before it. */
  word: Uint8Array | null;
  /** What the relay sent right behind its answer: the payloads the slot held. */
  early: Frame[];
}

/**
 * A connection to `base` holding slot `sid`, or null. The first opening asks for the slot's word; `own` is of a slot
 * this page opened before — its word, and the number of the last payload the page has, after which the relay gives what
 * the slot holds (09-relay §10.3 step 6b). A relay of before the word reads `sid` alone, and answers with none.
 */
export async function openSlot(host: SlotHost, base: string, sid: Uint8Array, own: { word: Uint8Array | null; after: number } | null = null): Promise<Opened | null> {
  let link: RelayLink;
  const failed = (kind: string) => host.telemetry("slot_failed", { kind, relay: placeOf(host, base) });
  try {
    link = await host.dial(base);
  } catch {
    failed("unreachable");
    return null;
  }
  // What the relay sends right after `link_opened` — the payload a parked slot held (09-relay §10.3 step 6a) — arrives
  // before the slot is held: kept, and handed to its holder then.
  const early: Frame[] = [];
  const answer = await new Promise<Frame | null>((resolve) => {
    const timer = host.setTimeout(() => resolve(null), OPEN_MS);
    let opened = false;
    link.onFrame = (f) => {
      if (opened) {
        early.push(f);
        return;
      }
      if (f.type === "link_opened" || (f.type === "error" && f.detail === "link_open")) {
        opened = true;
        host.clearTimeout(timer);
        resolve(f);
      }
    };
    link.onClose = () => {
      host.clearTimeout(timer);
      resolve(null);
    };
    link.send({ type: "link_open", sid: b64url(sid), guard: true, ...(own?.word ? { token: b64url(own.word) } : {}), ...(own ? { after: own.after } : {}) });
  });
  if (!answer || answer.type !== "link_opened") {
    failed(answer ? String(answer.message ?? "error") : "no_answer");
    link.close();
    return null;
  }
  const relay = fromB64Loose(String(answer.relay ?? "")) ?? link.relay;
  if (relay.length !== 32) {
    // No relay key to put in a code: the slot it holds is of no use.
    failed("relay_key");
    link.close();
    return null;
  }
  return { link, relay, word: wordOf(answer), early };
}

/** The slot's word as a relay's `link_opened` says it (`token`), or null. */
function wordOf(opened: Frame): Uint8Array | null {
  const said = fromB64Loose(String(opened.token ?? ""));
  return said?.length === 32 ? said : null;
}

/** What the holder of a slot hears of it. */
export interface SlotEvents {
  /** A payload came, sealed as it is: anyone who saw the code can deliver one. */
  payload(sealed: Uint8Array): void;
  /** The connection dropped and is being opened again (true), or is back (false). */
  reconnecting(on: boolean): void;
  /** The slot is no longer the page's: another connection took it by its word — another tab that shares what this one
   *  kept, which a duplicated tab does —, or another relay answers at its path, and the code names the old one. The
   *  holder closes it, or goes on with what it has. */
  lost(why: "taken" | "other_relay"): void;
  /** The slot has another word: a holder that keeps the slot across a reload keeps the new one. */
  worded(): void;
}

/** A slot this page holds: listened to, kept open, and opened again when its connection drops. */
export class HeldSlot {
  /** The connection, while there is one. */
  private link: RelayLink | null = null;
  /** The number of the last payload this page took of the slot as the relay holds it now (`seq`), 0 for none: a new
   *  connection asks for what came after it. A slot the relay made anew — it had let the old one go — numbers from one
   *  again, and says so by a word that is another (`adopt`). */
  private got = 0;
  /** Whether the slot is kept open and opened again: while its code is the page's own. */
  private kept = false;
  /** Whether what comes to it is heard. */
  private heard = true;
  private attempt = 0;
  /** The wait for the relay's answer to the opening that keeps the slot, while one runs, and when it was asked. */
  private asked: unknown = null;
  private askedAt = 0;
  private timers = new Set<unknown>();
  /** Told when a slot that is not kept lost its connection (`rest`). */
  private gone: () => void = () => {};
  /** Deliveries the relay has not answered yet, in the order they went. */
  private delivering: Array<{ sid: string; settled: (delivered: boolean) => void }> = [];

  constructor(
    private readonly host: SlotHost,
    readonly base: string,
    readonly sid: Uint8Array,
    /** The node key of the relay that holds it. */
    readonly relay: Uint8Array,
    /** The slot's word at its relay, or null from a relay of before it: with it the page takes its slot on a new
     *  connection at once, whatever became of the old one, and nobody who only read the code takes it up. */
    public word: Uint8Array | null,
    /** When it is of no use any more, by the host's clock: it is kept open no longer. */
    private readonly until: number,
    private readonly events: SlotEvents,
  ) {}

  get connected(): boolean {
    return this.link !== null;
  }

  /** Listen on `opened`'s connection and keep the slot open; without one, open the slot as after a dropped connection. */
  hold(opened: Opened | null): void {
    this.keep();
    if (opened) this.attach(opened);
    else {
      this.events.reconnecting(true);
      void this.reopen();
    }
  }

  /** Keep the slot open from now on: as it is first held, and again where it rested. */
  keep(): void {
    this.kept = true;
    this.attempt = 0;
    const again = () =>
      this.after(KEEP_MS, () => {
        this.keepOpen();
        again();
      });
    again();
  }

  /** Go on listening while the connection lasts, and neither keep it nor open it again; `gone` hears of its end. */
  rest(gone: () => void): void {
    this.gone = gone;
    this.loose();
  }

  /** Hear nothing more: the connection stays for what the page still has to deliver, and then the slot ends. */
  settle(): void {
    this.heard = false;
    this.loose();
  }

  /** The page is in front again: a dropped connection is opened at once, and one that looks open is asked whether it
   *  is — behind the wallet a phone's browser loses its socket with no close, and the wallet's word went to the slot
   *  meanwhile. */
  wake(): void {
    if (!this.kept) return;
    if (this.link) this.keepOpen();
    else {
      this.attempt = 0;
      void this.reopen();
    }
  }

  /**
   * `link_deliver` on the slot's own connection, which a relay takes from a connection holding a slot (09-relay §10.3
   * step 5), and the relay's word on it: whether it was delivered, or null where the relay said nothing in time.
   */
  deliver(relay: Uint8Array, sid: Uint8Array, payload: Uint8Array): Promise<boolean | null> {
    return new Promise((resolve) => {
      const to = b64url(sid);
      const end = (delivered: boolean | null) => {
        this.host.clearTimeout(timer);
        this.delivering = this.delivering.filter((d) => d !== entry);
        resolve(delivered);
      };
      const entry = { sid: to, settled: end };
      const timer = this.host.setTimeout(() => end(null), DELIVERED_MS);
      this.delivering.push(entry);
      if (!this.link?.send({ type: "link_deliver", relay: b64url(relay), sid: to, payload: b64url(payload) })) end(false);
    });
  }

  /**
   * The page lets the slot go with its connection. `ended` says it is over for good, and the relay is told (`link_close`,
   * 09-relay §10.3 step 6c): a wallet that delivers to it later hears that nobody waits there, where a slot left parked
   * took its payload for nobody. Without it the slot stays the page's at the relay — parked, for a page that opens it
   * again. A relay of before the frame says it is unknown to a connection that is already closing.
   */
  close(ended: boolean): void {
    this.settle();
    const link = this.drop();
    if (ended) link?.send({ type: "link_close", sid: b64url(this.sid) });
    link?.close();
  }

  private loose(): void {
    this.kept = false;
    for (const t of this.timers) this.host.clearTimeout(t);
    this.timers.clear();
    this.answered();
  }

  /** The connection is this slot's no more; what was on its way through it was not delivered. */
  private drop(): RelayLink | null {
    const link = this.link;
    this.link = null;
    if (link) link.onClose = () => {};
    for (const d of [...this.delivering]) d.settled(false);
    return link;
  }

  private attach({ link, early }: Opened): void {
    this.link = link;
    link.onFrame = (f) => this.onFrame(f);
    link.onClose = () => {
      if (this.link !== link) return;
      this.drop();
      if (!this.kept) return this.gone();
      this.events.reconnecting(true);
      void this.reopen();
    };
    for (const f of early) this.onFrame(f);
  }

  private onFrame(f: Frame): void {
    const sid = b64url(this.sid);
    if (f.type === "link_delivered" || (f.type === "error" && f.detail === "link_deliver")) {
      // The relay answers in the order it was asked, and an error names no slot.
      const of = f.type === "error" ? this.delivering[0] : this.delivering.find((d) => d.sid === f.sid);
      of?.settled(f.type === "link_delivered" && f.delivered === true);
      return;
    }
    if (!this.heard) return;
    if (f.type === "link_opened" && f.sid === sid) {
      this.adopt(wordOf(f));
      this.answered();
      return;
    }
    if (f.type === "error" && f.detail === "link_open" && f.message === "sid_taken") {
      if (this.kept) this.events.lost("taken");
      return;
    }
    if (f.type !== "link_payload" || f.sid !== sid) return;
    // Each payload has its number in the slot (09-relay §10.3 step 6b), and the last one taken is what a new
    // connection names. A relay of before the word says none.
    if (typeof f.seq === "number" && Number.isSafeInteger(f.seq) && f.seq > this.got) this.got = f.seq;
    const sealed = fromB64Loose(String(f.payload ?? ""));
    if (sealed) this.events.payload(sealed);
  }

  /** The relay answered the opening that keeps the slot, or nobody waits for its answer any more. */
  private answered(): void {
    if (this.asked === null) return;
    this.host.clearTimeout(this.asked);
    this.asked = null;
  }

  /** The word the relay says is the slot's. Another than the page had is of a slot the relay made anew, having let the
   *  old one go — idle, or for room (09-relay §10.3, 7) —: nothing of it was taken yet, its payloads number from one. */
  private adopt(word: Uint8Array | null): void {
    if (word === this.word || (word && this.word && equal(word, this.word))) return;
    this.word = word;
    this.got = 0;
    this.events.worded();
  }

  /**
   * The slot is opened again on its own connection: it never goes idle at the relay, and the relay's answer says the
   * connection lives. One that says nothing for `ALIVE_MS` died with no close: the relay would count it the slot's
   * holder for a minute and a half more, and what the wallet delivers goes into it. The page lets it go and opens the
   * slot on a new connection — by its word at once, and given what it missed. A wait that ends long past its time was
   * the page's own sleep, not the relay's silence: it is asked again.
   */
  private keepOpen(): void {
    const link = this.link;
    if (!link || this.host.now() >= this.until) return;
    // With `guard`, as the first opening: a relay that had let the slot go makes it anew by this one.
    link.send({ type: "link_open", sid: b64url(this.sid), guard: true });
    this.answered();
    this.askedAt = this.host.now();
    this.asked = this.host.setTimeout(() => {
      this.asked = null;
      if (this.link !== link) return;
      if (this.host.now() - this.askedAt >= 2 * ALIVE_MS) return this.keepOpen();
      this.host.telemetry("link_silent", { word: this.word !== null, hidden: !this.host.visible() });
      this.drop()?.close();
      this.events.reconnecting(true);
      void this.reopen();
    }, ALIVE_MS);
  }

  /** Open the same slot again at the same relay, with growing waits. While the page is hidden nothing is dialed: a
   *  phone's browser in the background has no network, each attempt would fail and count, and the relay keeps the slot
   *  parked with what the wallet delivers (09-relay §10.3 step 6a); `wake()` opens it the moment the page is in front
   *  again. */
  private async reopen(): Promise<void> {
    if (!this.kept || this.link) return;
    if (!this.host.visible()) {
      this.after(HIDDEN_CHECK_MS, () => void this.reopen());
      return;
    }
    const opened = await openSlot(this.host, this.base, this.sid, { word: this.word, after: this.got });
    if (!this.kept || this.link) {
      opened?.link.close();
      return;
    }
    if (!opened) {
      const wait = REOPEN_MS[Math.min(this.attempt++, REOPEN_MS.length - 1)]!;
      this.after(wait, () => void this.reopen());
      return;
    }
    if (!equal(opened.relay, this.relay)) {
      opened.link.close();
      this.host.telemetry("reconnect", { ok: false, kind: "other_relay" });
      this.events.reconnecting(false);
      this.events.lost("other_relay");
      return;
    }
    this.adopt(opened.word);
    this.attach(opened);
    this.attempt = 0;
    this.events.reconnecting(false);
    this.host.telemetry("reconnect", { ok: true, given: opened.early.length });
  }

  private after(ms: number, f: () => void): void {
    const t = this.host.setTimeout(() => {
      this.timers.delete(t);
      f();
    }, ms);
    this.timers.add(t);
  }
}

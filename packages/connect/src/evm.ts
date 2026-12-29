// A site's visitor signs on other EVM networks with their Saltix (Saltix 70-evm-for-apps §10). `connectEvm` is the wallet
// behind the same provider a mini-app has (`@saltix/grain/evm`): the address and each signature are asked by a code of
// their own — a QR code on a computer, a link on the phone itself — and answered at a slot of a relay. Saltix signs and
// hands the bytes back; it reaches no such network, so what reads, prices and sends is the site's own node.
//
// The person agrees to this browser, not to the site's name: the page signs its requests with a key it keeps for its
// origin (`pagekey.ts`), and Saltix signs for the keys the person agreed to.
import { type NetworkName, connectOriginOk } from "@saltix/grain-server/web";
import {
  ErrorCode, type EvmAccounts, type EvmProvider, type EvmProviderOptions, type EvmSigning, type EvmWallet, GrainError, announceEvm, evmProvider,
  evmSigning,
} from "@saltix/grain/evm";
import {
  type AskRead, type AskSlot, CHAINS_MOST, Gathered, type PageAsk, REQUEST_LIFE_MS, REQUEST_MOST, askLinks, askText, cut, fitsLink, openAsk, sealBack,
  signRequest,
} from "./ask.js";
import type { OfferView } from "./client.js";
import { equal } from "./codec.js";
import { type DialogOptions, openEvmDialog } from "./dialog.js";
import { type PageKeys, keptKeys } from "./pagekey.js";
import { qrCode } from "./qr.js";
import { type Dial, dialWebSocket } from "./relay.js";
import { boxPublic, randomSecret } from "./seal.js";
import { HeldSlot, type SlotHost, openSlot, placeOf, shuffled, slotHost } from "./slot.js";
import { type KeptStorage, defaultStorage } from "./store.js";

export {
  ErrorCode, EvmNodeError, GrainError, announceEvm, evmProvider,
  type EvmAccount, type EvmAccounts, type EvmMessage, type EvmNumber, type EvmProvider, type EvmProviderOptions, type EvmSigned,
  type EvmTransaction, type EvmTypedData, type EvmWallet,
} from "@saltix/grain/evm";

/** How long past a request's end its answer is still waited for: one given in time may be on its way, and a page back
 *  from behind the wallet takes its slot first. */
export const LATE_MS = 15_000;
/** The same wallet asks for the request again where it did not get it whole; one handed over so lately is on its way. */
const HAND_AGAIN_MS = 5_000;
/** The key the connection is kept under in `localStorage`. */
export const EVM_STORAGE_KEY = "saltix-connect-evm";

export interface EvmConnectOptions {
  /** The kind of network the relays are of: `mainnet`, `testnet` — Saltix's test network — or `devnet`. A relay of
   *  another kind is refused. */
  network: NetworkName;
  /** Relays the page opens its slots at, as `createConnect` takes them (docs/connect.md, "Relays"). */
  relays: readonly string[];
  /** The EVM networks the site works on, by their numbers: 1 to 16 of those Saltix knows (docs/evm.md). */
  chains: readonly number[];
  /** How a request is shown: by Saltix's dialog, whose language and theme these are, or by a function of the site's own,
   *  which returns the way to take it away. */
  show?: DialogOptions | ((ask: EvmAsk) => () => void);
  /** The page's origin as the browser serializes it; `location.origin` by default. */
  origin?: string;
  /** Where the connection is kept: `localStorage` by default; null keeps it for this page only. */
  storage?: KeptStorage | null;
  /** Where the page's key is kept: this origin's IndexedDB by default. */
  keys?: PageKeys;
  /** How the page reaches a relay: the browser's WebSocket by default. */
  dial?: Dial;
  /** Ends the wallet, for a page that makes one for a part of itself: a request under way is closed as its dialog would
   *  close it, nothing is asked any more, and what the page heard of its other tabs is heard no longer. */
  signal?: AbortSignal;
  /** Events worth counting (`evm_asked`, `evm_read`, `evm_answered`, `evm_refused`…), with numbers and reasons only: never
   *  an address, an amount, a contract, a text, a key or a slot. */
  telemetry?: (event: string, meta?: Record<string, string | number | boolean>) => void;
  /** The browser's user agent (tests): on Android the Open Saltix link is an intent link. */
  userAgent?: string;
  /** The clock, the timers and the dice (tests). */
  host?: Partial<SlotHost>;
}

/** Where a request stands, for whoever shows it. */
export type EvmAskView =
  /** No code yet: a relay is being asked for a slot. */
  | { state: "opening" }
  /** The code waits to be read; `code.expiresAt` is when another replaces it. `carried`: whether its links hold the
   *  request. One too long for a link is for a phone that reads the code off this screen, and Saltix on this device
   *  would be brought nothing by it. */
  | { state: "code"; code: OfferView; carried: boolean }
  /** A wallet read the code and has the request: the person decides there. */
  | { state: "read"; code: OfferView }
  /** A second phone read the code. The first one's answer still counts. */
  | { state: "read_by_another"; code: OfferView }
  /** No relay answered, one was of another network, or the time to answer passed: `renew` begins again. */
  | { state: "failed"; reason: "no_relay" | "network" | "late" };

/** One request on its way to the person. */
export interface EvmAsk {
  readonly is: PageAsk["is"];
  /** Tells where it stands, now and at each change. */
  watch(onChange: (view: EvmAskView) => void): void;
  /** The visitor went to Saltix on this phone by the code's link. */
  handOff(): void;
  /** A new code for the same request. */
  renew(): void;
  /** The visitor closed it: the request is over, `UserRejected`. */
  cancel(): void;
}

/** What the page keeps of the person's yes. It is public, and grants nothing: the wallet answers the page's key. */
interface Kept {
  /** The page's key it was given to, as its bytes in hex. */
  key: string;
  answer: EvmAccounts;
}

const IS: Record<EvmSigning, Exclude<PageAsk["is"], "account">> = { signTransaction: "transaction", signTypedData: "typed_data", signMessage: "message" };

const hexOf = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const isHex = (value: unknown): value is string => typeof value === "string" && /^0x([0-9a-fA-F]{2})*$/.test(value);

/** Whether `value` is what this request is answered with. */
function answers(is: PageAsk["is"], value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<EvmAccounts> & { raw?: unknown; hash?: unknown; signature?: unknown };
  if (is === "transaction") return isHex(v.raw) && isHex(v.hash);
  if (is !== "account") return isHex(v.signature);
  return (
    Array.isArray(v.accounts) && v.accounts.every((a) => typeof a === "object" && a !== null && /^0x[0-9a-fA-F]{40}$/.test(String(a.address))) &&
    Array.isArray(v.chains) && v.chains.every((id) => Number.isSafeInteger(id))
  );
}

/** One request, from its first code to its answer. */
class Asking implements EvmAsk {
  readonly is: PageAsk["is"];
  private view: EvmAskView = { state: "opening" };
  private watchers: Array<(view: EvmAskView) => void> = [];
  /** Counts the codes: what was begun for an earlier one is void. */
  private code = 0;
  private held: HeldSlot | null = null;
  private secret: Uint8Array | null = null;
  private timer: unknown = null;
  /** The wallet that read the code first, and when the request was last handed to it. */
  private reader: AskRead | null = null;
  private handing = false;
  private handedAt = 0;
  /** The parts of the request that did not get to the wallet yet. */
  private left: Uint8Array[] = [];
  /** The person took the code to Saltix on this phone. */
  private away = false;
  private gathered = new Gathered();
  private over = false;

  constructor(
    private readonly host: SlotHost,
    private readonly o: { network: string; origin: string; userAgent: string; keys: PageKeys },
    private readonly ask: PageAsk,
    /** The request's end: its answer, or why there is none. */
    private readonly ended: (result: { answered: unknown } | GrainError) => void,
  ) {
    this.is = ask.is;
  }

  watch(onChange: (view: EvmAskView) => void): void {
    this.watchers.push(onChange);
    onChange(this.view);
  }

  handOff(): void {
    if (this.view.state !== "code") return;
    this.away = true;
    this.host.telemetry("link_opened", { is: this.is });
  }

  renew(): void {
    if (!this.over) this.begin();
  }

  cancel(): void {
    if (this.over) return;
    this.host.telemetry("cancelled", { is: this.is, state: this.view.state });
    this.end(new GrainError(ErrorCode.UserRejected, "the request was closed on the page"));
  }

  /** The page is in front again. */
  wake(): void {
    this.held?.wake();
  }

  begin(): void {
    // A browser that cannot make or use the page's key asks for nothing.
    this.open().catch((e: unknown) => this.end(new GrainError(ErrorCode.Failed, `this browser cannot sign the request: ${e instanceof Error ? e.message : String(e)}`)));
  }

  /** A slot at a relay that answers, and the request's code over it. */
  private async open(): Promise<void> {
    const code = ++this.code;
    this.leave();
    this.reader = null;
    this.away = false;
    this.gathered = new Gathered();
    this.show({ state: "opening" });
    const sid = randomSecret();
    const secret = randomSecret();
    for (const base of shuffled(this.host)) {
      const opened = await openSlot(this.host, base, sid);
      if (code !== this.code) return opened?.link.close();
      if (!opened) continue;
      if (opened.link.network !== this.o.network) {
        opened.link.close();
        return this.failed("network");
      }
      const slot: AskSlot = { relay: opened.relay, sid, boxKey: boxPublic(secret), origin: this.o.origin };
      const at = this.host.now();
      const until = at + REQUEST_LIFE_MS;
      const key = await this.o.keys.take();
      const signed = await signRequest({ sid, origin: this.o.origin, key: key.public, at, until, ask: this.ask }, key.sign);
      if (code !== this.code) return opened.link.close();
      const text = askText(slot);
      const shown: OfferView = { text, ...askLinks(slot, signed, this.o.userAgent), qr: qrCode(text), expiresAt: until };
      this.secret = secret;
      this.held = new HeldSlot(this.host, base, sid, opened.relay, opened.word, until + LATE_MS, {
        payload: (sealed) => this.onPayload(slot, signed, shown, sealed),
        reconnecting: () => {},
        lost: () => this.begin(),
        worded: () => {},
      });
      this.host.telemetry("asked", { is: this.is, relay: placeOf(this.host, base), bytes: signed.length });
      this.show({ state: "code", code: shown, carried: fitsLink(signed) });
      this.at(until, () => this.expire());
      this.held.hold(opened);
      return;
    }
    this.failed("no_relay");
  }

  private onPayload(slot: AskSlot, signed: Uint8Array, shown: OfferView, sealed: Uint8Array): void {
    const came = this.secret && openAsk(this.secret, slot, sealed);
    if (!came) return;
    if ("read" in came) return this.read(slot, signed, { ...shown, expiresAt: null }, came.read);
    const message = this.gathered.take(came.part);
    if (message) this.answered(message);
  }

  /** A wallet read the code: the request is handed to the first that says so, and to no other — whoever saw the code on a
   *  screen can read it too, and the request is the person's own. */
  private read(slot: AskSlot, signed: Uint8Array, shown: OfferView, read: AskRead): void {
    if (this.reader && !(equal(this.reader.key, read.key) && equal(this.reader.sid, read.sid))) {
      this.host.telemetry("read_again", { is: this.is });
      this.show({ state: "read_by_another", code: shown });
      return;
    }
    if (!this.reader) {
      this.reader = read;
      this.host.telemetry("read", { is: this.is });
      this.show({ state: "read", code: shown });
    }
    if (this.handing || this.host.now() - this.handedAt < HAND_AGAIN_MS) return;
    void this.hand(slot, signed, read);
  }

  private async hand(slot: AskSlot, signed: Uint8Array, read: AskRead): Promise<void> {
    const held = this.held!;
    // What did not get through, and nothing beside it: a relay takes forty deliveries a minute of one page, and a long
    // request is most of them. Whole and asked for again, all of it. Within `PARTS_MOST`: a request is of `REQUEST_MOST`
    // at the most.
    const parts = this.left.length > 0 ? this.left : cut(signed)!;
    this.handing = true;
    const came = await Promise.all(parts.map((part) => held.deliver(read.relay, read.sid, sealBack(slot, read, part))));
    if (held !== this.held) return;
    this.handing = false;
    this.left = parts.filter((_, n) => came[n] !== true);
    const whole = this.left.length === 0;
    // Not whole, the rest goes as soon as the wallet asks again.
    this.handedAt = whole ? this.host.now() : 0;
    this.host.telemetry("handed", { is: this.is, parts: parts.length, whole });
  }

  /** The wallet's word: an answer, or a refusal with its reason. What is neither is somebody else's, who saw the code. */
  private answered(message: Uint8Array): void {
    let word: { answered?: unknown; refused?: { code?: unknown; message?: unknown; why?: unknown } };
    try {
      word = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(message)) as typeof word;
    } catch {
      return this.host.telemetry("ignored", { is: this.is, kind: "form" });
    }
    if (word?.answered !== undefined && answers(this.is, word.answered)) {
      this.host.telemetry("answered", { is: this.is, away: this.away });
      return this.end({ answered: word.answered });
    }
    const refused = word?.refused;
    if (typeof refused?.code !== "number") return this.host.telemetry("ignored", { is: this.is, kind: "answer" });
    const why = typeof refused.why === "string" ? { why: refused.why } : undefined;
    this.host.telemetry("refused", { is: this.is, code: refused.code, ...why });
    this.end(new GrainError(refused.code, String(refused.message ?? "Saltix refused it"), why));
  }

  /** The request's time is over: one nobody read is asked anew under a new code; one that was read, or taken to Saltix on
   *  this phone, waits a moment for the answer that may be on its way. A page behind the wallet looks when it is back. */
  private expire(): void {
    if (!this.host.visible()) return this.at(this.host.now() + LATE_MS, () => this.expire());
    if (!this.reader && !this.away) return this.begin();
    this.at(this.host.now() + LATE_MS, () => this.failed("late"));
  }

  private failed(reason: "no_relay" | "network" | "late"): void {
    this.leave();
    this.host.telemetry("failed", { is: this.is, reason });
    this.show({ state: "failed", reason });
  }

  private end(result: { answered: unknown } | GrainError): void {
    if (this.over) return;
    this.over = true;
    this.code++;
    this.leave();
    this.ended(result);
  }

  /** The code's slot goes, for good: a wallet that delivers to it later hears that nobody waits there. */
  private leave(): void {
    this.held?.close(true);
    this.held = null;
    this.handing = false;
    this.handedAt = 0;
    this.left = [];
    this.secret?.fill(0);
    this.secret = null;
    if (this.timer !== null) this.host.clearTimeout(this.timer);
    this.timer = null;
  }

  private at(when: number, f: () => void): void {
    if (this.timer !== null) this.host.clearTimeout(this.timer);
    this.timer = this.host.setTimeout(() => {
      this.timer = null;
      f();
    }, Math.max(0, when - this.host.now()));
  }

  private show(view: EvmAskView): void {
    this.view = view;
    for (const told of this.watchers) told(view);
  }
}

/** A site's wallet on other EVM networks: the visitor's Saltix. */
export interface EvmConnect extends EvmWallet {
  /** A provider for a library of Ethereum's (viem, ethers, wagmi) over this wallet and the site's own nodes; it announces
   *  itself by EIP-6963, so that a library lists Saltix by itself. */
  provider(options: EvmProviderOptions): EvmProvider;
  /** Forgets the address and the page's key: the next request connects anew. The site's row stays in the person's Saltix
   *  until they take it away there, and is worth nothing without the key. */
  disconnect(): Promise<void>;
}

/** Saltix as the wallet of this site on the EVM networks `chains`. */
export function connectEvm(o: EvmConnectOptions): EvmConnect {
  const origin = o.origin ?? (typeof location === "undefined" ? "" : location.origin);
  if (!connectOriginOk(origin)) throw new TypeError(`Saltix Connect: ${origin || "no origin"} is not a page's origin as a browser serializes it`);
  const chains = [...new Set(o.chains)];
  if (chains.length < 1 || chains.length > CHAINS_MOST || !chains.every((id) => Number.isSafeInteger(id) && id > 0)) {
    throw new TypeError(`Saltix Connect: chains names 1 to ${CHAINS_MOST} EVM networks by their numbers`);
  }
  const telemetry = o.telemetry ?? (() => {});
  const host = slotHost({ ...o.host, relays: o.relays, dial: o.dial ?? dialWebSocket, telemetry: (event, meta) => telemetry(`evm_${event}`, meta) });
  const storage = o.storage === undefined ? defaultStorage() : o.storage;
  const keys = o.keys ?? keptKeys();
  const userAgent = o.userAgent ?? (typeof navigator === "undefined" ? "" : navigator.userAgent);
  const show = typeof o.show === "function" ? o.show : (ask: EvmAsk) => openEvmDialog(ask, o.show as DialogOptions | undefined);
  const watchers = new Set<(answer: EvmAccounts) => void>();
  let asking: Asking | null = null;

  const load = (): Kept | null => {
    try {
      const kept = JSON.parse(storage?.getItem(EVM_STORAGE_KEY) ?? "null") as Kept | null;
      return kept && /^[0-9a-f]{64}$/.test(kept.key) && answers("account", kept.answer) ? kept : null;
    } catch {
      return null;
    }
  };
  let kept = load();

  /** What the person agreed to, of the networks the site names now. */
  const standing = (): EvmAccounts => {
    const agreed = kept?.answer.chains.filter((id) => chains.includes(id)) ?? [];
    return kept && agreed.length > 0 ? { ...kept.answer, chains: agreed } : { accounts: [], chains: [], why: "no_consent" };
  };
  const tell = () => {
    const answer = standing();
    for (const told of [...watchers]) told(answer);
  };
  const keep = (next: Kept | null) => {
    kept = next;
    try {
      if (next) storage?.setItem(EVM_STORAGE_KEY, JSON.stringify(next));
      else storage?.removeItem(EVM_STORAGE_KEY);
    } catch {
      /* storage unavailable: the connection lasts this page */
    }
    tell();
  };

  // Another tab of this site connected or disconnected.
  if (storage && typeof addEventListener === "function") {
    addEventListener("storage", (e: Event) => {
      const key = (e as StorageEvent).key;
      if (key !== null && key !== EVM_STORAGE_KEY) return;
      kept = load();
      tell();
    }, { signal: o.signal });
  }
  // A page behind the wallet lost its connection: it takes its slot, and the answer in it, the moment it is in front.
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", () => {
      if (host.visible()) asking?.wake();
    }, { signal: o.signal });
  }
  o.signal?.addEventListener("abort", () => asking?.cancel(), { once: true });

  /** One request to the person, shown until it ends. */
  const request = async (ask: PageAsk): Promise<unknown> => {
    if (o.signal?.aborted) throw new GrainError(ErrorCode.UserRejected, "the page ended this wallet");
    if (asking) throw new GrainError(ErrorCode.RateLimited, "another request waits for the person", { why: "busy" });
    let close = () => {};
    try {
      return await new Promise<unknown>((resolve, reject) => {
        const one = new Asking(host, { network: o.network, origin, userAgent, keys }, ask, (result) =>
          result instanceof GrainError ? reject(result) : resolve(result.answered));
        asking = one;
        close = show(one);
        one.begin();
      });
    } catch (e) {
      // The person took this browser off in Saltix, or never agreed to its key: the page has no address any more.
      if (e instanceof GrainError && e.data?.why === "no_consent" && kept) keep(null);
      throw e;
    } finally {
      asking = null;
      close();
    }
  };

  const connect: EvmConnect = {
    async account(options = {}) {
      if (kept && hexOf((await keys.take()).public) !== kept.key) keep(null);
      const now = standing();
      if (!options.ask || chains.every((id) => now.chains.includes(id))) return now;
      const answer = (await request({ is: "account", chains })) as EvmAccounts;
      if (answer.accounts.length === 0) {
        // The account has no address on these networks, and the page is told so: nothing is connected.
        if (kept) keep(null);
        return answer;
      }
      keep({ key: hexOf((await keys.take()).public), answer });
      return standing();
    },
    ...evmSigning(async (kind, asked) => {
      const now = await connect.account();
      if (now.accounts.length === 0) throw new GrainError(ErrorCode.NotPermitted, "the person has not connected an address to this site", { why: "no_consent" });
      const text = JSON.stringify(asked);
      if (new TextEncoder().encode(text).length > REQUEST_MOST) throw new GrainError(ErrorCode.InvalidParams, "the request is longer than Saltix reads", { why: "too_long" });
      return request({ is: IS[kind], request: text });
    }),
    watch(onChange) {
      watchers.add(onChange);
      return () => watchers.delete(onChange);
    },
    provider(options) {
      const made = evmProvider(connect, options);
      announceEvm(made);
      return made;
    },
    async disconnect() {
      keep(null);
      await keys.forget();
      telemetry("evm_disconnected");
    },
  };
  return connect;
}

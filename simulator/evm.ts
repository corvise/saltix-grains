/**
 * The person's key on other EVM networks as the simulator plays it (Saltix 70-evm-for-apps §9; bridge version 6): the
 * door Saltix's app has (`EvmDoor`), over the judge Saltix has — the chain's client in WebAssembly, which reads a request,
 * refuses what is never signed and signs —, the keys of two test phrases everybody knows, and a preview of the sheet. The
 * signatures are real and the money is not: whoever sends coins to these addresses gives them away.
 */
import { load } from "@salarium/client";
import {
  DEV_CLIENT, EVM_DECLARED_IN, EvmDoor,
  type EvmKept, type EvmNetwork, type EvmReading,
} from "../packages/grain/src/rules";
import { sealedOrigin } from "../packages/server/src/sign-in";
import { type SheetHost, type SheetManifest, el, sheetIn } from "./connect-sheet";

/** The plain BIP-39 seed of "test test test test test test test test test test test junk", which development nodes give
 *  coins to (Anvil, Hardhat), and of "abandon … about", the phrase before it of an account whose phrase was replaced. */
const SEED = "0x9dfc3c64c2f8bede1533b6a79f8570e5943e0b8fd1cf77107adf7b72cef42185d564a3aee24cab43f80e3c4538087d70fc824eabbad596a23c97b6ee8322ccc0";
const EARLIER = "0x5eb00bbddcf069084889a8ab9155568165f5c453ccb85e70811aaed6f6da5fc19a5ac40b389cd370d086206dec8aa6c43daea6690f20ad3d8d48b2d2ce9e38e4";

/** What the simulator's account is, on other networks: every state a page meets in Saltix. */
export const EVM_STATES = {
  phone: "The phone signs, of the account's phrase",
  keystone: "A Keystone signs",
  retired: "The phrase was replaced: the earlier address too",
  elsewhere: "The key is on another device",
  none: "The account has no such address (no_key)",
  fails: "Signs, and the answer is lost (5000)",
} as const;
export type EvmState = keyof typeof EVM_STATES;

export interface EvmHost extends SheetHost {
  state(): EvmState;
  slug(): string;
  /** Whether a tool drives the simulator: nobody is there to agree or to sign. */
  driven(): boolean;
  /** Tells the page an event. */
  emit(event: string, data: object): void;
}

type Module = { call(request: Record<string, unknown>): unknown };
let module: Promise<Module> | null = null;
/** The chain's client, once a page of the simulator, from where the development server has it. */
const client = (): Promise<Module> => (module ??= fetch(DEV_CLIENT).then(async (answer) => {
  if (!answer.ok) throw new Error(`${DEV_CLIENT}: ${answer.status}`);
  return load(await answer.arrayBuffer());
}).catch((e: Error) => {
  module = null;
  throw e;
}));

const hexOf = (bytes: Uint8Array): string => "0x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** An app's run on other networks: made as it opens, its `evm.json` read then. */
export interface EvmRun {
  /** The networks it declares that Saltix knows, for the Connect sheet's row. */
  readonly networks: readonly EvmNetwork[];
  /** What the person agreed to, beside what they had. */
  agreed(networks: readonly EvmNetwork[]): void;
  /** The account's state was changed: the page is told where what it knows is no more. */
  changed(): void;
  readonly door: EvmDoor;
}

/** The run of the app of `manifest`, loaded at `url`, whose page is at `origin`. */
export async function openEvm(host: EvmHost, manifest: SheetManifest, url: string, origin: string): Promise<EvmRun> {
  const m = await client();
  const judge = (ask: Record<string, unknown>) => m.call({ op: "evm", ask });
  const sealed = manifest.entry.sealed as { connect?: string[] } | undefined;
  // Only a sealed app's bundle holds the file: a hosted app asks as a site does, by Saltix Connect.
  const file = sealed ? await fetch(new URL(`/${EVM_DECLARED_IN}`, url), { cache: "no-store" }) : null;
  const bytes = file?.ok ? new Uint8Array(await file.arrayBuffer()) : null;
  let declared: { chains: number[]; known: EvmNetwork[] } | null = null;
  if (bytes) {
    const { chains, known } = judge({ is: "declared", file: hexOf(bytes) }) as { chains: number[] | null; known: EvmNetwork[] };
    if (chains) declared = { chains, known };
    else host.log(`${EVM_DECLARED_IN} ✖ out of form: Saltix takes the app as declaring no network (grain lint says why)`);
  }
  const { address } = judge({ is: "address", seed: SEED }) as { address: string };
  const { retired: [box] } = judge({ is: "retire", seed: SEED, old: EARLIER }) as { retired: Array<{ address: string; box: string }> };
  const agreed = new Set<number>();
  const accounts = (): EvmKept[] => {
    switch (host.state()) {
      case "none": return [];
      case "elsewhere": return [{ address, signer: null }];
      case "keystone": return [{ address, signer: "keystone" }];
      case "retired": return [{ address, signer: "phone" }, { address: box!.address, signer: "phone", retired: true }];
      default: return [{ address, signer: "phone" }];
    }
  };
  // The page runs at the app's own origin in Saltix, and here at the development server's: both are its own.
  const hosts = [sealedOrigin(host.slug()), origin, ...(sealed?.connect ?? [])].map((o) => new URL(o).host);
  const door = new EvmDoor(declared, hosts, {
    judge, accounts, agreed: () => [...agreed], makes: () => host.state() !== "none",
    async agree(networks) {
      if (host.driven() || !(await showAgreement(host, manifest, networks))) return null;
      networks.forEach((n) => agreed.add(n.id));
      return [...agreed];
    },
    async sign(asked, reading) {
      if (host.driven() || !(await showRequest(host, manifest, reading))) return null;
      if (host.state() === "fails") throw new Error("the answer is lost");
      const old = reading.from.retired ? { retired: box } : {};
      return (judge({ is: "sign", ...asked, seed: SEED, ...old }) as { signed: unknown }).signed;
    },
  });
  let told = JSON.stringify(door.account());
  const changed = () => {
    const now = door.account();
    if (JSON.stringify(now) === told) return;
    told = JSON.stringify(now);
    host.emit("evm", now as object);
  };
  return {
    networks: declared?.known ?? [],
    agreed(networks) {
      networks.forEach((n) => agreed.add(n.id));
      told = JSON.stringify(door.account());
    },
    changed,
    door,
  };
}

// ── The sheets ───────────────────────────────────────────────────────────────

/** The row of Saltix's Connect sheet (§7), in its words. */
export const evmRow = (lang: "en" | "ru", networks: readonly EvmNetwork[]): readonly [string, string] => {
  const names = networks.map((n) => n.name).join(", ");
  return lang === "ru"
    ? ["Адрес в других сетях", `${names}. Оно сможет следить за действиями этого адреса там и просить ваши подписи. Каждую вы подтверждаете в Saltix.`]
    : ["Address on other networks", `${names}. It can follow what this address does there and ask for your signatures. You confirm each one in Saltix.`];
};

/** A sheet over the phone in the page's frame with `body` and its two buttons: whether the first was pressed. `tick`: what
 *  the person must understand before it presses. */
function ask(host: SheetHost, title: string, body: HTMLElement[], go: string, no: string, tick?: string): Promise<boolean> {
  const { scrim, sheet } = sheetIn(host, title);
  const actions = el("div", "cs-actions");
  const yes = el("button", "cs-continue", go);
  const decline = el("button", "cs-cancel", no);
  if (tick !== undefined) {
    const row = el("label", "cs-row");
    const box = el("input", "cs-switch");
    box.type = "checkbox";
    yes.disabled = true;
    box.onchange = () => { yes.disabled = !box.checked; };
    const text = el("span", "cs-row-text");
    text.append(el("strong", "", tick));
    row.append(text, box);
    actions.append(row);
  }
  actions.append(yes, decline);
  sheet.append(el("strong", "cs-name", title), ...body, actions);
  host.phone.append(scrim);
  return new Promise((resolve) => {
    const done = (answer: boolean) => {
      scrim.remove();
      resolve(answer);
    };
    yes.onclick = () => done(true);
    decline.onclick = () => done(false);
  });
}

/** `grain_evm_account {ask: true}`: the Connect sheet's row alone. */
function showAgreement(host: SheetHost, m: SheetManifest, networks: readonly EvmNetwork[]): Promise<boolean> {
  const lang = host.lang() === "ru" ? "ru" : "en";
  const [title, words] = evmRow(lang, networks);
  return ask(host, `${m.name[lang] ?? m.name.en ?? m.slug}: ${title}`, [el("p", "cs-about", words)], lang === "ru" ? "Продолжить" : "Continue", lang === "ru" ? "Отмена" : "Cancel");
}

/** A reading's action as lines, each by the judge's own name: an amount by its number and symbol, a time as a date. Saltix
 *  says the same in a sentence, in the person's language. */
export function actionLines(action: Record<string, unknown>): Array<[string, string]> {
  const lines: Array<[string, string]> = [];
  const amount = (a: Record<string, unknown>) =>
    [a.written ?? `${String(a.raw)} (raw)`, a.symbol, a.contract && !a.symbol ? `at ${String(a.contract)}` : "", a.until ? `until ${date(a.until)}` : ""].filter(Boolean).join(" ");
  const date = (seconds: unknown) => new Date(Number(seconds) * 1000).toISOString().replace(".000Z", "Z");
  for (const [name, value] of Object.entries(action)) {
    if (name === "is" || value === null) continue;
    if (Array.isArray(value)) value.forEach((a) => lines.push([name === "amounts" ? "amount" : name, amount(a as Record<string, unknown>)]));
    else if (typeof value === "object") lines.push([name, amount(value as Record<string, unknown>)]);
    else if ((name === "until" || name === "use_by") && Number(value) > 0) lines.push([name, date(value)]);
    else lines.push([name, String(value)]);
  }
  return lines;
}

/** The sheet of a request of a signature (§6): what the judge read, by the names the vectors have. */
function showRequest(host: SheetHost, m: SheetManifest, r: EvmReading): Promise<boolean> {
  const rows = el("section", "cs-rows evm-lines");
  const line = (name: string, value: string) => {
    const row = el("div", "evm-line");
    row.append(el("span", "", name), el("span", "mono", value));
    rows.append(row);
  };
  if (r.network) line("network", `${r.network.name}${r.network.test ? " (test network)" : ""}`);
  line("class", r.class);
  actionLines(r.action).forEach(([name, value]) => line(name, value));
  line("from", `${r.from.address}${r.from.retired ? " (of the earlier phrase)" : ""}`);
  if (r.fee) line("fee, at most", `${r.fee.written} ${r.fee.symbol}`);
  const details = el("details", "evm-details");
  details.append(el("summary", "", "Details"), el("pre", "", JSON.stringify({ ...r.details, digest: r.digest }, null, 1)));
  const signer = r.from.signer === "keystone" ? "Saltix then shows a code for the Keystone, which shows the same." : "Saltix then asks the PIN or the phone's unlock.";
  return ask(host, `${m.name.en ?? m.slug} asks: ${String(r.action.is).replaceAll("_", " ")}`, [
    el("div", "cs-preview", "A preview: Saltix says this in a sentence, in the person's language, and draws it above the page."),
    rows, details,
    el("p", "cs-note", `Saltix's limits and recovery do not work on this network. Once sent, it cannot be taken back. ${signer}`),
  ], "Sign", "Decline", r.second.length > 0 ? `I understand what this does (${r.second.join(", ")})` : undefined);
}

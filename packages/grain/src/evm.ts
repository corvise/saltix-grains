/**
 * The person's key on other EVM networks (Saltix 70-evm-for-apps): what a wallet is asked and answers, and a provider of
 * EIP-1193 over it and the app's own nodes. The wallet behind it is `grain.evm` in a mini-app and `connectEvm` of
 * `@saltix/connect` on a site: one provider for both, `@saltix/grain/evm`.
 */
import { ErrorCode, GrainError, hex, unhex } from "./wire.js";

export { ErrorCode, GrainError } from "./wire.js";

/** A number of a request: an integer, its decimal digits, or a `0x…` quantity. */
export type EvmNumber = number | bigint | string;

export interface EvmAccount {
  /** In EIP-55's checksum. */
  address: string;
  /** Who signs by it: the person's phone, their Keystone, or nobody on this device (`why` says `elsewhere`). */
  signer: "phone" | "keystone" | null;
  why?: "elsewhere";
  /** The address of a phrase the person has replaced: it still signs, so that what stands there can be moved. */
  retired?: true;
}

/** What `grain.evm.account()` answers. */
export interface EvmAccounts {
  /** The person's address, and after it those of phrases they have replaced. */
  accounts: EvmAccount[];
  /** Of the networks the app names, those the person agreed to and Saltix knows. */
  chains: number[];
  /** Why `accounts` is empty: the person agreed to none yet, or the account has no address there. */
  why?: "no_consent" | "no_key";
}

/** An EIP-1559 transaction, whole: Saltix fills nothing in. Without `to` it makes a contract. */
export interface EvmTransaction {
  chainId: EvmNumber;
  /** One of the account's addresses; the first where left out. */
  from?: string;
  nonce: EvmNumber;
  to?: string;
  /** In wei. */
  value?: EvmNumber;
  data?: string;
  gas: EvmNumber;
  maxFeePerGas: EvmNumber;
  maxPriorityFeePerGas: EvmNumber;
  accessList?: { address: string; storageKeys: string[] }[];
}

/** A transaction signed: its bytes for `eth_sendRawTransaction`, and its hash. */
export interface EvmSigned {
  raw: string;
  hash: string;
}

/** Typed data to sign, its domain naming `chainId`. */
export interface EvmTypedData {
  chainId: EvmNumber;
  typedData: object | string;
  /** One of the account's addresses; the first where left out. */
  from?: string;
}

/** A text to sign. */
export interface EvmMessage {
  message: string;
  /** One of the account's addresses; the first where left out. */
  from?: string;
}

/** Who gives the address and the signatures: `grain.evm` in a mini-app, `connectEvm` of `@saltix/connect` on a site. */
export interface EvmWallet {
  /** The person's addresses and the networks they agreed to: empty with `why` until they did. With `ask`, on their tap,
   *  Saltix asks for the app's networks they have not agreed to yet; `UserRejected` where they decline. */
  account(options?: { ask?: boolean }): Promise<EvmAccounts>;
  /** A transaction, every field given (EIP-1559): resolves with the signed bytes, which the app sends, and their hash.
   *  Call it from a tap. The same request signs to the same bytes: after a lost answer, ask or send again. */
  signTransaction(transaction: EvmTransaction): Promise<EvmSigned>;
  /** Typed data (EIP-712, as `eth_signTypedData_v4` takes it): resolves with the signature, 65 bytes of hex. Call it from
   *  a tap. */
  signTypedData(request: EvmTypedData): Promise<string>;
  /** A text (EIP-191, as `personal_sign` signs it): resolves with the signature, 65 bytes of hex. Call it from a tap. */
  signMessage(request: EvmMessage): Promise<string>;
  /** What `account()` answers, each time it changes; returns the way to stop. */
  watch(onChange: (answer: EvmAccounts) => void): () => void;
}

/** A request for a signature, by the name of its call. */
export type EvmSigning = "signTransaction" | "signTypedData" | "signMessage";

/** A JSON value's bigint as its digits: neither JSON nor the wallet has a number so large. */
const asDigits = (_key: string, value: unknown): unknown => (typeof value === "bigint" ? value.toString() : value);
/** A request with its bigints as digits and without the fields left undefined. */
const written = (request: object): object =>
  Object.fromEntries(Object.entries(request).filter(([, v]) => v !== undefined).map(([k, v]) => [k, asDigits(k, v)]));

/** The three signatures over `ask`, which brings a request to the wallet and its answer back: one form of each request,
 *  whether a mini-app's bridge carries it or a site's code. */
export const evmSigning = (ask: (kind: EvmSigning, request: object) => Promise<unknown>): Pick<EvmWallet, EvmSigning> => ({
  signTransaction: async (transaction) => (await ask("signTransaction", written(transaction))) as EvmSigned,
  signTypedData: async ({ typedData, ...rest }) =>
    ((await ask("signTypedData", {
      ...written(rest), typedData: typeof typedData === "string" ? typedData : JSON.stringify(typedData, asDigits),
    })) as { signature: string }).signature,
  signMessage: async (request) => ((await ask("signMessage", written(request))) as { signature: string }).signature,
});

export interface EvmProviderOptions {
  /** The app's node of each network, by the network's number: what reads, prices and sends. */
  rpc: Record<number, string>;
  /** The network it starts on; the one of the lowest number in `rpc` where left out. */
  chainId?: number;
  /** For tests, or a node that asks for headers of its own. */
  fetch?: typeof fetch;
}

/** EIP-1193. */
export interface EvmProvider {
  request(args: { method: string; params?: unknown }): Promise<unknown>;
  on(event: string, handler: (value: never) => void): EvmProvider;
  removeListener(event: string, handler: (value: never) => void): EvmProvider;
}

/** What the app's node refused, as it said it: its code, its message and its `data` (a contract's own reason). */
export class EvmNodeError extends Error {
  constructor(public readonly code: number, message: string, public readonly data?: unknown) {
    super(message);
    this.name = "EvmNodeError";
  }
}

const quantity = (n: bigint | number): string => "0x" + n.toString(16);

/** A node's quantity; what is none is the node's fault, never a number made up for it. */
function quantityOf(value: unknown, what: string): bigint {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]+$/.test(value)) throw new EvmNodeError(ErrorCode.Failed, `the node gave no ${what}`);
  return BigInt(value);
}

/** Methods that sign what a person cannot read, or that hand the wallet work it does not do: refused, never passed on. */
const EVM_REFUSED = /^(wallet_.*|eth_sign|eth_signTypedData|eth_signTypedData_v[13]|eth_decrypt|eth_getEncryptionPublicKey)$/;

/** The text `personal_sign` was given, whose bytes come as hex: bytes that are no text are signed by nobody. */
function textOf(message: unknown): string {
  if (typeof message !== "string") throw new GrainError(ErrorCode.InvalidParams, "a message is a text, or its bytes in hex");
  if (!/^0x([0-9a-fA-F]{2})*$/.test(message)) return message;
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(unhex(message.slice(2)));
  } catch {
    throw new GrainError(ErrorCode.InvalidParams, "these bytes are no text: Saltix signs what a person can read");
  }
}

/**
 * EIP-1193 over a wallet that only signs and the app's own nodes. The wallet is asked for the address and each signature;
 * the nodes for everything else. `eth_sendTransaction` asks the network's node for the nonce, the gas and the fees it was
 * not given, has the transaction signed, and sends the bytes there; where the node does not answer, it sends **the same
 * bytes** once more, and an error after that carries them (`data.raw`, `data.hash`) for the app to send again: the same
 * bytes sent twice are one transaction. Events: `accountsChanged`, `chainChanged`.
 */
export function evmProvider(wallet: EvmWallet, options: EvmProviderOptions): EvmProvider {
  const nodes = new Map(Object.entries(options.rpc).map(([id, url]) => [Number(id), url]));
  const first = options.chainId ?? Math.min(...nodes.keys());
  if (!nodes.has(first)) throw new GrainError(ErrorCode.InvalidParams, "rpc: a node for the network the provider starts on");
  const go = options.fetch ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  let chain = first;
  let count = 0;
  let known: string | null = null;
  const handlers = new Map<string, Set<(value: never) => void>>();
  const emit = (event: string, value: unknown) => handlers.get(event)?.forEach((h) => h(value as never));

  /** The addresses of an answer; the page's library hears of it where they are others than it was told before. */
  const told = (answer: EvmAccounts, before = known): string[] => {
    const addresses = answer.accounts.map((a) => a.address);
    known = addresses.join();
    if (before !== null && before !== known) emit("accountsChanged", addresses);
    return addresses;
  };
  wallet.watch((answer) => void told(answer, known ?? ""));

  /** Asks the person for what the app names, where it is not given yet; a network of `needs` still missing is unknown. */
  const agreed = async (needs?: number): Promise<string[]> => {
    const enough = (a: EvmAccounts) => a.accounts.length > 0 && (needs === undefined || a.chains.includes(needs));
    let answer = await wallet.account();
    if (!enough(answer)) answer = await wallet.account({ ask: true });
    if (answer.accounts.length === 0) throw new GrainError(ErrorCode.NotPermitted, "the person's account gives no address on these networks", { why: answer.why ?? "no_consent" });
    if (!enough(answer)) throw new GrainError(ErrorCode.UnknownNetwork, `the network ${needs} is not one the app may use here`, { why: "network" });
    return told(answer);
  };

  const node = async (id: number, method: string, params: unknown): Promise<unknown> => {
    const url = nodes.get(id);
    if (url === undefined) throw new GrainError(ErrorCode.UnknownNetwork, `no node was given for the network ${id}`, { why: "network" });
    const res = await go(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++count, method, params }, asDigits) });
    const answer = (await res.json().catch(() => null)) as { result?: unknown; error?: { code?: number; message?: string; data?: unknown } } | null;
    if (answer?.error) throw new EvmNodeError(answer.error.code ?? ErrorCode.Failed, answer.error.message ?? "the node refused it", answer.error.data);
    if (!res.ok || answer === null || answer.result === undefined) throw new EvmNodeError(ErrorCode.Failed, `the node did not answer: ${res.status}`);
    return answer.result;
  };

  /** A transaction in the form of `eth_sendTransaction` as the wallet reads one: every field named as there. What it does
   *  not know goes on as it came, for the wallet to refuse by its own word — a delegation of the address among it. */
  const read = (value: unknown): { id: number; fields: Record<string, unknown> } => {
    if (typeof value !== "object" || value === null) throw new GrainError(ErrorCode.InvalidParams, "a transaction is an object");
    const { chainId, gasLimit, input, gasPrice, type, ...rest } = Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== null));
    const fields: Record<string, unknown> = { ...rest };
    if (gasLimit !== undefined) fields.gas ??= gasLimit;
    if (input !== undefined) fields.data ??= input;
    // A price of the older kinds is the same payment by EIP-1559: all of it offered, none of it held back.
    if (gasPrice !== undefined) {
      fields.maxFeePerGas ??= gasPrice;
      fields.maxPriorityFeePerGas ??= gasPrice;
    }
    if (type !== undefined && !["0x0", "0x1", "0x2"].includes(String(type))) fields.type = type;
    return { id: chainId === undefined ? chain : Number(chainId), fields };
  };

  /** What `fields` lack, asked of the network's node: all at once, since a person waits. */
  const filled = async (id: number, fields: Record<string, unknown>, from: string): Promise<EvmTransaction> => {
    const missing = (name: string) => fields[name] === undefined;
    const { to, value, data, accessList } = fields;
    const nonce = missing("nonce") ? node(id, "eth_getTransactionCount", [from, "pending"]).then((n) => quantityOf(n, "nonce")) : fields.nonce;
    const gas = missing("gas") ? node(id, "eth_estimateGas", [JSON.parse(JSON.stringify({ from, to, value, data, accessList }))]).then((n) => {
      // A plain payment takes exactly this; anything else may take more by the time it is in a block. What is not used is
      // not paid.
      const estimate = quantityOf(n, "gas");
      return estimate === 21_000n ? estimate : estimate + estimate / 4n;
    }) : fields.gas;
    const fees = missing("maxFeePerGas") || missing("maxPriorityFeePerGas") ? feesOf(id, fields) : fields;
    const [n, g, f] = await Promise.all([nonce, gas, fees]);
    return written({ ...fields, chainId: id, from, nonce: n, gas: g, maxFeePerGas: f.maxFeePerGas, maxPriorityFeePerGas: f.maxPriorityFeePerGas }) as EvmTransaction;
  };

  /** Twice the newest block's base fee and the tip the node names, so that the transaction stands while the fee doubles. */
  const feesOf = async (id: number, given: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const [block, price, named] = await Promise.all([
      node(id, "eth_getBlockByNumber", ["latest", false]) as Promise<{ baseFeePerGas?: string } | null>,
      node(id, "eth_gasPrice", []).then((n) => quantityOf(n, "price")),
      node(id, "eth_maxPriorityFeePerGas", []).then((n) => quantityOf(n, "tip"), () => null),
    ]);
    const base = block?.baseFeePerGas === undefined ? 0n : quantityOf(block.baseFeePerGas, "base fee");
    const cap = given.maxFeePerGas === undefined ? null : BigInt(given.maxFeePerGas as EvmNumber);
    let tip = given.maxPriorityFeePerGas === undefined ? named ?? (price > base ? price - base : 0n) : BigInt(given.maxPriorityFeePerGas as EvmNumber);
    if (cap !== null && given.maxPriorityFeePerGas === undefined && tip > cap) tip = cap;
    return { maxFeePerGas: cap ?? 2n * base + tip, maxPriorityFeePerGas: tip };
  };

  const send = async (value: unknown): Promise<string> => {
    const { id, fields } = read(value);
    if (!nodes.has(id)) throw new GrainError(ErrorCode.UnknownNetwork, `no node was given for the network ${id}`, { why: "network" });
    const from = (fields.from as string | undefined) ?? (await agreed(id))[0]!;
    const signed = await wallet.signTransaction(await filled(id, fields, from));
    for (let again = false; ; again = true) {
      try {
        await node(id, "eth_sendRawTransaction", [signed.raw]);
        return signed.hash;
      } catch (e) {
        // The node may have it all the same: the answer was lost, or the first of the two got through.
        if (await node(id, "eth_getTransactionByHash", [signed.hash]).then((t) => t !== null, () => false)) return signed.hash;
        const said = e instanceof EvmNodeError && e.code !== ErrorCode.Failed;
        if (said || again) throw new GrainError(ErrorCode.Failed, `signed, and the node did not take it: ${e instanceof Error ? e.message : String(e)}`, { ...signed });
      }
    }
  };

  const request = async (args: { method: string; params?: unknown }): Promise<unknown> => {
    const { method } = args;
    const params = Array.isArray(args.params) ? args.params : args.params === undefined ? [] : [args.params];
    switch (method) {
      case "eth_accounts":
        return told(await wallet.account());
      case "eth_requestAccounts":
        return agreed();
      case "eth_chainId":
        return quantity(chain);
      case "net_version":
        return String(chain);
      case "wallet_switchEthereumChain": {
        const id = Number((params[0] as { chainId?: string } | undefined)?.chainId);
        if (!nodes.has(id)) throw new GrainError(ErrorCode.UnknownNetwork, `the app has no node of the network ${id}`, { why: "network" });
        if (id !== chain) {
          await agreed(id);
          chain = id;
          emit("chainChanged", quantity(chain));
        }
        return null;
      }
      case "personal_sign": {
        // The text first; some libraries give the address first, as the older method had it.
        const [a, b] = params as [unknown, unknown];
        const isAddress = (v: unknown) => typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v);
        const [message, from] = isAddress(a) && !isAddress(b) ? [b, a] : [a, b];
        return wallet.signMessage({ message: textOf(message), from: from as string | undefined });
      }
      case "eth_signTypedData_v4": {
        const [from, typedData] = params as [string, object | string];
        return wallet.signTypedData({ chainId: chain, typedData, from });
      }
      case "eth_signTransaction": {
        const { id, fields } = read(params[0]);
        return (await wallet.signTransaction(written({ ...fields, chainId: id }) as EvmTransaction)).raw;
      }
      case "eth_sendTransaction":
        return send(params[0]);
    }
    if (EVM_REFUSED.test(method) || !/^(eth|net|web3)_/.test(method)) throw new GrainError(ErrorCode.Unsupported, `Saltix has no ${method}`);
    return node(chain, method, params);
  };

  const made: EvmProvider = {
    request,
    on: (event, handler) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(handler);
      return made;
    },
    removeListener: (event, handler) => {
      handlers.get(event)?.delete(handler);
      return made;
    },
  };
  return made;
}

/** Saltix's mark for a library's list of wallets (EIP-6963): a data URI, as the standard asks. */
const EVM_ICON = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="1" y="1" width="22" height="22" rx="6" fill="#5eb8f0"/><path fill="none" stroke="#0b1220" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M16.2 8.1c-.8-1.4-2.4-2.3-4.3-2.3-2.4 0-4.1 1.3-4.1 3.1 0 4.1 8.6 2.4 8.6 6.5 0 1.9-1.8 3.2-4.4 3.2-2 0-3.7-.9-4.6-2.4"/></svg>',
);

/** Announces `made` to the page by EIP-6963, now and whenever a library asks who is there. Outside a window — a worker,
 *  a program — there is nobody to hear it. */
export function announceEvm(made: EvmProvider): void {
  const w = globalThis as unknown as Window;
  if (!w.addEventListener || !w.dispatchEvent) return;
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const uuid = hex(b).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  const detail = Object.freeze({ info: Object.freeze({ uuid, name: "Saltix", icon: EVM_ICON, rdns: "io.saltix" }), provider: made });
  const announce = () => void w.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
  w.addEventListener("eip6963:requestProvider", announce);
  announce();
}

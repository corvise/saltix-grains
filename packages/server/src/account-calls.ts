// The calls of an account whose key is held here (Saltix 58-node-interface §5.3, §5.7): what it can spend read with its
// proof, a call judged by the network's own rule before it is signed, signed in the chain's client, sent, and waited
// for until a block applied it. What signs is a key of this computer's own — a publisher's key file, an agent's —,
// never anybody else's. The chain's client holds every rule: what a call costs, whether the network would take it, what
// became of it.
import type { By, Call, Chain, Fields, Judge, ReadRecords } from "@salarium/client";
import { toHex } from "./bytes.js";
import type { Reached } from "./chain.js";

/** A transaction's life in slots, and its fee cap in base fees: the Saltix wallet's own (docs/protocol). */
const VALID_FOR_SLOTS = 600;
const FEE_CAP_TIMES = 2n;

/** Whoever signs an account's calls from here: a key's account with its public key (`keyOf`), and the key's secret,
 *  which signs each call in the client's module and is given to nothing else. */
export interface AccountKey {
  address: string;
  hex: string;
  key: string;
  secret: Uint8Array;
}

/** Where an account stands, proven under one header. */
export interface AccountStanding {
  /** The header's height, its protocol version, its slot and its base fee, in wei. */
  height: number;
  version: number;
  slot: number;
  baseFee: bigint;
  /** What the account can spend, in wei, and its nonce; nothing where the state holds no such account. */
  account: { nonce: string; spendable: bigint } | null;
}

/** What became of a call: whether it was carried out, the name of what refused or failed it, and its transaction's hash
 *  once one was sent — which is also the name of a proposal the call made for a shared account. */
export interface CallOutcome {
  applied: boolean;
  reason: string | null;
  hash: string | null;
}

export interface AccountCalls {
  standing(): Promise<AccountStanding>;
  /** What a call carrying `value` wei costs beside its value at the most, in wei: the gas the chain's client counts for
   *  it at its fee cap. */
  fee(call: Call, value: bigint, standing: AccountStanding): Promise<bigint>;
  /** That call judged by the network's own rule over the account as `standing` read it, then signed, sent and waited
   *  for until a block applied it. */
  send(call: Call, value: bigint, standing: AccountStanding): Promise<CallOutcome>;
}

/** An account's standing of a `read` whose record of its address is `record`, as the chain's client shows one. */
export function accountStandingOf(read: ReadRecords, record: unknown): AccountStanding {
  const shown = record as { account?: { nonce: string; balance: string; locked: string } } | null | undefined;
  const { header } = read;
  return {
    height: read.height,
    version: header.version,
    slot: header.slot,
    baseFee: BigInt(header.base_fee),
    account: shown?.account ? { nonce: shown.account.nonce, spendable: BigInt(shown.account.balance) - BigInt(shown.account.locked) } : null,
  };
}

/** The calls of the account of `key` on the chain `reached`. */
export function accountCalls(reached: Reached, key: AccountKey): AccountCalls {
  const by: By = { proof: "key", key: key.key };
  /** The transaction of `call` as the account sends it now. */
  const fieldsOf = (chain: Chain, call: Call, value: bigint, standing: AccountStanding): Fields => {
    const made = chain.light.call(call);
    return {
      nonce: standing.account?.nonce ?? "0",
      max_priority_fee_per_gas: "0",
      max_fee_per_gas: (standing.baseFee * FEE_CAP_TIMES).toString(),
      to: made.hex,
      value: value.toString(),
      data: made.data,
      valid_until: standing.slot + VALID_FOR_SLOTS,
    };
  };
  /** What a judgment of the account's transaction of `fields` is given: its record, the chain's clock and the records
   *  the call reads beside them, as the chain's client names them, proven under one header. */
  const judgeOf = async (chain: Chain, fields: Fields): Promise<Judge> => {
    const beside = chain.light.judgeReads(key.address, fields.to, fields.data);
    const read = await chain.records([{ address: key.address }, "clock", ...beside]);
    const [account, clock, ...given] = read.records;
    const { header } = read;
    return {
      account: account?.bytes ?? null,
      clock: clock?.bytes ?? null,
      records: beside.map((each, at) => ({ key: each, bytes: given[at]?.bytes ?? null })),
      under: { height: header.height, version: header.version, slot: header.slot, base_fee: header.base_fee },
    };
  };
  return {
    standing: () => reached.run(async (chain) => {
      const read = await chain.records([{ address: key.address }]);
      return accountStandingOf(read, read.records[0]?.record);
    }),
    fee: (call, value, standing) => reached.run(async (chain) => {
      const fields = fieldsOf(chain, call, value, standing);
      return BigInt(chain.light.message(fields, by).gas_limit) * BigInt(fields.max_fee_per_gas);
    }),
    send: (call, value, standing) => reached.run(async (chain) => {
      const fields = fieldsOf(chain, call, value, standing);
      // The network's own word of the transaction, before it is signed: one it would refuse is not sent. It is
      // judged over the account, the chain's clock and what the call reads beside them (`judgeReads`), all of one
      // read made for it — the client refuses a judgment that lacks one.
      const judged = chain.light.message(fields, by, await judgeOf(chain, fields));
      if (judged.refused !== undefined) return { applied: false, reason: judged.refused, hash: null };
      const signed = chain.light.sign(fields, `0x${toHex(key.secret)}`);
      const sent = await chain.send(signed.envelope);
      if ("refused" in sent) return { applied: false, reason: sent.refused.refusal, hash: null };
      const came = await chain.wait(signed.envelope, { forMs: 90_000 });
      if ("applied" in came) return { applied: came.applied.receipt.status === 1, reason: came.applied.receipt.reason_name, hash: signed.hash };
      return { applied: false, reason: "used" in came ? "nonce_used" : "expired" in came ? "expired" : "pending", hash: signed.hash };
    }),
  };
}

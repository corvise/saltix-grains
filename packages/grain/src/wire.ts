/**
 * What every part of `@saltix/grain` shares: the wallet's codes with the error that carries one, and bytes as hex.
 */

/** Codes a wallet answers with (EIP-1193's where they fit). */
export const ErrorCode = {
  UserRejected: 4001,
  NotPermitted: 4100,
  Unsupported: 4200,
  RateLimited: 4290,
  /** An EVM network the app's `evm.json` does not name, or Saltix does not know (bridge 6). */
  UnknownNetwork: 4902,
  InvalidParams: -32602,
  Failed: 5000,
  /** Nothing stands at that path of the app's folder (bridge 5). */
  NothingAtPath: 4404,
  /** The person's storage has no room for it (bridge 5). */
  StorageFull: 4507,
  /** Not in a wallet (or the simulator): nothing to ask. */
  NoWallet: 4900,
} as const;

export class GrainError extends Error {
  /** What the wallet said beside its code, where it said more: `needs`, the bytes a write would take past the app's
   *  allowance (`NotPermitted` from `grain.files.put`); `why`, the word of a refused request of `grain.evm`. */
  constructor(public readonly code: number, message: string, public readonly data?: Record<string, unknown>) {
    super(message);
    this.name = "GrainError";
  }
}

export function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function unhex(text: string): Uint8Array {
  const out = new Uint8Array(text.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(text.slice(2 * i, 2 * i + 2), 16);
  return out;
}

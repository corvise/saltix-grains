// The page's Ed25519 key `P`. A sign-in makes one for each code (19-connect §3); a site that asks for signatures on other
// EVM networks keeps one for its origin in this browser, since the person's yes is given to it (70-evm-for-apps §10):
// a request under another key is refused by the wallet, whatever origin its code names.
//
// The browser holds the key where it can: an Ed25519 key of Web Crypto that no script can read out, kept in the origin's
// IndexedDB. A browser without Ed25519 keeps the seed there instead.
import { ed25519 } from "@noble/curves/ed25519";
import { randomSecret } from "./seal.js";

export interface PageKey {
  public: Uint8Array;
  sign(message: Uint8Array): Promise<Uint8Array>;
}

/** A key as it is kept: Web Crypto's own, or a seed of 32 bytes. */
export interface KeyPair {
  public: Uint8Array;
  secret: CryptoKey | Uint8Array;
}

/** A fresh key, Web Crypto's where the browser offers Ed25519 and `held` does not ask for a seed. */
export async function makePair(held = true): Promise<KeyPair> {
  if (held) {
    try {
      const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"])) as CryptoKeyPair;
      const key = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
      if (key.length === 32) return { public: key, secret: pair.privateKey };
    } catch {
      /* no Ed25519 in this browser's Web Crypto */
    }
  }
  const seed = randomSecret();
  return { public: ed25519.getPublicKey(seed), secret: seed };
}

export const pageKey = ({ public: key, secret }: KeyPair): PageKey => ({
  public: key,
  sign: async (message) =>
    secret instanceof Uint8Array ? ed25519.sign(message, secret) : new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, secret, message as BufferSource)),
});

/** Where a site keeps its key: one, for its origin in this browser. */
export interface PageKeys {
  /** The key kept, made where there is none. */
  take(): Promise<PageKey>;
  /** Forgets it: what the person agreed to for it is worth nothing any more. */
  forget(): Promise<void>;
}

const DATABASE = "saltix-connect";
const STORE = "keys";
const KEPT = "page";

const asked = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB"));
  });

async function store<T>(work: (keys: IDBObjectStore) => Promise<T>): Promise<T> {
  const opening = indexedDB.open(DATABASE, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
  const database = await asked(opening);
  try {
    return await work(database.transaction(STORE, "readwrite").objectStore(STORE));
  } finally {
    database.close();
  }
}

/** The key as this origin's IndexedDB keeps it; one for this page alone where the browser keeps nothing. */
export function keptKeys(): PageKeys {
  let mine: Promise<KeyPair> | null = null;
  /** One transaction reads and writes, so that two tabs that ask at once are given one key. */
  const kept = (made: KeyPair) =>
    store(async (keys) => {
      const there = (await asked(keys.get(KEPT))) as KeyPair | undefined;
      if (there) return there;
      await asked(keys.put(made, KEPT));
      return made;
    });
  const take = async (): Promise<KeyPair> => {
    const made = await makePair();
    try {
      return await kept(made);
    } catch {
      /* a browser that keeps no key of Web Crypto's keeps the seed; one that keeps nothing has this page's */
    }
    try {
      return await kept(await makePair(false));
    } catch {
      return made;
    }
  };
  return {
    take: async () => pageKey(await (mine ??= take())),
    forget: async () => {
      mine = null;
      await store((keys) => asked(keys.delete(KEPT))).catch(() => {});
    },
  };
}

/**
 * The relay a client reads through, asked a path of its endpoint's — `/_app/` (specs/54-apps.md §10.5), `/_tickets`
 * (specs/41-transport.md §18.4) —: a task's requests (specs/58-node-interface.md §5.7), carried as they are. What it
 * answers the client checks — a piece against its blob's hash, a manifest against the record, a ticket against its
 * license's —; this class only carries a path to its relay, reads the answer within a piece's bytes and gives it back
 * as the client reads it.
 */
import type { RelayReply } from "./types.js";
/** How a path reaches a relay: `fetch`, or a host's own — one that holds the relay's certificate to the fingerprint
 * its release pins, which `fetch` cannot. `signal` ends it at the host's time. */
export type RelayFetcher = (url: string, init: {
    method: "GET" | "PUT";
    body?: Uint8Array;
    signal: AbortSignal;
}) => Promise<{
    status: number;
    headers: {
        get(name: string): string | null;
    };
    body: ReadableStream<Uint8Array> | null;
}>;
/** A relay's answer to an app's path at the most: a piece's — one byte, a path of 64 values, two mebibytes —, which a
 * document's is within (specs/54-apps.md §4.7, §6). */
export declare const ANSWER_MAX: number;
export declare class Relay {
    #private;
    /** The endpoint's origin: `https://host:port`. */
    readonly url: string;
    constructor(url: string, fetcher?: RelayFetcher, requestMs?: number);
    /** `path` asked: the answer's status, its `Retry-After` and `Salarium-Height`, and its body in base64. It throws
     * where no answer came whole within the host's time or within `ANSWER_MAX` — the run takes that for silence. */
    get(path: string): Promise<RelayReply>;
    /** `body` put at `path` — a blob or a document of a package brought (specs/58-node-interface.md §5.7) —: the
     * answer as `get` gives one. It throws where no answer came whole within `PUT_MS`: the run takes that for silence,
     * and a put carried again is the same put. */
    put(path: string, body: Uint8Array): Promise<RelayReply>;
}
/** How long a put may take: a relay writes a blob as it comes and holds it to two minutes whole (specs/54-apps.md
 * §10.5). */
export declare const PUT_MS = 120000;
/** Bytes in base64 (RFC 4648 §4, padded), as the client's interface carries an app's bytes. */
export declare function base64(bytes: Uint8Array): string;
/** The bytes of base64 text: a blob an app's task gave back. */
export declare function fromBase64(text: string): Uint8Array;

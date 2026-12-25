/**
 * The relay a client reads through, asked a path of its endpoint's — `/_app/` (specs/54-apps.md §10.5), `/_tickets`
 * (specs/41-transport.md §18.4) —: a task's requests (specs/58-node-interface.md §5.7), carried as they are. What it
 * answers the client checks — a piece against its blob's hash, a manifest against the record, a ticket against its
 * license's —; this class only carries a path to its relay, reads the answer within a piece's bytes and gives it back
 * as the client reads it.
 */
import { REQUEST_MS } from "./node.js";
/** A relay's answer to an app's path at the most: a piece's — one byte, a path of 64 values, two mebibytes —, which a
 * document's is within (specs/54-apps.md §4.7, §6). */
export const ANSWER_MAX = 1 + 64 * 32 + 2 * 1024 * 1024;
export class Relay {
    /** The endpoint's origin: `https://host:port`. */
    url;
    #fetch;
    #requestMs;
    // `fetch` takes a body's bytes as they are; its declared types name the views it takes one by one.
    constructor(url, fetcher = (url, init) => fetch(url, init), requestMs = REQUEST_MS) {
        this.url = url;
        this.#fetch = fetcher;
        this.#requestMs = requestMs;
    }
    /** `path` asked: the answer's status, its `Retry-After` and `Salarium-Height`, and its body in base64. It throws
     * where no answer came whole within the host's time or within `ANSWER_MAX` — the run takes that for silence. */
    async get(path) {
        const signal = AbortSignal.timeout(this.#requestMs);
        const response = await this.#fetch(new URL(path, this.url).toString(), { method: "GET", signal });
        const body = await bounded(response.body, response.headers.get("content-length"));
        return {
            status: response.status,
            retry_after: whole(response.headers.get("retry-after")),
            height: whole(response.headers.get("salarium-height")),
            body: base64(body),
        };
    }
    /** `body` put at `path` — a blob or a document of a package brought (specs/58-node-interface.md §5.7) —: the
     * answer as `get` gives one. It throws where no answer came whole within `PUT_MS`: the run takes that for silence,
     * and a put carried again is the same put. */
    async put(path, body) {
        const signal = AbortSignal.timeout(Math.max(this.#requestMs, PUT_MS));
        const response = await this.#fetch(new URL(path, this.url).toString(), { method: "PUT", body, signal });
        const answer = await bounded(response.body, response.headers.get("content-length"));
        return {
            status: response.status,
            retry_after: whole(response.headers.get("retry-after")),
            height: whole(response.headers.get("salarium-height")),
            body: base64(answer),
        };
    }
}
/** How long a put may take: a relay writes a blob as it comes and holds it to two minutes whole (specs/54-apps.md
 * §10.5). */
export const PUT_MS = 120_000;
/** A header's decimal digits as a number; none where it is absent or not digits. */
function whole(text) {
    return text !== null && /^\d{1,15}$/.test(text) ? Number(text) : null;
}
/** An answer's body read within `ANSWER_MAX`: one that says more is not read, one that brings more is let go. */
async function bounded(body, length) {
    if (length !== null && Number(length) > ANSWER_MAX) {
        await body?.cancel();
        throw new Error("an answer past a piece's bytes");
    }
    if (body === null) {
        return new Uint8Array();
    }
    const reader = body.getReader();
    const parts = [];
    let read = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) {
            break;
        }
        read += value.length;
        if (read > ANSWER_MAX) {
            await reader.cancel();
            throw new Error("an answer past a piece's bytes");
        }
        parts.push(value);
    }
    const whole = new Uint8Array(read);
    let at = 0;
    for (const part of parts) {
        whole.set(part, at);
        at += part.length;
    }
    return whole;
}
/** Bytes in base64 (RFC 4648 §4, padded), as the client's interface carries an app's bytes. */
export function base64(bytes) {
    let text = "";
    for (let at = 0; at < bytes.length; at += 0x8000) {
        text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
    }
    return btoa(text);
}
/** The bytes of base64 text: a blob an app's task gave back. */
export function fromBase64(text) {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let at = 0; at < binary.length; at += 1) {
        bytes[at] = binary.charCodeAt(at);
    }
    return bytes;
}

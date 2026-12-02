/**
 * The client's WebAssembly module (the crate salarium-client, built by scripts/build-wasm.sh): three exports and one
 * import, no other glue. A request's JSON goes into memory the module gives (`salarium_alloc`); `salarium_call` answers
 * it, zeroizes the request's bytes and frees them — a secret key passed to `sign` lives no longer than the call —, and
 * gives its answer's place, which is read and freed (`salarium_free`). The module asks its host for randomness alone:
 * `crypto.getRandomValues`, in a browser and in Node.js.
 */
/** Why the client gives nothing of an answer: the check's name (`certificate`, `records`, `passage_list`, …), and the
 * item of a list it stopped at. */
export class Refused extends Error {
    refusal;
    at;
    constructor(refusal, message, at) {
        super(at === undefined ? `${refusal}: ${message}` : `${refusal} (item ${at}): ${message}`);
        this.name = "Refused";
        this.refusal = refusal;
        this.at = at;
    }
}
/** The most `crypto.getRandomValues` fills at once. */
const RANDOM_CHUNK = 65_536;
/** The module of `bytes` — the `.wasm` file's, `salarium_client.wasm` beside this package's `dist` — instantiated. */
export async function load(bytes) {
    let exports;
    const random = (ptr, len) => {
        if (exports === undefined) {
            throw new Error("the module asked for randomness before it was instantiated");
        }
        for (let at = 0; at < len; at += RANDOM_CHUNK) {
            crypto.getRandomValues(new Uint8Array(exports.memory.buffer, ptr + at, Math.min(RANDOM_CHUNK, len - at)));
        }
    };
    const { instance } = await WebAssembly.instantiate(bytes, { salarium: { random } });
    exports = instance.exports;
    const module = exports;
    const encoder = new TextEncoder();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    return {
        call(request) {
            const bytes = encoder.encode(JSON.stringify(request));
            const ptr = module.salarium_alloc(bytes.length);
            new Uint8Array(module.memory.buffer, ptr, bytes.length).set(bytes);
            const placed = module.salarium_call(ptr, bytes.length);
            const at = Number(placed >> 32n);
            const len = Number(placed & 0xffffffffn);
            // The memory may have grown in the call: its buffer is read again.
            const text = decoder.decode(new Uint8Array(module.memory.buffer, at, len));
            module.salarium_free(at, len);
            const answer = JSON.parse(text);
            if ("error" in answer) {
                throw new Refused(answer.error.name, answer.error.message, answer.error.at);
            }
            return answer.ok;
        },
    };
}
/** Where the module's file lies beside this package: what a page fetches, or Node.js reads. */
export const wasmUrl = new URL("../wasm/salarium_client.wasm", import.meta.url);

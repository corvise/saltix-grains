/**
 * The client's WebAssembly module (the crate salarium-client, built by scripts/build-wasm.sh): three exports and one
 * import, no other glue. A request's JSON goes into memory the module gives (`salarium_alloc`); `salarium_call` answers
 * it, zeroizes the request's bytes and frees them — a secret key passed to `sign` lives no longer than the call —, and
 * gives its answer's place, which is read and freed (`salarium_free`). The module asks its host for randomness alone:
 * `crypto.getRandomValues`, in a browser and in Node.js.
 */
/** A request's answer: what it holds, or the name of the check that refused it. */
export type Answer = {
    ok: unknown;
} | {
    error: {
        name: string;
        message: string;
        at?: number;
    };
};
/** Why the client gives nothing of an answer: the check's name (`certificate`, `records`, `passage_list`, …), and the
 * item of a list it stopped at. */
export declare class Refused extends Error {
    readonly refusal: string;
    readonly at: number | undefined;
    constructor(refusal: string, message: string, at?: number);
}
/** The module, instantiated: its one call. */
export interface Module {
    /** The answer to `request`, a `{op, …}` of the client's interface, or `Refused`. */
    call(request: Record<string, unknown>): unknown;
}
/** The module of `bytes` — the `.wasm` file's, `salarium_client.wasm` beside this package's `dist` — instantiated. */
export declare function load(bytes: BufferSource): Promise<Module>;
/** Where the module's file lies beside this package: what a page fetches, or Node.js reads. */
export declare const wasmUrl: URL;

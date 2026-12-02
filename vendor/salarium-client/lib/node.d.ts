/**
 * A node's own interface (specs/58-node-interface.md): JSON-RPC 2.0 over HTTP, `POST /`. What it answers is the node's
 * own forms, which the client checks; this class only carries a request to its node — `post`, a run's request as it
 * is (`Chain`) — and, for a host's own question, asks one and says why it was not answered by the interface's codes
 * (§5.6).
 */
/** A request the node did not answer: its JSON-RPC code and what it says — -32001 busy, -32002 stopped, -32003 share
 * spent (`data.retry_ms`), -32004 outside what it keeps (`data.from`, `data.to`). */
export declare class NodeError extends Error {
    readonly code: number;
    readonly data: unknown;
    constructor(method: string, code: number, message: string, data: unknown);
}
/** How a request reaches a node: `fetch`, or a test's stand-in for it. `signal` ends it at the host's time. */
export type Fetcher = (url: string, init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal: AbortSignal;
}) => Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
}>;
/** The host's time for one request, in milliseconds: a task's own (`TASK_MS`, specs/58-node-interface.md §8). A node
 * that answers no sooner, or hands its answer over no faster, gave none — a run takes it for silence and carries
 * the request again, and no node holds a task past its time by saying nothing. */
export declare const REQUEST_MS = 30000;
export declare class Node {
    #private;
    readonly url: string;
    constructor(url: string, fetcher?: Fetcher, requestMs?: number);
    /** JSON-RPC's `request` posted as it is: the reply's object. It throws where the node's HTTP answer is no reply,
     * and where none came whole within the host's time — the signal ends the request and the reading of its answer. */
    post(request: unknown): Promise<unknown>;
    /** `method` asked with `params`: its result — the node's word, checked by no one —, or `NodeError`. A client's own
     * requests are a run's (`Chain`); this is for what a host asks beside them: a node's status, before it reads. */
    call<T>(method: string, params?: unknown): Promise<T>;
}

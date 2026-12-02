/**
 * A node's own interface (specs/58-node-interface.md): JSON-RPC 2.0 over HTTP, `POST /`. What it answers is the node's
 * own forms, which the client checks; this class only carries a request to its node — `post`, a run's request as it
 * is (`Chain`) — and, for a host's own question, asks one and says why it was not answered by the interface's codes
 * (§5.6).
 */
/** A request the node did not answer: its JSON-RPC code and what it says — -32001 busy, -32002 stopped, -32003 share
 * spent (`data.retry_ms`), -32004 outside what it keeps (`data.from`, `data.to`). */
export class NodeError extends Error {
    code;
    data;
    constructor(method, code, message, data) {
        super(`${method}: ${code} ${message}`);
        this.name = "NodeError";
        this.code = code;
        this.data = data;
    }
}
/** The host's time for one request, in milliseconds: a task's own (`TASK_MS`, specs/58-node-interface.md §8). A node
 * that answers no sooner, or hands its answer over no faster, gave none — a run takes it for silence and carries
 * the request again, and no node holds a task past its time by saying nothing. */
export const REQUEST_MS = 30_000;
export class Node {
    url;
    #fetch;
    #requestMs;
    #id = 0;
    constructor(url, fetcher = (url, init) => fetch(url, init), requestMs = REQUEST_MS) {
        this.url = url;
        this.#fetch = fetcher;
        this.#requestMs = requestMs;
    }
    /** JSON-RPC's `request` posted as it is: the reply's object. It throws where the node's HTTP answer is no reply,
     * and where none came whole within the host's time — the signal ends the request and the reading of its answer. */
    async post(request) {
        const response = await this.#fetch(this.url, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(request),
            signal: AbortSignal.timeout(this.#requestMs),
        });
        if (!response.ok) {
            throw new NodeError("post", response.status, "the node's HTTP answer", null);
        }
        return response.json();
    }
    /** `method` asked with `params`: its result — the node's word, checked by no one —, or `NodeError`. A client's own
     * requests are a run's (`Chain`); this is for what a host asks beside them: a node's status, before it reads. */
    async call(method, params = null) {
        this.#id += 1;
        const reply = (await this.post({ jsonrpc: "2.0", id: this.#id, method, params }));
        if (reply.error !== undefined) {
            throw new NodeError(method, reply.error.code, reply.error.message, reply.error.data ?? null);
        }
        return reply.result;
    }
}

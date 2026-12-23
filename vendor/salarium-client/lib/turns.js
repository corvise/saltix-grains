/**
 * The chain read through several places in turn (specs/58-node-interface.md §5.7): what a host that holds more than
 * one relay does with them, written once. The place whose turn it is reads; the others witness an old start — a
 * client that slept takes no leg of its way on from one relay alone. A place that gives no answer that checks is
 * passed over for the next, and what the client checked so far goes with it: a record is taken by its proof alone,
 * so asking another place can add no answer that is not the chain's.
 *
 * Each turn's client is started at the newest checkpoint its host gives that the chain shows, once, by its first
 * task. A task is the caller's own function of a `Chain`: one read, or several that must be of one client.
 *
 * What ends a run whatever place is asked is the client's own word of the chain — `disputed`, two certified
 * histories; `witnesses`, an old start's leg its witnesses did not show —, and anything that is no refusal of the
 * client's: a host's own failure is the caller's to see, never a reason to ask another place.
 *
 * And what a host records of its client is told here, once for every host: the turns, the checks' names, and each
 * change of how the client's newest header is held to be the chain's newest (`light.status.held`).
 */
import { Chain } from "./chain.js";
import { Refused } from "./module.js";
/** What stops a run whatever place is asked: the client's own word of the chain, which every later task repeats —
 * and a ladder its host gave that it cannot take (specs/58-node-interface.md §5.7), refused before any place is
 * asked: the build's, which no place mends. */
const STANDS = new Set(["disputed", "witnesses", "ladder"]);
/** A place's silence: asked of an older checkpoint it would be silent as long again. */
const SILENT = new Set(["no_answer", "timeout"]);
export class Turns {
    #options;
    /** The turn the next task is run in. Tasks run side by side: each keeps to the turn it began in. */
    #turn;
    /** How the newest header was last told to be held, whichever turn's client it was of: by the clock until a task
     * finds otherwise. */
    #heldBy = "clock";
    constructor(options) {
        if (options.places.length === 0) {
            throw new RangeError("a chain is read at a place");
        }
        if (options.checkpoints.length === 0) {
            throw new RangeError("a chain is started at a checkpoint");
        }
        this.#options = options;
        this.#turn = this.#opened(0, options.saved);
    }
    /** The number of the place that reads now. */
    get reader() {
        return this.#turn.reader;
    }
    /** What the client holds, to go on from at the next start. */
    save() {
        return this.#turn.chain.save();
    }
    /**
     * What `task` comes to on the client over the place whose turn it is. A refusal of the client's passes the turn
     * to the next place, each asked once, and where none gave an answer that checked the last refusal is thrown; a
     * refusal that stands whatever place is asked is thrown at once, and so is whatever else `task` throws.
     */
    async run(task) {
        let last;
        for (let asked = 0; asked < this.#options.places.length; asked += 1) {
            const turn = this.#turn;
            const began = Date.now();
            try {
                await this.#start(turn);
                const came = await task(turn.chain);
                this.#options.on?.({ event: "done", reader: turn.reader, ms: Date.now() - began });
                return came;
            }
            catch (error) {
                if (!(error instanceof Refused)) {
                    throw error;
                }
                this.#options.on?.({ event: "refused", reader: turn.reader, ms: Date.now() - began, refusal: error.refusal });
                if (STANDS.has(error.refusal)) {
                    throw error;
                }
                last = error;
                this.#pass(turn);
            }
            finally {
                this.#tellHeld(turn);
            }
        }
        throw last;
    }
    /** A change of how the newest header of `turn`'s client is held, told once: whatever ended the task, since a task
     * that asked the pins and was then refused found it out as well. A turn's client says nothing before its first
     * task asked. */
    #tellHeld({ chain, reader }) {
        const { held, newest } = chain.light.status;
        if (held === null || newest === null || held.by === this.#heldBy) {
            return;
        }
        this.#heldBy = held.by;
        this.#options.on?.({ event: "head_held", reader, by: held.by, ...(held.by === "pins" ? { pins: held.pins } : {}), height: newest.height });
    }
    /** The turn of the place at `reader`: the client over it, from `saved`, the other places its witnesses. What
     * another network's client saved is not this one's: the client then starts from the genesis and its checkpoint. */
    #opened(reader, saved) {
        const { module, genesis, places, now, rest } = this.#options;
        const place = places[reader];
        const pins = places.filter((_, at) => at !== reader).map((other) => other.node);
        const open = (from) => Chain.open({
            module, genesis, pins,
            node: place.node,
            ...(place.relay === undefined ? {} : { relay: place.relay }),
            ...(from === undefined ? {} : { saved: from }),
            ...(now === undefined ? {} : { now }),
            ...(rest === undefined ? {} : { rest }),
        });
        try {
            return { chain: open(saved), reader, started: null };
        }
        catch (error) {
            if (saved === undefined || !(error instanceof Refused)) {
                throw error;
            }
            this.#options.on?.({ event: "saved_refused", refusal: error.refusal });
            return { chain: open(undefined), reader, started: null };
        }
    }
    /** The next place reads, with what the client checked so far: `from` is passed once, however many tasks failed
     * in it — the second finds the turn passed already and goes on in the one that reads now. */
    #pass(from) {
        if (this.#turn !== from) {
            return;
        }
        this.#turn = this.#opened((from.reader + 1) % this.#options.places.length, from.chain.save());
    }
    #start(turn) {
        turn.started ??= this.#startAt(turn).then(undefined, (error) => {
            turn.started = null;
            throw error;
        });
        return turn.started;
    }
    /** The turn's client started at the newest checkpoint its host gives that the chain shows. One the chain does not
     * show — a file that was wrong, a node not yet at its epoch — costs a question, and the next is asked of the same
     * place; the last stands whatever the others were. A place's silence and the client's own word of the chain end
     * the start as they end any task. */
    async #startAt(turn) {
        const { checkpoints, ladder, on } = this.#options;
        for (const [from, { height, hash }] of checkpoints.entries()) {
            try {
                const came = await turn.chain.startAt(height, hash, ladder);
                on?.({ event: "started", reader: turn.reader, from, taken: came.taken });
                return;
            }
            catch (error) {
                if (!(error instanceof Refused) || from === checkpoints.length - 1 || SILENT.has(error.refusal) || STANDS.has(error.refusal)) {
                    throw error;
                }
                on?.({ event: "checkpoint_refused", reader: turn.reader, from, refusal: error.refusal });
            }
        }
    }
}

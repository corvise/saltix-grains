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
 * **Relays found beyond the host's own places** (specs/41-transport.md §18.5, *On the new chain*; `Beyond`) are read
 * through where none of its own answered: a place of the host's own that said anything of what was asked — a passage
 * it keeps no more, an app it serves no more — is reached, and what it lacks is the other places' of its own to
 * answer. A found relay carries a task as any place does, every answer of it checked, and is never a witness: those
 * are the host's own, asked through it where the host has such a way (`FoundPlace.pins`). Where one carried the last
 * task of the run before, this run begins with it, so that a network that blocks the host's own places costs their
 * silence once. And the look for more (`Chain.relays`) is made here, beside a task that came to its result, whenever
 * the host says one is due: through each place of the host's own in turn, the one that reads first — and one that
 * answers reads again where a found relay did —, and through the found relay that reads where none of them answers.
 *
 * And what a host records of its client is told here, once for every host: the turns, the checks' names, each change
 * of how the client's newest header is held to be the chain's newest (`light.status.held`), and what a look came to.
 */
import { Chain } from "./chain.js";
import { Refused } from "./module.js";
/** What stops a run whatever place is asked: the client's own word of the chain, which every later task repeats —
 * and a ladder its host gave that it cannot take (specs/58-node-interface.md §5.7), refused before any place is
 * asked: the build's, which no place mends. */
const STANDS = new Set(["disputed", "witnesses", "ladder"]);
/** A place's silence: asked of an older checkpoint it would be silent as long again. */
const SILENT = new Set(["no_answer", "timeout"]);
/** What a place says nothing of the thing asked by: its silence and its lateness, and an answer that is not the
 * chain's by a check of the client's — with every `passage_…`, a passage that did not check. Any other refusal at a
 * place of the host's own is that place's word of what was asked: it is reached, and no found relay is asked for
 * what it lacks (specs/41-transport.md §18.5, *a pin comes first*). */
const UNREACHED = new Set([
    "no_answer", "timeout", "network", "answer", "node", "behind", "epoch", "certificate", "recovery", "unchecked", "ancestor", "records", "receipt",
]);
/** How many of the first hex digits of a found relay's node key name it in an event. */
const KEY_SHOWN = 16;
const said = (at) => at.own ?? at.found.key.replace(/^0x/, "").slice(0, KEY_SHOWN);
/** One task's way through the places: those that failed it, each gone to once, and whether a place of the host's
 * own was reached — after which no found relay is gone to. */
class Way {
    #failed = new Set();
    #reached = false;
    failed(at, refusal) {
        this.#failed.add(at.id);
        if (at.found === null && !UNREACHED.has(refusal) && !refusal.startsWith("passage_")) {
            this.#reached = true;
        }
    }
    /** Whether the task may be asked at `at`: nowhere it failed already, and at no found relay once a place of the
     * host's own was reached. */
    open(at) {
        return !this.#failed.has(at.id) && (at.found === null || !this.#reached);
    }
    /** The place to go to after `from`, in the turn of `places`; none where the task may be asked at no other. */
    after(from, places) {
        const at = places.findIndex((each) => each.id === from.id);
        for (let step = 1; step <= places.length; step += 1) {
            const next = places[(at + step) % places.length];
            if (next.id !== from.id && this.open(next)) {
                return next;
            }
        }
        return undefined;
    }
}
export class Turns {
    #options;
    /** The host's own places, as the turns hold them. */
    #own;
    /** The turn the next task is run in. Tasks run side by side: each keeps to the turn it began in. */
    #turn;
    /** How the newest header was last told to be held, whichever turn's client it was of: by the clock until a task
     * finds otherwise. */
    #heldBy = "clock";
    /** A look under way: one at a time. */
    #looking = false;
    constructor(options) {
        if (options.places.length === 0) {
            throw new RangeError("a chain is read at a place");
        }
        if (options.checkpoints.length === 0) {
            throw new RangeError("a chain is started at a checkpoint");
        }
        this.#options = options;
        this.#own = options.places.map((place, own) => ({ id: `own ${own}`, place, own, found: null }));
        const begin = options.beyond?.begin();
        this.#turn = this.#opened(begin === undefined ? this.#own[0] : foundAt(begin), options.saved);
    }
    /** The place that reads now: one of the host's own by its number, a found relay by its key's first characters. */
    get reader() {
        return said(this.#turn.at);
    }
    /** The place that reads now, as the host gave it: one of its own, or a found relay of its `Beyond`. */
    get reading() {
        return this.#turn.at.place;
    }
    /** What the client holds, to go on from at the next start. */
    save() {
        return this.#turn.chain.save();
    }
    /**
     * What `task` comes to on the client over the place whose turn it is. A refusal of the client's passes the turn
     * to the next place, each asked once — a found relay only while no place of the host's own was reached —, and
     * where none gave an answer that checked the last refusal is thrown; a refusal that stands whatever place is asked
     * is thrown at once, and so is whatever else `task` throws.
     */
    async run(task) {
        const way = new Way();
        let last;
        for (;;) {
            const turn = this.#turn;
            if (!way.open(turn.at)) {
                // Another task passed the turn to a place this one is not asked at — one that failed it already, or a found
                // relay after a place of the host's own was reached: it goes on at the next it may be asked at, which reads
                // from then. There is one, since the task was sent on to it — unless its host keeps that relay no more.
                const next = way.after(turn.at, this.#places());
                if (next === undefined) {
                    throw last;
                }
                this.#pass(turn, next);
                continue;
            }
            const began = Date.now();
            let came;
            turn.running += 1;
            try {
                await this.#start(turn);
                came = await task(turn.chain);
                this.#options.on?.({ event: "done", reader: said(turn.at), ms: Date.now() - began });
            }
            catch (error) {
                if (!(error instanceof Refused)) {
                    throw error;
                }
                this.#options.on?.({ event: "refused", reader: said(turn.at), ms: Date.now() - began, refusal: error.refusal });
                if (STANDS.has(error.refusal)) {
                    throw error;
                }
                last = error;
                way.failed(turn.at, error.refusal);
                // Where the task has no place left the turn passes all the same, to the next place of the host's own: the
                // task after begins there.
                const next = way.after(turn.at, this.#places());
                this.#pass(turn, next ?? this.#own[((turn.at.own ?? -1) + 1) % this.#own.length]);
                if (next === undefined) {
                    throw error;
                }
                continue;
            }
            finally {
                this.#tellHeld(turn);
                turn.running -= 1;
                this.#freed(turn);
            }
            this.#came(turn);
            return came;
        }
    }
    /** A change of how the newest header of `turn`'s client is held, told once: whatever ended the task, since a task
     * that asked the pins and was then refused found it out as well. A turn's client says nothing before its first
     * task asked. */
    #tellHeld({ chain, at }) {
        const { held, newest } = chain.light.status;
        if (held === null || newest === null || held.by === this.#heldBy) {
            return;
        }
        this.#heldBy = held.by;
        this.#options.on?.({ event: "head_held", reader: said(at), by: held.by, ...(held.by === "pins" ? { pins: held.pins } : {}), height: newest.height });
    }
    /** Every place the chain may be read through: the host's own, then those found beyond them as they are kept now. */
    #places() {
        return [...this.#own, ...(this.#options.beyond?.relays() ?? []).map(foundAt)];
    }
    /** The witnesses of an old start read at `at`: the host's other places — where `at` is a found relay, all of
     * them, as that relay carries the host to them. A found relay is no witness. */
    #witnesses(at) {
        return at.found?.pins ?? this.#own.filter((other) => other.id !== at.id).map((other) => other.place.node);
    }
    /** The client over the place `at`, from what `saved` gave. */
    #over(at, saved) {
        const { module, genesis, now, rest } = this.#options;
        return Chain.open({
            module, genesis,
            pins: this.#witnesses(at),
            node: at.place.node,
            ...(at.place.relay === undefined ? {} : { relay: at.place.relay }),
            ...(saved === undefined ? {} : { saved }),
            ...(now === undefined ? {} : { now }),
            ...(rest === undefined ? {} : { rest }),
        });
    }
    /** The turn of the place `at`: the client over it, from `saved`. What another network's client saved is not this
     * one's: the client then starts from the genesis and its checkpoint. */
    #opened(at, saved) {
        const turn = (chain) => ({ chain, at, started: null, running: 0, closed: false });
        try {
            return turn(this.#over(at, saved));
        }
        catch (error) {
            if (saved === undefined || !(error instanceof Refused)) {
                throw error;
            }
            this.#options.on?.({ event: "saved_refused", refusal: error.refusal });
            return turn(this.#over(at, undefined));
        }
    }
    /** The place `to` reads in place of `from`, with what the client checked so far: `from` is passed once, however
     * many tasks failed in it — the second finds the turn passed already and goes on in the one that reads now.
     * Whether it was this call that passed it. */
    #pass(from, to) {
        if (this.#turn !== from) {
            return false;
        }
        this.#turn = this.#opened(to, from.chain.save());
        this.#freed(from);
        return true;
    }
    /** A turn that reads no more and carries nothing has its client's place in the module freed: a host runs for
     * months, and every turn passed would hold its own for as long. */
    #freed(turn) {
        if (turn !== this.#turn && turn.running === 0 && !turn.closed) {
            turn.closed = true;
            turn.chain.light.close();
        }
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
                on?.({ event: "started", reader: said(turn.at), from, taken: came.taken });
                return;
            }
            catch (error) {
                if (!(error instanceof Refused) || from === checkpoints.length - 1 || SILENT.has(error.refusal) || STANDS.has(error.refusal)) {
                    throw error;
                }
                on?.({ event: "checkpoint_refused", reader: said(turn.at), from, refusal: error.refusal });
            }
        }
    }
    /** A task came to its result in `turn`, which reads still — one passed meanwhile tells nothing of the place that
     * reads now —: the host is told through which relay, and a look that is due is made beside whatever is asked
     * next. No task waits for it, and what it comes to is the host's to keep. */
    #came(turn) {
        const { beyond, on } = this.#options;
        if (beyond === undefined || this.#turn !== turn) {
            return;
        }
        beyond.answered(turn.at.found ?? undefined);
        if (this.#looking || !beyond.due()) {
            return;
        }
        this.#looking = true;
        turn.running += 1;
        void this.#look(beyond, turn)
            .catch((error) => {
            // What stands whatever place is asked, and a host's own failure: the look came to nothing, and says why.
            beyond.missed();
            on?.({ event: "look_missed", refusal: error instanceof Refused ? error.refusal : "host" });
        })
            .finally(() => {
            this.#looking = false;
            turn.running -= 1;
            this.#freed(turn);
        })
            // Nothing awaits a look: what the host's own code throws as its miss is told has no caller to go to.
            .catch(() => undefined);
    }
    /** The relays beyond the host's own looked for (specs/58-node-interface.md §5.7, *relays found*), from what
     * `turn`'s client holds: through each place of the host's own in turn, the one that reads first, until one
     * answers — and reads again where a found relay did —, and where none does through the found relay that reads,
     * whose answer fills no more than what is free (the look's own rule). */
    async #look(beyond, turn) {
        const first = turn.at.own ?? 0;
        const asked = [...this.#own.slice(first), ...this.#own.slice(0, first), ...(turn.at.found === null ? [] : [turn.at])];
        for (const at of asked) {
            const throughPin = at.found === null;
            // The reading client asks for itself; any other place by a client of its own for this one question.
            const reads = at.id === turn.at.id;
            const chain = reads ? turn.chain : this.#over(at, turn.chain.save());
            let found;
            try {
                found = await chain.relays(beyond.known(throughPin));
            }
            catch (error) {
                if (!(error instanceof Refused) || STANDS.has(error.refusal)) {
                    throw error;
                }
                continue;
            }
            finally {
                if (!reads) {
                    chain.light.close();
                }
            }
            await beyond.took(found, throughPin);
            this.#options.on?.({
                event: "looked", reader: said(at), kept: found.relays.length, left: found.left,
                refused: Object.values(found.refused).reduce((sum, count) => sum + count, 0),
            });
            // A place of the host's own that answered reads again where a found relay did — from what the reading client
            // holds now, not from what the look began with: a read never goes back, and the tasks run meanwhile moved it on.
            if (throughPin && turn.at.found !== null && this.#pass(turn, at)) {
                this.#options.on?.({ event: "own_again", reader: at.own });
            }
            return;
        }
        beyond.missed();
        this.#options.on?.({ event: "look_missed", refusal: "no_answer" });
    }
}
/** A found relay as the turns hold it. */
function foundAt(found) {
    return { id: `found ${found.name}`, place: found, own: null, found };
}

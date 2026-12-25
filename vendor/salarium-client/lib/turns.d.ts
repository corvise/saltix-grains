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
import type { Module } from "./module.js";
import type { Node } from "./node.js";
import type { Relay } from "./relay.js";
import type { Checkpoint, Hex, KnownRelays, LightStatus, RelaysFound } from "./types.js";
/** A place a client reads at: a relay's node, behind its gateway, and the relay itself where an app's bytes and a
 * look's tickets are asked of it. */
export interface Place {
    node: Node;
    relay?: Relay;
}
/** A relay found beyond the host's own places, at one of its endpoints: one more place to read at. `name` tells it
 * from every other place — a relay reached at two endpoints is two places —, and `key` is its node key, whose first
 * characters a log names it by, never its address. `pins` are the host's own places as this relay carries the host to
 * them (specs/41-transport.md §18.5, *a blocked client's witnesses*) — each one node, asked by a pipe through the
 * relay and, where that gave no answer, by itself, since one relay is one witness by whatever way it is asked —: the
 * witnesses of an old start read through it. A host with no such way gives none, and its own places are asked as
 * they are. */
export interface FoundPlace extends Place {
    name: string;
    key: string;
    pins?: Node[];
}
/** What a host keeps of the relays it found, as the turns ask it (specs/41-transport.md §18.5): the turns say who
 * reads and through whom a look is made; the host, what it keeps and when a look is due. It is the host's own code:
 * what it throws inside a task's run is that task's failure, as anything of a host's is, and a look, which has no
 * caller, tells what ended it (`look_missed`). */
export interface Beyond {
    /** The relays kept now, in the order they are asked. */
    relays(): FoundPlace[];
    /** The found relay the last task of the run before came through, which this run begins with; none where that task
     * came through a place of the host's own. */
    begin(): FoundPlace | undefined;
    /** A task came to its result through the found relay `relay`, which reads — or, given none, through a place of the
     * host's own that does. */
    answered(relay: FoundPlace | undefined): void;
    /** Whether a look is due now: asked after each task that came to its result. */
    due(): boolean;
    /** What a look is given: the tickets kept and the host's own places, with whether it is made through one of them. */
    known(throughPin: boolean): KnownRelays;
    /** What a look came to: what the host keeps from now on, in place of what it kept. Waited for where it is a
     * promise, so that a host that writes it down says where the writing failed. */
    took(found: RelaysFound, throughPin: boolean): void | Promise<void>;
    /** No place answered a look: what was kept stays, and when the next is due is the host's to say. */
    missed(): void;
}
/** The place an event is of: one of the host's own by its number, a found relay by its node key's first characters. */
export type Reader = number | string;
/** What a host may log of its turns: the places by their numbers — a found relay by its key's first characters —,
 * counts and the checks' names alone. */
export type TurnEvent = 
/** What the client kept was not this network's: it starts from the genesis and its checkpoint. */
{
    event: "saved_refused";
    refusal: string;
}
/** A turn's client started at the checkpoint numbered `from`; `taken`, whether it was behind it. */
 | {
    event: "started";
    reader: Reader;
    from: number;
    taken: boolean;
}
/** The chain did not show the checkpoint numbered `from`: the next is asked of the same place. */
 | {
    event: "checkpoint_refused";
    reader: Reader;
    from: number;
    refusal: string;
}
/** A task came to its result at the place `reader`. */
 | {
    event: "done";
    reader: Reader;
    ms: number;
}
/** A task was refused at the place `reader`: the next place is asked, but where the refusal stands. */
 | {
    event: "refused";
    reader: Reader;
    ms: number;
    refusal: string;
}
/** How the client's newest header, at `height`, is held to be the chain's newest changed as a task ended at the
 * place `reader`: by the host's clock — the usual, told only when it comes back —, by the `pins`, so many of the places
 * that do not read, or by `none` that answered, which a host records as a warning: what it then reads is the chain
 * as of that header's time, on the word of the one place it reads at. */
 | {
    event: "head_held";
    reader: Reader;
    by: HeldBy;
    pins?: number;
    height: number;
}
/** A look for relays beyond the host's own was answered at the place `reader`: how many relays the host keeps
 * now, how many stand and found no room, and how many tickets were refused. */
 | {
    event: "looked";
    reader: Reader;
    kept: number;
    left: number;
    refused: number;
}
/** A place of the host's own answered a look while a found relay read: it reads again. */
 | {
    event: "own_again";
    reader: number;
}
/** A look came to nothing: no place answered it (`no_answer`), or what ended it. What was kept stays. */
 | {
    event: "look_missed";
    refusal: string;
};
/** By what a client's newest header is held to be the chain's newest. */
type HeldBy = NonNullable<LightStatus["held"]>["by"];
export interface TurnsOptions {
    module: Module;
    /** The genesis file's bytes: the network the client trusts. */
    genesis: Uint8Array;
    /** The host's own places — the relays its release pins, or those it was given —, the one to read at first; one at
     * the least. */
    places: Place[];
    /** The checkpoints the host gives, the newest first: a client that holds nothing newer starts at the first of
     * them the chain shows; one at the least. */
    checkpoints: Checkpoint[];
    /** The release's ladder below its checkpoint (specs/58-node-interface.md §5.7), given with whichever checkpoint a
     * turn starts at: a walk of the past begins at the nearest of its rungs. A host that walks no past gives none. */
    ladder?: Checkpoint[];
    /** What `save` gave at an earlier run on this network. */
    saved?: Hex;
    /** The relays the host found beyond its own places; none, and its own alone are read through. */
    beyond?: Beyond;
    /** The clock — the time since 1970, in milliseconds — and the rest, as a `Chain` takes them. */
    now?: () => number;
    rest?: (ms: number) => Promise<void>;
    on?: (event: TurnEvent) => void;
}
export declare class Turns {
    #private;
    constructor(options: TurnsOptions);
    /** The place that reads now: one of the host's own by its number, a found relay by its key's first characters. */
    get reader(): Reader;
    /** The place that reads now, as the host gave it: one of its own, or a found relay of its `Beyond`. */
    get reading(): Place;
    /** What the client holds, to go on from at the next start. */
    save(): Hex;
    /**
     * What `task` comes to on the client over the place whose turn it is. A refusal of the client's passes the turn
     * to the next place, each asked once — a found relay only while no place of the host's own was reached —, and
     * where none gave an answer that checked the last refusal is thrown; a refusal that stands whatever place is asked
     * is thrown at once, and so is whatever else `task` throws.
     */
    run<T>(task: (chain: Chain) => Promise<T>): Promise<T>;
}
export {};

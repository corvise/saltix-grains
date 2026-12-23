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
import type { Module } from "./module.js";
import type { Node } from "./node.js";
import type { Relay } from "./relay.js";
import type { Checkpoint, Hex, LightStatus } from "./types.js";
/** A place a client reads at: a relay's node, behind its gateway, and the relay itself where an app's bytes are
 * asked of it. */
export interface Place {
    node: Node;
    relay?: Relay;
}
/** What a host may log of its turns: the places by their numbers, counts and the checks' names alone. */
export type TurnEvent = 
/** What the client kept was not this network's: it starts from the genesis and its checkpoint. */
{
    event: "saved_refused";
    refusal: string;
}
/** A turn's client started at the checkpoint numbered `from`; `taken`, whether it was behind it. */
 | {
    event: "started";
    reader: number;
    from: number;
    taken: boolean;
}
/** The chain did not show the checkpoint numbered `from`: the next is asked of the same place. */
 | {
    event: "checkpoint_refused";
    reader: number;
    from: number;
    refusal: string;
}
/** A task came to its result at the place `reader`. */
 | {
    event: "done";
    reader: number;
    ms: number;
}
/** A task was refused at the place `reader`: the next place is asked, but where the refusal stands. */
 | {
    event: "refused";
    reader: number;
    ms: number;
    refusal: string;
}
/** How the client's newest header, at `height`, is held to be the chain's newest changed as a task ended at the
 * place `reader`: by the host's clock — the usual, told only when it comes back —, by the `pins`, so many of the places
 * that do not read, or by `none` that answered, which a host records as a warning: what it then reads is the chain
 * as of that header's time, on the word of the one place it reads at. */
 | {
    event: "head_held";
    reader: number;
    by: HeldBy;
    pins?: number;
    height: number;
};
/** By what a client's newest header is held to be the chain's newest. */
type HeldBy = NonNullable<LightStatus["held"]>["by"];
export interface TurnsOptions {
    module: Module;
    /** The genesis file's bytes: the network the client trusts. */
    genesis: Uint8Array;
    /** The places, the one to read at first; one at the least. */
    places: Place[];
    /** The checkpoints the host gives, the newest first: a client that holds nothing newer starts at the first of
     * them the chain shows; one at the least. */
    checkpoints: Checkpoint[];
    /** The release's ladder below its checkpoint (specs/58-node-interface.md §5.7), given with whichever checkpoint a
     * turn starts at: a walk of the past begins at the nearest of its rungs. A host that walks no past gives none. */
    ladder?: Checkpoint[];
    /** What `save` gave at an earlier run on this network. */
    saved?: Hex;
    /** The clock — the time since 1970, in milliseconds — and the rest, as a `Chain` takes them. */
    now?: () => number;
    rest?: (ms: number) => Promise<void>;
    on?: (event: TurnEvent) => void;
}
export declare class Turns {
    #private;
    constructor(options: TurnsOptions);
    /** The number of the place that reads now. */
    get reader(): number;
    /** What the client holds, to go on from at the next start. */
    save(): Hex;
    /**
     * What `task` comes to on the client over the place whose turn it is. A refusal of the client's passes the turn
     * to the next place, each asked once, and where none gave an answer that checked the last refusal is thrown; a
     * refusal that stands whatever place is asked is thrown at once, and so is whatever else `task` throws.
     */
    run<T>(task: (chain: Chain) => Promise<T>): Promise<T>;
}
export {};

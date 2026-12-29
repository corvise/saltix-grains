/**
 * The chain as an app reads and writes it, through nodes it does not trust (specs/58-node-interface.md §1, §5.7): every
 * answer it acts on checked by its `Light`. What it asks, and in which order, is the client's own — the module's runs
 * (the crate salarium-client's `drive`) —: this class is their host. It carries each request a run asks to the node it
 * names, rests where the run rests, and gives back each reply; it holds no rule of its own.
 *
 * - `startAt(height, hash, ladder)`: the client started at the checkpoint its release carries — an epoch's last block —,
 *   where it is behind it: the newer of that and what it saved is where it goes on from.
 * - `sync()`: the newest header the node shows, checked — the passages to its epoch first.
 * - `records(keys)`, `account(address)`: what the state holds, proven under a header no older than any it checked.
 * - `zone(name, label, answer)`: a relay's answer of what stands under a name, read against the name's record
 *   and the chain's clock, proven.
 * - `signer(account, key)`: whether a key speaks for an account to a site that signs it in — a login's signer, a
 *   site's profile's key — by the account's record and the chain's clock, proven.
 * - `send(envelope)`: a transaction to its sender's homes, as S2 §11.7's taker sends it.
 * - `wait(envelope)`: until a block applied it — its receipt checked under the header above — or it can no longer be
 *   applied, which its sender's record settles, never a node's word.
 * - `app(name)`: what a name names, whole and checked — its record and the chain's clock proven, its manifest, icon,
 *   bundle and documents asked of the `relay` it reads through, each held to what names it.
 * - `namesFree(names)`: whether names are free, no node told which.
 * - `relays(known)`: relays beyond the ones the host's release pins, by the tickets that relay hands out, each proven.
 *
 * **A client that slept** (§5.7): where its clock is further from the newest header it holds than the network trusts
 * a start for, each leg of its way on — an answer's passages, or a header — is its own only once two other relays
 * show the leg's end, the header its list is proven under, one of them a relay the release pins: `pins` and
 * `witnesses`, which its host names. A witness whose own history is certified and another ends the task `disputed`,
 * and every task after it: `light.status.disputed` holds the two headers the histories part at. `now` must be the
 * time since 1970; a host that cannot tell that its clock is set passes the time since its own start, and every
 * start is old.
 *
 * **A newest header is fresh by the clock, or by the pins** (§5.7): a certificate says a header is the chain's, not
 * that the chain has stayed there, so a task that took the newest header its node showed holds it to the host's
 * clock — within thirty seconds of the header's own time —, or asks the release's `pins` their status, once, and
 * takes a header a pin shows above it. `light.status.held` says which it was. A node further behind what the client
 * holds than a task's time sees pass ends the task `behind`, for the host to read at another place.
 *
 * A task that comes to no result throws `Refused`, by the name of what stopped it: a check's (`certificate`,
 * `records`, …), `network`, `no_answer`, `timeout`, `outside`, `answer`, `node`, `envelope`, `witnesses`, `disputed`,
 * `behind`;
 * of an app's, a check of its bytes (`manifest_hash`, `piece`, `bundle`, `document`, …), `missing`, `unserved`.
 */
import { Light } from "./light.js";
import type { Module } from "./module.js";
import { Node } from "./node.js";
import type { Relay } from "./relay.js";
import type { AccountPast, AccountRead, AppHolds, BankPage, BroughtPackage, CheckedHeader, Checkpoint, DeviceKey, Hex, KeepersCount, KeyForm, Incoming, KnownRelays, Memberships, NameMarksTaken, Names, NamesFree, OpenedApp, Outcome, ReadRecords, RelaysFound, Sent, SharedPage, SignerVerdict, Started, TopsBoard, TopsPage, ZoneAnswer, ZoneReading } from "./types.js";
export interface ChainOptions {
    module: Module;
    /** The node it reads from. */
    node: Node;
    /** The genesis file's bytes: the network it trusts. */
    genesis: Uint8Array;
    /** Members' nodes by license: where a sender's transactions go. A home it has no node for is asked nothing, and
     * the run goes on to the next — to the node it reads from, in the end: a relay's gateway, which takes a
     * transaction on to its sender's homes, so that a client that holds one relay, as a phone or a browser does,
     * gives none here. */
    homes?: Map<number, Node>;
    /** What `save` gave, to go on from where it was: this network's, or `open` throws `Refused`, `saved`. */
    saved?: Hex;
    /** The witnesses of an old start's legs, none of them the node it reads from: the relays its release pins, in the
     * order they are asked, and the other relays it knew before. The pins are also whom a task asks whether the newest
     * header it holds is the chain's newest, where the host's clock does not say so. */
    pins?: Node[];
    witnesses?: Node[];
    /** The relay it reads through, which an app's task asks its bytes of: none, and such a task ends `no_answer`. */
    relay?: Relay;
    /** Its clock — the time since 1970, in milliseconds, which tells an old start — and its rest: `Date.now` and a
     * timer, or a test's own. */
    now?: () => number;
    rest?: (ms: number) => Promise<void>;
    /** The device's network, where its host knows of it: awaited before each request is posted, it resolves once
     * there is a network to post by — or once its host has waited for one as long as it will. A request posted with
     * none fails at once from every node alike, and its task ends `no_answer` before the device is on a network again:
     * the seconds a computer takes to find its Wi-Fi after its lid opens. Which node is asked, how many times and in
     * which order stay the run's. None, and each request is posted at once; a failure of its own is the host's, and
     * the caller's to see. */
    route?: () => Promise<unknown>;
}
/** How long a wait lasts, and how long ago its transaction was sent — what the taker's resends count from. */
export interface WaitOptions {
    forMs?: number;
    agoMs?: number;
}
/** What a host holds of an app already, the documents it asks — by their kinds (specs/54-apps.md §6) —, whether the
 * app's face alone (its record, manifest, icon and documents, never its bundle: what a list of apps shows,
 * 24-app-studio §6b), and how long the task may take: `TASK_MS` where it says nothing. */
export interface AppOptions {
    holds?: AppHolds;
    kinds?: number[];
    face?: boolean;
    forMs?: number;
}
/** What a bringing brings beside the package's blobs, and for how long: the app's signed documents, each its signed
 * bytes. */
export interface BringOptions {
    documents?: readonly Hex[];
    forMs?: number;
}
/** Which rows of an address's past, and for how long: below the place `before` — a row's `place`, the newest where
 * none —, `count` of them, thirty-two at the most and where none is given; and with `calls`, what each proposal of a
 * shared account the rows' steps name does (`AccountPast.calls`). */
export interface PastOptions {
    before?: string | null;
    count?: number;
    calls?: boolean;
    /** Listed by a node whose index holds the blocks to this height: a relay's hint's or a word's. */
    provenFrom?: number;
    forMs?: number;
}
export declare class Chain {
    #private;
    readonly light: Light;
    readonly node: Node;
    private constructor();
    /** A chain from the genesis, or from what it saved before on that network. */
    static open(options: ChainOptions): Chain;
    /** What it keeps across a start. */
    save(): Hex;
    /** The client started at a checkpoint its host trusts — its release's (specs/58-node-interface.md §5.7): an
     * epoch's last block, by its height and hash. One behind it asks the node for the passage that block ends, holds
     * it to the hash and goes on from there, whatever it held — a dispute among it —; one that is not keeps what it
     * holds, and nothing is asked. `outside`, where the node keeps no passage of it: another node is asked. The
     * release's `ladder` below it — a host that walks the past gives it — is taken first, behind or not, and held
     * beside the client's rungs for this start: `ladder`, where the client cannot take it. */
    startAt(height: number, hash: Hex, ladder?: readonly Checkpoint[]): Promise<Started>;
    /** The newest header the node shows, checked: the one the client then holds as its newest. */
    sync(): Promise<CheckedHeader>;
    /** `keys`' records, each proven under the header the answer names — one of height `from` at the least, where it
     * is given: the height a relay's `account` frame told (09-relay §13.4), whose header proves the account's record
     * as it stands. A node behind it is asked again. */
    records(keys: KeyForm[], from?: number): Promise<ReadRecords>;
    /** What stands at `label.name` (specs/59-zones.md §6): `answer` is the `zone` frame a relay answered
     * `zone_get {name, label}` with, as it came; the name's record and the chain's clock are proven under one header,
     * and the answer read against them by the one rule every reader goes by. `holds` is the highest count the host
     * took for this naming of the zone's key and this label, where it took one. */
    zone(name: string, label: string, answer: ZoneAnswer, holds?: number): Promise<ZoneReading>;
    /** Whether `key` speaks for `account` to a site that signs it in (specs/19-connect.md §5 rule 5): the account's
     * record and the chain's clock proven under one header, and the key judged against them by the one rule every
     * verifier asks — an established phone of the account, not being removed, no dispute lasting. A key that makes
     * the account as a key's account's does is answered at once, and no node is asked. An Ethereum key's account that
     * signed its login as typed data (§17.5), which its verifier held to the address, is asked as `"ethereum"`: the key
     * speaks for the account unless its protection is on. */
    signer(account: string, key: DeviceKey | "ethereum"): Promise<SignerVerdict>;
    /** An account's record, proven — `null` where the address holds nothing —, with the person's account it holds as
     * the rules read it (`person`: the key `person`'s reading of the same record, which a node is asked once), under a
     * header of height `from` at the least where it is given. */
    account(address: string, from?: number): Promise<AccountRead | null>;
    /** The transaction of `envelope` — one `Light` made — sent: held by a node's intake, or refused by a rule every node
     * holds, with the node that said so. */
    send(envelope: Hex): Promise<Sent>;
    /** Until the transaction of `envelope` is settled, for a minute unless `forMs` says otherwise: applied, its receipt
     * checked; its nonce used; expired; or pending still, with the node's last word of a block that left it out. */
    wait(envelope: Hex, options?: WaitOptions): Promise<Outcome>;
    /** What `name` names, whole and checked (specs/58-node-interface.md §5.7): its record and the chain's clock proven;
     * of the app it names paid for by the day, what `holds` does not hold asked of the relay it reads through — the
     * manifest, held to the record's package; the icon and the bundle, each piece held to its blob's hash and each blob
     * to its form; the documents of `kinds`, each held to the manifest's key —; a blob's bytes base64 (`fromBase64`). A
     * record naming no app paid for by the day asks nothing more. */
    app(name: string, options?: AppOptions): Promise<OpenedApp>;
    /** The package `pack` of `name` put where its keepers take it from, and `documents` with it
     * (specs/58-node-interface.md §5.7): `blobs` whole, the manifest first, as `package` made them — each read by the
     * client as a keeper will before anything is asked —, the name's record proven to name the package, then each put
     * at the relay it reads through, asked again where the relay's node is behind or cannot take it yet, within `forMs`.
     * What was not put by then waits, and is said so: bring again. It does not wait for the keepers (`kept`). */
    bring(name: string, pack: Hex, blobs: readonly Hex[], options?: BringOptions): Promise<BroughtPackage>;
    /** How many of the keepers the network gives `pack` hold its core, as the relay it reads through says: one ask,
     * the relay's word. */
    kept(name: string, pack: Hex): Promise<KeepersCount>;
    /** Relays beyond the ones the host's release pins (specs/58-node-interface.md §5.7, *relays found*): the tickets the
     * host keeps and those the relay it reads through hands out, each shown only where its license's record names its
     * node key: what the host keeps from now on, in place of what it kept — which of them, the client says, and no host
     * chooses. A found relay is one more way to the network, never in a pin's place, and no witness of what a node
     * answers. */
    relays(known: KnownRelays): Promise<RelaysFound>;
    /** The transactions `address` sent or was called by before this client knew them, the newest first
     * (specs/58-node-interface.md §5.7): a full node's list of them is where to look, and each row is shown by its own
     * proof — or, where nothing proved it, as a row there is and nothing more. A node that keeps no history refuses it
     * `no_history`: its host asks through another. Asked with `calls`, it says the call of each proposal of a shared
     * account its rows' steps name, proven of the transaction that made it (specs/62-shared-accounts.md §4.6): what a
     * proposal that ended did is read here, and nowhere of a row's data. */
    past(address: string, options?: PastOptions): Promise<AccountPast>;
    /** A page of the exchange's pools (specs/60-bank.md §3.5) from the list's place `from`, `count` of them and a
     * hundred at the most, each by its own words proven — with `holder`'s share of each where one is named —, read under
     * a header of height `provenFrom` at the least where it is given: a page asked after the block that changed it. */
    pools(from: number, count: number, holder?: string, provenFrom?: number): Promise<BankPage>;
    /** A page of a board of the tops (specs/61-tops.md §7): `count` rows after the place `after` — the board's first
     * where none —, the full node's ranking, each row's figure and name proven where one record of the state holds them. */
    tops(board: TopsBoard, count: number, after?: string): Promise<TopsPage>;
    /** A shared account's page (specs/62-shared-accounts.md §5.3): its record and the chain's clock proven under a
     * header of height `provenFrom` at the least where it is given — what a relay's `shared` frame told —, and each
     * proposal's call proven of the transaction that made it. */
    shared(account: string, provenFrom?: number): Promise<SharedPage>;
    /** Where `member` takes part (specs/62-shared-accounts.md §5.2), a page of it: a full node's list of its shared
     * accounts after `after`, `count` at the most, and the accounts of `known` within the page — those this host has
     * seen it take part in, 128 at the most, read whatever the node lists: **a node's list is only where to look** —,
     * each shown only where a read proves its record lists the member — under a header of height `provenFrom` at the
     * least where it is given, what a relay's `shared` frame told. Pages are asked in turn with the same `known`. */
    memberships(member: string, count: number, after?: string, provenFrom?: number, known?: string[]): Promise<Memberships>;
    /** What is passed to `to` (specs/58-node-interface.md §5.7), a page of it: a full node's list of the names offered
     * to it alone — for nothing, or for a price to it and nobody else — after `after`, `count` at the most, each shown
     * only where its own record, proven under a header of height `provenFrom` at the least where it is given, holds that
     * offer and it has not run out by the chain's clock of the read. **A node's list is only where to look.** */
    incoming(to: string, count: number, after?: string, provenFrom?: number): Promise<Incoming>;
    /** The names `owner` holds, a page of them: a full node's list of its names after the name `after`, `count` at the
     * most, each shown only where its own record, proven under a header of height `provenFrom` at the least where it is
     * given, is that account's by the chain's clock of the read (specs/58-node-interface.md §5.7). **A node's list is
     * only where to look**: what it leaves out nobody can tell, what it adds is never shown. */
    names(owner: string, count: number, after?: string, provenFrom?: number): Promise<Names>;
    /** Whether each of `names` is free, no node told which (specs/55-issuers.md §5.6, A1, A2): a name whose mark the client
     * holds is another's, and nothing more is asked; for one whose mark it does not hold, it brings its marks to where
     * the chain is — of a full node, which is asked what turned and no name — and looks again. */
    namesFree(names: readonly string[]): Promise<NamesFree>;
    /** The client's marks of the names that are not free, brought to where the chain is: what turned since its own, or the
     * whole set where it holds none younger than a month — or `anew`, which its host asks of another node than the last,
     * since changes never mend what a node left out or added. A host keeps `light.saveMarks()` for its next start. */
    nameMarks(anew?: boolean): Promise<NameMarksTaken>;
    /** A page of the pools `holder` ever had shares in, from its list's place `from`, `count` of its places and a
     * hundred at the most: those whose share is above zero, each by its own words proven — under a header of height
     * `provenFrom` at the least where it is given. */
    positions(holder: string, from: number, count: number, provenFrom?: number): Promise<BankPage>;
}

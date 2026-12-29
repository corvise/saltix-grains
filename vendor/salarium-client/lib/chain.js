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
import { fromBase64 } from "./relay.js";
export class Chain {
    light;
    node;
    #homes;
    #pins;
    #witnesses;
    #relay;
    #now;
    #rest;
    #route;
    constructor(light, options) {
        this.light = light;
        this.node = options.node;
        this.#homes = options.homes ?? new Map();
        this.#pins = options.pins ?? [];
        this.#witnesses = options.witnesses ?? [];
        this.#relay = options.relay;
        this.#now = options.now ?? Date.now;
        this.#rest = options.rest ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
        this.#route = options.route;
    }
    /** A chain from the genesis, or from what it saved before on that network. */
    static open(options) {
        const light = options.saved === undefined
            ? Light.fromGenesis(options.module, options.genesis)
            : Light.restore(options.module, options.genesis, options.saved);
        return new Chain(light, options);
    }
    /** What it keeps across a start. */
    save() {
        return this.light.save();
    }
    /** The client started at a checkpoint its host trusts — its release's (specs/58-node-interface.md §5.7): an
     * epoch's last block, by its height and hash. One behind it asks the node for the passage that block ends, holds
     * it to the hash and goes on from there, whatever it held — a dispute among it —; one that is not keeps what it
     * holds, and nothing is asked. `outside`, where the node keeps no passage of it: another node is asked. The
     * release's `ladder` below it — a host that walks the past gives it — is taken first, behind or not, and held
     * beside the client's rungs for this start: `ladder`, where the client cannot take it. */
    startAt(height, hash, ladder = []) {
        return this.#run({ checkpoint: ladder.length === 0 ? { height, hash } : { height, hash, ladder } });
    }
    /** The newest header the node shows, checked: the one the client then holds as its newest. */
    sync() {
        return this.#run("sync");
    }
    /** `keys`' records, each proven under the header the answer names — one of height `from` at the least, where it
     * is given: the height a relay's `account` frame told (09-relay §13.4), whose header proves the account's record
     * as it stands. A node behind it is asked again. */
    records(keys, from) {
        return this.#run({ records: from === undefined ? { keys } : { keys, from } });
    }
    /** What stands at `label.name` (specs/59-zones.md §6): `answer` is the `zone` frame a relay answered
     * `zone_get {name, label}` with, as it came; the name's record and the chain's clock are proven under one header,
     * and the answer read against them by the one rule every reader goes by. `holds` is the highest count the host
     * took for this naming of the zone's key and this label, where it took one. */
    zone(name, label, answer, holds) {
        return this.#run({ zone: holds === undefined ? { name, label, answer } : { name, label, answer, holds } });
    }
    /** Whether `key` speaks for `account` to a site that signs it in (specs/19-connect.md §5 rule 5): the account's
     * record and the chain's clock proven under one header, and the key judged against them by the one rule every
     * verifier asks — an established phone of the account, not being removed, no dispute lasting. A key that makes
     * the account as a key's account's does is answered at once, and no node is asked. An Ethereum key's account that
     * signed its login as typed data (§17.5), which its verifier held to the address, is asked as `"ethereum"`: the key
     * speaks for the account unless its protection is on. */
    signer(account, key) {
        return this.#run({ signer: { account, key } });
    }
    /** An account's record, proven — `null` where the address holds nothing —, with the person's account it holds as
     * the rules read it (`person`: the key `person`'s reading of the same record, which a node is asked once), under a
     * header of height `from` at the least where it is given. */
    async account(address, from) {
        const [record, person] = (await this.records([{ address }, { person: address }], from)).records;
        const shown = record?.record;
        if (!shown)
            return null;
        const waits = person?.waits ?? null;
        return { ...shown.account, person: (person?.record ?? null), waits };
    }
    /** The transaction of `envelope` — one `Light` made — sent: held by a node's intake, or refused by a rule every node
     * holds, with the node that said so. */
    send(envelope) {
        return this.#run({ send: { envelope } });
    }
    /** Until the transaction of `envelope` is settled, for a minute unless `forMs` says otherwise: applied, its receipt
     * checked; its nonce used; expired; or pending still, with the node's last word of a block that left it out. */
    wait(envelope, options = {}) {
        return this.#run({ wait: { envelope, for_ms: options.forMs ?? 60_000, ago: options.agoMs ?? 0 } });
    }
    /** What `name` names, whole and checked (specs/58-node-interface.md §5.7): its record and the chain's clock proven;
     * of the app it names paid for by the day, what `holds` does not hold asked of the relay it reads through — the
     * manifest, held to the record's package; the icon and the bundle, each piece held to its blob's hash and each blob
     * to its form; the documents of `kinds`, each held to the manifest's key —; a blob's bytes base64 (`fromBase64`). A
     * record naming no app paid for by the day asks nothing more. */
    app(name, options = {}) {
        return this.#run({
            app: {
                name,
                ...(options.holds === undefined ? {} : { holds: options.holds }),
                ...(options.kinds === undefined ? {} : { kinds: options.kinds }),
                ...(options.face === undefined ? {} : { face: options.face }),
                ...(options.forMs === undefined ? {} : { for_ms: options.forMs }),
            },
        });
    }
    /** The package `pack` of `name` put where its keepers take it from, and `documents` with it
     * (specs/58-node-interface.md §5.7): `blobs` whole, the manifest first, as `package` made them — each read by the
     * client as a keeper will before anything is asked —, the name's record proven to name the package, then each put
     * at the relay it reads through, asked again where the relay's node is behind or cannot take it yet, within `forMs`.
     * What was not put by then waits, and is said so: bring again. It does not wait for the keepers (`kept`). */
    bring(name, pack, blobs, options = {}) {
        return this.#run({
            bring: {
                name,
                package: pack,
                blobs: [...blobs],
                ...(options.documents === undefined ? {} : { documents: [...options.documents] }),
                ...(options.forMs === undefined ? {} : { for_ms: options.forMs }),
            },
        });
    }
    /** How many of the keepers the network gives `pack` hold its core, as the relay it reads through says: one ask,
     * the relay's word. */
    kept(name, pack) {
        return this.#run({ kept: { name, package: pack } });
    }
    /** Relays beyond the ones the host's release pins (specs/58-node-interface.md §5.7, *relays found*): the tickets the
     * host keeps and those the relay it reads through hands out, each shown only where its license's record names its
     * node key: what the host keeps from now on, in place of what it kept — which of them, the client says, and no host
     * chooses. A found relay is one more way to the network, never in a pin's place, and no witness of what a node
     * answers. */
    relays(known) {
        return this.#run({ relays: known });
    }
    /** The transactions `address` sent or was called by before this client knew them, the newest first
     * (specs/58-node-interface.md §5.7): a full node's list of them is where to look, and each row is shown by its own
     * proof — or, where nothing proved it, as a row there is and nothing more. A node that keeps no history refuses it
     * `no_history`: its host asks through another. Asked with `calls`, it says the call of each proposal of a shared
     * account its rows' steps name, proven of the transaction that made it (specs/62-shared-accounts.md §4.6): what a
     * proposal that ended did is read here, and nowhere of a row's data. */
    past(address, options = {}) {
        return this.#run({
            past: {
                address,
                ...(options.before === undefined ? {} : { before: options.before }),
                ...(options.count === undefined ? {} : { count: options.count }),
                ...(options.calls === undefined ? {} : { calls: options.calls }),
                ...(options.provenFrom === undefined ? {} : { proven_from: options.provenFrom }),
                ...(options.forMs === undefined ? {} : { for_ms: options.forMs }),
            },
        });
    }
    /** A page of the exchange's pools (specs/60-bank.md §3.5) from the list's place `from`, `count` of them and a
     * hundred at the most, each by its own words proven — with `holder`'s share of each where one is named —, read under
     * a header of height `provenFrom` at the least where it is given: a page asked after the block that changed it. */
    pools(from, count, holder, provenFrom) {
        return this.#run({
            pools: {
                from,
                count,
                ...(holder === undefined ? {} : { holder }),
                ...(provenFrom === undefined ? {} : { proven_from: provenFrom }),
            },
        });
    }
    /** A page of a board of the tops (specs/61-tops.md §7): `count` rows after the place `after` — the board's first
     * where none —, the full node's ranking, each row's figure and name proven where one record of the state holds them. */
    tops(board, count, after) {
        return this.#run({ tops: { board, count, ...(after === undefined ? {} : { after }) } });
    }
    /** A shared account's page (specs/62-shared-accounts.md §5.3): its record and the chain's clock proven under a
     * header of height `provenFrom` at the least where it is given — what a relay's `shared` frame told —, and each
     * proposal's call proven of the transaction that made it. */
    shared(account, provenFrom) {
        return this.#run({ shared: { account, ...(provenFrom === undefined ? {} : { proven_from: provenFrom }) } });
    }
    /** Where `member` takes part (specs/62-shared-accounts.md §5.2), a page of it: a full node's list of its shared
     * accounts after `after`, `count` at the most, and the accounts of `known` within the page — those this host has
     * seen it take part in, 128 at the most, read whatever the node lists: **a node's list is only where to look** —,
     * each shown only where a read proves its record lists the member — under a header of height `provenFrom` at the
     * least where it is given, what a relay's `shared` frame told. Pages are asked in turn with the same `known`. */
    memberships(member, count, after, provenFrom, known = []) {
        return this.#run({
            memberships: {
                member,
                count,
                known,
                ...(after === undefined ? {} : { after }),
                ...(provenFrom === undefined ? {} : { proven_from: provenFrom }),
            },
        });
    }
    /** What is passed to `to` (specs/58-node-interface.md §5.7), a page of it: a full node's list of the names offered
     * to it alone — for nothing, or for a price to it and nobody else — after `after`, `count` at the most, each shown
     * only where its own record, proven under a header of height `provenFrom` at the least where it is given, holds that
     * offer and it has not run out by the chain's clock of the read. **A node's list is only where to look.** */
    incoming(to, count, after, provenFrom) {
        return this.#run({
            incoming: {
                to,
                count,
                ...(after === undefined ? {} : { after }),
                ...(provenFrom === undefined ? {} : { proven_from: provenFrom }),
            },
        });
    }
    /** The names `owner` holds, a page of them: a full node's list of its names after the name `after`, `count` at the
     * most, each shown only where its own record, proven under a header of height `provenFrom` at the least where it is
     * given, is that account's by the chain's clock of the read (specs/58-node-interface.md §5.7). **A node's list is
     * only where to look**: what it leaves out nobody can tell, what it adds is never shown. */
    names(owner, count, after, provenFrom) {
        return this.#run({
            names: {
                owner,
                count,
                ...(after === undefined ? {} : { after }),
                ...(provenFrom === undefined ? {} : { proven_from: provenFrom }),
            },
        });
    }
    /** Whether each of `names` is free, no node told which (specs/55-issuers.md §5.6, A1, A2): a name whose mark the client
     * holds is another's, and nothing more is asked; for one whose mark it does not hold, it brings its marks to where
     * the chain is — of a full node, which is asked what turned and no name — and looks again. */
    async namesFree(names) {
        const known = this.light.namesFree(names);
        if (known.names.every(({ free, why }) => free === false || why === "auction")) {
            return known;
        }
        await this.nameMarks();
        return this.light.namesFree(names);
    }
    /** The client's marks of the names that are not free, brought to where the chain is: what turned since its own, or the
     * whole set where it holds none younger than a month — or `anew`, which its host asks of another node than the last,
     * since changes never mend what a node left out or added. A host keeps `light.saveMarks()` for its next start. */
    nameMarks(anew = false) {
        return this.#run({ name_marks: { anew } });
    }
    /** A page of the pools `holder` ever had shares in, from its list's place `from`, `count` of its places and a
     * hundred at the most: those whose share is above zero, each by its own words proven — under a header of height
     * `provenFrom` at the least where it is given. */
    positions(holder, from, count, provenFrom) {
        return this.#run({ positions: { holder, from, count, ...(provenFrom === undefined ? {} : { proven_from: provenFrom }) } });
    }
    /** `task` carried to its end: each request to the node it names, each rest waited, each reply given back. */
    async #run(task) {
        let step = this.light.start(task, this.#now());
        for (;;) {
            if ("done" in step) {
                return step.done;
            }
            const run = step.run;
            let reply = null;
            try {
                if ("rest" in step) {
                    await this.#rest(step.rest);
                }
                else {
                    reply = await this.#carried(step.ask);
                }
            }
            catch (error) {
                // The host's own failure, not the task's: the run is let go.
                this.light.drop(run);
                throw error;
            }
            step = this.light.step(run, this.#now(), reply);
        }
    }
    /** `ask` posted to its node, or a relay's path asked of the relay it reads through, once the device has a network
     * to post it by (`route`): the reply; `null` where none came; `false` where it has no such node, which waits for
     * nothing. */
    async #carried(ask) {
        let post;
        if (ask.node === "relay") {
            const relay = this.#relay;
            if (relay === undefined) {
                return false;
            }
            const request = ask.request;
            post = async () => ("put" in request ? relay.put(request.put, fromBase64(request.body)) : relay.get(request.get));
        }
        else {
            const node = ask.node === "reader"
                ? this.node
                : "home" in ask.node
                    ? this.#homes.get(ask.node.home)
                    : (ask.node.witness.pin ? this.#pins : this.#witnesses)[ask.node.witness.place];
            if (node === undefined) {
                return false;
            }
            post = () => node.post(ask.request);
        }
        await this.#route?.();
        try {
            return await post();
        }
        catch {
            return null;
        }
    }
}

/**
 * A client that holds no state (specs/51-execution.md §15.4), in the module: an epoch's list, from the genesis or a
 * checkpoint's block, and the headers it checked. A node's answers reach it one way alone — as the replies to what a
 * task of its asked (`start`, `step`; specs/58-node-interface.md §5.7) —, each checked there by the chain's own
 * code: a header by its certificate, a record by its proof under a header it checked, a transaction's result by its
 * receipt's path under the next header. This class only names the module's requests, and holds no order of its own:
 * `Chain` carries a task's.
 */
import { base64 } from "./relay.js";
/** `0x` and the hex of `bytes`. */
export function hexOf(bytes) {
    let text = "0x";
    for (const byte of bytes) {
        text += byte.toString(16).padStart(2, "0");
    }
    return text;
}
/** The account of an Ed25519 key `key`, in both written forms of the network of `prefix` (`salt`, `tsalt`, `dsalt`). */
export function addressOf(module, key, prefix) {
    return module.call({ op: "address", key, prefix });
}
/** The address a token made for `creator` under its `serial` stands at (specs/49-kernel.md §6.1), in both written
 * forms of the network of `prefix`: what a token's making names before it is made. */
export function tokenOf(module, creator, serial, prefix) {
    return module.call({ op: "token", creator, serial, prefix });
}
/** The chain's own accounts (specs/49-kernel.md §5.4, §11.4) — its modules and its funds —, each by the kernel's
 * name of it, in both written forms of the network of `prefix`: what a host names one of them by — the `salt` module
 * in a trade's path — and holds no table of. */
export function ownOf(module, prefix) {
    return module.call({ op: "own", prefix });
}
/** The public key of the account key whose secret is `secret` — zeroized in the module once used — and its account. */
export function keyOf(module, secret, prefix) {
    return module.call({ op: "key", secret, prefix });
}
/** An address in either written form of the network of `prefix`, in both. */
export function readAddress(module, text, prefix) {
    return module.call({ op: "read_address", text, prefix });
}
/**
 * An app's package made of its parts (specs/54-apps.md §4), for whoever publishes one: the manifest of `form`'s words
 * in its one encoding, the package's hash — what a name's record holds as its app —, the bytes a `setApp` declares
 * for it at the least, and the core's blobs in the order they are brought through a relay (the manifest, the icon,
 * the bundle). The icon's and the bundle's bytes are held to their forms as a keeper holds them; a package the
 * nodes would refuse throws `Refused` with the name of the first rule it breaks.
 */
export function packageOf(module, form) {
    return module.call({ op: "package", package: form });
}
/** The bytes of a piece a file goes between the nodes that keep it by (`salarium_types::archive::PIECE`, specs/26-archive.md
 * §18): what {@link filePiece} takes at most, and what a host cuts a file's sealed bytes into. */
export const ARCHIVE_PIECE = 1_048_576;
/** A piece's root of its bytes — 1 to {@link ARCHIVE_PIECE} of a file's sealed bytes —, as a relay counts a file's
 * (specs/26-archive.md §18; specs/58-node-interface.md §10.4). {@link Refused} `size` where no piece is that long. */
export function filePiece(module, bytes) {
    return module.call({ op: "file_piece", bytes }).root;
}
/** A file's data root over its pieces' roots in order (each {@link filePiece}'s), as a relay counts it. {@link Refused}
 * `size` where no file is `size` bytes long, `pieces` where the roots are not as many as its pieces. */
export function fileRoot(module, size, pieces) {
    return module.call({ op: "file_root", size, pieces }).data_root;
}
/** The pin of the file `pin.id` of the account `pin.key` makes (specs/26-archive.md §5; specs/48-agents.md §23.1),
 * counted `pin.days` past the chain's day the module reads of `pin.clock` (0: a drop): its account, its blob, the last
 * day it counts in, and what the key signs, as it is. {@link Refused} by the first rule of the pin's own form it breaks
 * — `id`, `clock`, `term` (more days than a pin counts), `size`, `future` (a `version` past `pin.now`, the host's clock,
 * and its skew). */
export function filePinMessage(module, pin) {
    return module.call({ op: "file_pin", ...pin });
}
/** The pin `pin` signed, as a relay takes it in `file_keep` and `pin_put` (`pin`, base64url of its Borsh).
 * {@link Refused} `signature` where that is not the key's over the pin's message. */
export function filePinSigned(module, pin, signature) {
    return module.call({ op: "file_pin", ...pin, signature });
}
/** The chain's day of `clock` — the state's clock record as a read gave it —, by the one reading every day the module
 * reads is: what a host that holds a pin to a day asks, and never counts. {@link Refused} `clock` where it is none. */
export function clockDay(module, clock) {
    return module.call({ op: "clock_day", clock }).day;
}
/**
 * A package of bytes someone handed over (specs/58-node-interface.md §10.4): the manifest as a read of its app shows
 * it, and each blob given held to it — its size, its hash, its form — as a keeper holds it. A blob the manifest names
 * and nobody gave is named in the answer and held to nothing. Bytes the network would not keep throw `Refused` with
 * the name of the first rule they break, and a blob of a kind the manifest names none of, `blob`.
 */
export function readPackage(module, bytes) {
    return module.call({ op: "package_read", ...bytes });
}
/** The link that begins of an account's data chain (specs/63-data-protection.md §6.6): the module answers it outside
 * its reads, and the secrets it is handed are wiped once used. */
export function dataBegin(module, form) {
    return module.call({ op: "data_begin", ...form });
}
/** The words one device gives of a link, placed by the form (specs/63-data-protection.md §6.6). */
export function dataWords(module, form) {
    return module.call({ op: "data_words", ...form });
}
/** A link with the words of however many devices, judged against the hold's head (specs/63-data-protection.md
 * §6.6). */
export function dataLink(module, link, words, held) {
    return module.call({ op: "data_link", link, words, held: held ?? null });
}
/** The next link by one change of the chain's devices or keys, made by a member of the hold's head that holds the
 * secret in force (specs/63-data-protection.md §6.6, §11.2). */
export function dataNext(module, form) {
    return module.call({ op: "data_next", ...form });
}
/** The hand-overs made to a member since `before`, the newest secret it holds — `run`, each item's sealed bytes in
 * the order `dataHead` names their keys —, opened in turn: every secret of the run, each its member's to keep, the last
 * the one in force, held to the hold's head. */
export function dataHandover(module, form) {
    return module.call({ op: "data_handover", ...form });
}
/** The secret in force at the hold's head handed over again to every other member, by the member of `word` that holds
 * it and the one before (specs/63-data-protection.md §11.2): what finishes a generation its maker left. */
export function dataHandovers(module, form) {
    return module.call({ op: "data_handovers", ...form });
}
/** The keys an account's protection begins with (specs/63-data-protection.md §5.3): a new ring above the carried
 * ones, a new contact key and app data secret, the grain secret carried. `above`: the epoch of an envelope that stands
 * and is written over. */
export function dataKeys(module, form) {
    return module.call({ op: "data_keys", ...form });
}
/** The envelope of an account's data keys for the vault item of `version`, under the root of the phrase and the
 * device secret. */
export function dataEnvelope(module, form) {
    return module.call({ op: "data_envelope", ...form });
}
/** The generation an envelope names: the root its reader tries. */
export function dataEnvelopeTold(module, sealed) {
    return module.call({ op: "data_envelope_told", sealed });
}
/** An envelope opened by the root of the phrase and the device secret. */
export function dataEnvelopeOpen(module, form) {
    return module.call({ op: "data_envelope_open", ...form });
}
/** The head of a hold as it stands (specs/63-data-protection.md §6.6): its number and generation, its level and wait,
 * whether it ended the chain, its members by their device and their chip's word key, and the devices it admits. Asked
 * `since`, the generation of the newest secret a member holds, each member's row names the keys of the hand-overs made
 * to it since; asked `led_by`, a device secret, whether it is the one in force. */
export function dataHead(module, held, asked = {}) {
    return module.call({ op: "data_head", held, ...asked });
}
/** A way back's signer for an account — the device of kind 4 a quorum adds — and, of a new sheet, its words, once;
 * with `held`, the key its copy of the hold's head's generation is kept under, what a phone coming back reads it by. */
export function wayBackSigner(module, form) {
    return module.call({ op: "way_back_signer", ...form });
}
/** A way back's copy of the device secret `link` names — or the head of the hold `held` —, for the vault item of
 * `version`. */
export function wayBackSeal(module, form) {
    return module.call({ op: "way_back_seal", ...form });
}
/** A transaction's message — what its proof's device signs — signed by a way back's signer: the quorum's half a
 * phone coming back sends with the root (specs/63-data-protection.md §8.4). */
export function wayBackSign(module, form) {
    return module.call({ op: "way_back_sign", ...form });
}
/** What a way back's copy tells in the clear: its generation, and how its thing is asked for. */
export function wayBackTold(module, sealed) {
    return module.call({ op: "way_back_told", sealed });
}
/** Why `password` may not be a way back's — `short`, `simple` — or `null` of one that may (specs/63-data-protection.md
 * §8.1): the one rule of it, asked as its person types. */
export function wayBackPassword(module, password) {
    return module.call({ op: "way_back_password", password }).weak;
}
/** A strong password made by the module, for its person to write down: another at each asking, and kept by nobody. */
export function wayBackPasswordMade(module) {
    return module.call({ op: "way_back_password" }).made;
}
/** A way back's copy opened at the head of the hold a phone coming back read, by its own phrase. */
export function wayBackOpen(module, form) {
    return module.call({ op: "way_back_open", ...form });
}
/** What `text` — an address as a person wrote it, or a page's own — names under `.salt` (specs/67-sites.md §3); null
 * for anything of the internet's. The one reading of an address: no host has a rule of its own for one. */
export function siteAddress(module, text) {
    return module.call({ op: "site_address", text });
}
/** Whether `host`, as a browser's engine names it, is under `.salt`: no request leaves the computer for it. */
export function siteUnder(module, host) {
    return module.call({ op: "site_under", host });
}
/** The mark `bytes`, a bundle's `site.json`, are (specs/67-sites.md §4), of a bundle that holds `files`; null for what
 * makes the app no site. */
export function siteMark(module, bytes, files) {
    return module.call({ op: "site_mark", mark: base64(bytes), files });
}
/** What a site's `path` is answered with (specs/67-sites.md §5), `start` its manifest's first page: the files in the
 * order they are looked for. Where the bundle holds none of them, the page its mark names answers, as missing. */
export function sitePages(module, path, start) {
    return module.call({ op: "site_pages", path, start });
}
/** What every path of a site of these `files` that has a page is answered with, `start` the manifest's first: `sitePages`
 * asked ahead, for a worker, which runs no reader. A path stands as its escapes say it; one that is not here is what is
 * missing. */
export function siteTable(module, files, start) {
    return module.call({ op: "site_table", files, start });
}
/** What a bundle is unpacked by, `bundle` its bytes in base64 as an app's task gives them (specs/12-grains.md §8). */
export function bundleEntries(module, bundle) {
    return module.call({ op: "bundle_entries", bundle });
}
/** What every file of a sealed app is served with (specs/12-grains.md §8, 67-sites.md §5): the headers by their names, of
 * the manifest's `connect` origins, and of who may show its pages in a frame of theirs. */
export function siteHeaders(module, connect, frame) {
    return module.call({ op: "site_headers", connect, frame });
}
/** The type a bundle's `file` is served as, by its name: bytes and nothing more where the name says none. */
export function siteType(module, file) {
    return module.call({ op: "site_type", file });
}
/** The new phone's code of a pairing (specs/63-data-protection.md §7.1) and its one-time key. */
export function pairCode(module, form) {
    return module.call({ op: "pair_code", ...form });
}
/** The member's `Scanned` of a phone's code. */
export function pairScan(module, form) {
    return module.call({ op: "pair_scan", ...form });
}
/** The phone's judgment at the head the member named: the link it joins by, and the message its chip signs. */
export function pairJoin(module, form) {
    return module.call({ op: "pair_join", ...form });
}
/** The phone's `Keys` and `Word`, its chip's signature given in `own.chip`. */
export function pairWord(module, form) {
    return module.call({ op: "pair_word", ...form });
}
/** The member's judgment of the phone's `Keys` and `Word`: the link to sign with the phone's `Joined` word, or that
 * the phone is a member already. */
export function pairJudge(module, form) {
    return module.call({ op: "pair_judge", ...form });
}
/** The member's `Secret`, once its head is the pairing's link. */
export function pairSecret(module, form) {
    return module.call({ op: "pair_secret", ...form });
}
/** The device secret the member's `Secret` hands the phone, once its head is the link. */
export function pairOpen(module, form) {
    return module.call({ op: "pair_open", ...form });
}
export class Light {
    #module;
    #light;
    #status;
    constructor(module, opened) {
        this.#module = module;
        this.#light = opened.light;
        this.#status = opened.status;
    }
    /** A client at epoch 0, from the genesis file's bytes: the genesis checked as a node opens it. */
    static fromGenesis(module, genesis) {
        return new Light(module, module.call({ op: "from_genesis", genesis: hexOf(genesis) }));
    }
    /** A client of the network of `genesis` brought back from what `save` gave. What another network's client saved,
     * or one of a form the module reads no more, is `Refused`, `saved`: its host starts anew, from the genesis. */
    static restore(module, genesis, saved) {
        return new Light(module, module.call({ op: "restore", saved, genesis: hexOf(genesis) }));
    }
    /** What it keeps across a start: its list, its records, its newest checked headers. */
    save() {
        return this.#call({ op: "save" }).saved;
    }
    /** Whether each of `names` is free, by the marks it holds and with no request to any node (specs/55-issuers.md §5.6):
     * what `Chain.namesFree` answers once it brought the marks to where the chain is. */
    namesFree(names) {
        return this.#call({ op: "names_free", names });
    }
    /** Its marks of the names that are not free, as its host keeps them for its next start; `null` where it holds none. */
    saveMarks() {
        return this.#call({ op: "marks_save" }).saved;
    }
    /** What `saveMarks` gave, taken back by a client of the same network. Another network's, or a text that is no set's, is
     * `Refused`, `saved`, and its own stay. */
    restoreMarks(saved) {
        return this.#call({ op: "marks_restore", saved });
    }
    /** Its place in the module freed. */
    close() {
        this.#call({ op: "close" });
    }
    /** What it holds, as of its last request here or its last run's end. */
    get status() {
        return this.#status;
    }
    /** `task` begun at the host's clock `now`, the time since 1970 in milliseconds (specs/58-node-interface.md §5.7):
     * its run's first step — a request to carry, a rest, or its result at once. */
    start(task, now) {
        return this.#stepped(() => this.#call({ op: "start", task, now }));
    }
    /** The run's next step, at the host's clock `now`: `reply` is the reply to the request it asked last — JSON-RPC's
     * object, or its text —, `null` where none came or after a rest, `false` where the host has no node of the kind
     * and place asked. */
    step(run, now, reply) {
        return this.#stepped(() => this.#module.call({ op: "step", run, now, reply }));
    }
    /** A run let go before its end. */
    drop(run) {
        this.#module.call({ op: "drop", run });
    }
    /** A run's step, and what the client holds read again where the run ended — by its result or by what stopped it. */
    #stepped(step) {
        let ended = true;
        try {
            const next = step();
            ended = "done" in next;
            return next;
        }
        finally {
            if (ended) {
                this.#status = this.#call({ op: "status" });
            }
        }
    }
    /** The forms of `keys`, as `state_records` asks them. */
    keys(keys) {
        return this.#call({ op: "keys", keys });
    }
    /** A transaction signed by the account key whose secret is `secret`, zeroized in the module once used. */
    sign(fields, secret) {
        return this.#call({ op: "sign", fields, secret });
    }
    /** What each signer of `by`'s proof signs, in the proof's order, for signers that hold their keys elsewhere — a
     * phone's secure hardware, a phrase's root, a signing device, which is given the transaction itself (`shown`) —,
     * the gas the transaction is given, and what its call locks. With `judge`, what the network would make of the
     * transaction too (`when`, `refused`): asked before anyone signs, so that a call one device's signature would only
     * register is put to the quorum. */
    message(fields, by, judge) {
        return this.#call(judge === undefined ? { op: "message", fields, by } : { op: "message", fields, by, judge });
    }
    /** The keys of the state a judgment of `account`'s transaction calling `to` with `data` reads beside the account's
     * record and the chain's clock (the kernel's admission): what a host reads with those two, proven under one header,
     * and gives `message`'s `judge` as its `records`. None for a transaction that calls nobody. */
    judgeReads(account, to, data) {
        return this.#call({ op: "judge_reads", account, to, data: data ?? "0x" }).keys;
    }
    /** The transaction of `by`'s proof of `signatures`, in the proof's order, each checked against its signer's key. */
    assemble(fields, by, signatures) {
        return this.#call({ op: "assemble", fields, by, signatures });
    }
    /** The address and the data of an operation an account makes for itself. */
    call(call) {
        return this.#call({ op: "call", call });
    }
    /** What a call of `to` with `data` does, in the words the key of a protected Ethereum key's account signs
     * (specs/68-protected-key-accounts.md §4.1): what a wallet shows beside its signing device's screen, and of an action
     * that waits whose call it knows. */
    callWords(to, data = "0x") {
        return this.#call({ op: "call_words", to, data }).words;
    }
    /** The code a new phone shows of its joining, which waits: what its QR code holds
     * (specs/68-protected-key-accounts.md §8). */
    joiningCode(joining) {
        return this.#call({ op: "joining_code", ...joining }).code;
    }
    /** What such a `code` lets in at `account`, whose record's bytes a read proved as `record` — `null` where the address
     * holds nothing. **Given only what the camera read of the other phone's screen**, never a picture, a file or a link:
     * a code that arrived by a message is the code of whoever sent it. */
    joiningScanned(code, account, record) {
        return this.#call({ op: "joining_scanned", code, account, record });
    }
    /**
     * What the transaction of `envelope` is, read from its bytes alone: what someone shown a transaction holds its
     * giver's word to — a payment's receiver, by the payer's card — before its receipt is asked for (`wait`).
     * {@link Refused} `envelope` for what is no transaction of the network's, or is from no account.
     */
    envelope(envelope) {
        return this.#call({ op: "envelope", envelope });
    }
    /** The hash a pending action keeps of the call it registered, which its `execute` gives again whole. */
    pendingCall(to, value, data = "0x") {
        return this.#call({ op: "pending_call", to, value, data }).call;
    }
    /** What a new phrase's first root — its key `publicKey` — signs to take `account` over. */
    newRoot(account, publicKey, nextDigest) {
        return this.#call({ op: "new_root", account, public_key: publicKey, next_digest: nextDigest }).message;
    }
    /**
     * The relay `ticket` names — a text a person handed over (specs/41-transport.md §18.6) —, read with nothing asked and
     * its time judged by no clock: the next look for relays proves it. {@link Refused} by the reason where it is no
     * ticket of a relay this client may use.
     */
    relayTicket(ticket) {
        return this.#call({ op: "relay_ticket", ticket });
    }
    /**
     * What a signing device signs to be a way back of `account` (specs/63-data-protection.md §8.1): the digest of the
     * typed data under this network's domain, its type, and the notice the device shows.
     */
    wayBackMessage(account) {
        return this.#call({ op: "way_back_message", account });
    }
    /**
     * What a server key signs to be named among an app's (specs/54-apps.md §6.1): its word for this network, the name
     * and the key that signs the app's documents. The server's key signs the message as it is.
     */
    serverWord(name, appKey) {
        return this.#call({ op: "server_word", name, app_key: appKey }).message;
    }
    /**
     * An app's document made of its signer's words (specs/54-apps.md §6), its body held to its kind's rules as every
     * reader holds it: what the app's key signs, as it is. {@link Refused} `document` where the body would say
     * nothing — a server key without its word, an account twice, a role nobody knows.
     */
    documentMessage(document) {
        return this.#call({ op: "document", document });
    }
    /**
     * The document `document` signed: its bytes, which a relay takes at `PUT /_app/<name>/<package>/document`.
     * {@link Refused} `signature` where that is not the app's key's over this document.
     */
    documentSigned(document, signature) {
        return this.#call({ op: "document", document, signature });
    }
    /**
     * What stands at a label under a name, said by whoever holds the zone's key (specs/59-zones.md §4): what that key
     * signs, as it is. {@link Refused} `name`, `label` or `leads_to` where one has no name's form.
     */
    zoneRecordMessage(record) {
        return this.#call({ op: "zone_record", record }).message;
    }
    /**
     * The record `record` signed: the `zone_put` frame a relay takes it by. {@link Refused} `signature` where that is
     * not the zone's key's over this record.
     */
    zoneRecordSigned(record, signature) {
        return this.#call({ op: "zone_record", record, signature }).frame;
    }
    /**
     * An app's next package proposed to its owner's wallet by a server paired with the app (specs/12-grains.md §10),
     * for this network: what the server's key signs, as it is, and when the offer ends (Unix ms). {@link Refused}
     * `slug`, `key` or `manifest` where no wallet would take such an offer.
     */
    publishOfferMessage(offer) {
        return this.#call({ op: "publish_offer", offer });
    }
    /**
     * The offer `offer` signed: its bytes, the text a card of the app's console carries, and the link a wallet scans —
     * none where it would be longer than a QR code carries. {@link Refused} `signature` where that is not the server's
     * key's over this offer.
     */
    publishOfferSigned(offer, signature) {
        return this.#call({ op: "publish_offer", offer, signature });
    }
    /**
     * An offer as a wallet takes it: the `link` it scanned, held to its form, this network, the clock `now` (Unix ms)
     * and its key's signature — all a wallet holds one to before it reads anything of the chain. With `judge` — the
     * wallet's account and the name as its reads left it (`null`: nobody holds it) —, what the offer is to that
     * wallet too. {@link Refused} by the rule's name: `not_publishing`, `older_sdk`, `size`, `malformed`, `version`,
     * `unknown_network`, `key`, `slug`, `manifest`, `life`, `other_network`, `ahead`, `expired`, `signature`.
     */
    publishOffered(link, now, judge) {
        return this.#call(judge === undefined ? { op: "publish_offered", link, now } : { op: "publish_offered", link, now, judge });
    }
    /**
     * The same of an offer's `text`, as a card of the app's console carries it (22-grain-chats §11): the text whole,
     * with no prefix and nothing around it, bounded by an offer's own form and by no code's size. {@link Refused} as
     * {@link publishOffered} refuses, a link in a text's place `malformed`.
     */
    publishOfferedByText(text, now, judge) {
        return this.#call(judge === undefined ? { op: "publish_offered", text, now } : { op: "publish_offered", text, now, judge });
    }
    /**
     * What a card of an app's console carries — an offer's `text` —, read by its form alone (22-grain-chats §11): what
     * a wallet takes the message by, and what the card shows. Nothing of what the offer is worth is held — its
     * network, the clock, its key's signature: a card is taken, and stays a record, though its offer ran out, and
     * what it is worth is {@link publishOfferedByText}'s to say before anything is signed. With `judge`, where the
     * card stands by the name as that wallet's reads left it. {@link Refused} by the rule's name where the text is
     * no offer's: `malformed`, `version`, `unknown_network`, `key`, `slug`, `manifest`, `life`.
     */
    publishCard(text, judge) {
        return this.#call(judge === undefined ? { op: "publish_card", text } : { op: "publish_card", text, judge });
    }
    /**
     * A member's proof held to all a reader holds it to before it reads anything of an account (specs/24-app-studio.md
     * §2a): for the app `app` and the key `key` its account uses in it, alive at `now` (Unix ms), and signed on this
     * network — by the key it names, or as typed data by the key that makes its account. What is left to judge is
     * the task `signer`'s: a server asks this, then that task of what `judge` names, and holds neither rule.
     */
    memberProof(proof, app, key, now) {
        return this.#call({ op: "member_proof", proof, app, key, now });
    }
    /**
     * The code a wallet shows for a license, which its person types on the computer (specs/47-computers.md §16.1),
     * under a session chosen anew at each asking: the session goes back with the computer's code
     * ({@link computerAnswer}). No host mixes a code's digits.
     */
    computerCode(license) {
        return this.#module.call({ op: "computer_code", license: String(license) }).code;
    }
    /**
     * A computer's code, as scanned, judged against the code the wallet shows — its license and session — in
     * §16.3's order, its proof by the kernel's own message: what {@link call}'s `set_license_keys` carries, or the
     * first reason it is refused. No host reads a code's bytes.
     */
    computerAnswer(answer, license, session) {
        return this.#call({ op: "computer_answer", answer, license: String(license), session });
    }
    /** The account of an Ed25519 key, in both written forms of its network. */
    address(key) {
        return addressOf(this.#module, key, this.#status.chain.prefix);
    }
    /** The address a token made for `creator` under its `serial` stands at, in both written forms of its network. */
    token(creator, serial) {
        return tokenOf(this.#module, creator, serial, this.#status.chain.prefix);
    }
    /** The public key of the account key whose secret is `secret`, and its account in both written forms. */
    key(secret) {
        return keyOf(this.#module, secret, this.#status.chain.prefix);
    }
    /** An address in either written form, in both. */
    readAddress(text) {
        return readAddress(this.#module, text, this.#status.chain.prefix);
    }
    #call(request) {
        return this.#module.call({ ...request, light: this.#light });
    }
}

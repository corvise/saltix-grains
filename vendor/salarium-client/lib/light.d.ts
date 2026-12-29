/**
 * A client that holds no state (specs/51-execution.md §15.4), in the module: an epoch's list, from the genesis or a
 * checkpoint's block, and the headers it checked. A node's answers reach it one way alone — as the replies to what a
 * task of its asked (`start`, `step`; specs/58-node-interface.md §5.7) —, each checked there by the chain's own
 * code: a header by its certificate, a record by its proof under a header it checked, a transaction's result by its
 * receipt's path under the next header. This class only names the module's requests, and holds no order of its own:
 * `Chain` carries a task's.
 */
import type { Module } from "./module.js";
import type { AddressForms, By, Call, CallData, ComputerAnswerRead, ComputerCode, DataBeginForm, BundleEntry, DataHandover, DataHead, DataBegun, DataChange, DataKeys, DataNext, DataPhrase, DataRing, DataSecret, DataSigned, DataWords, DataWordsForm, DeviceKey, FilePinAsked, FilePinForm, FilePinMade, DocumentForm, Envelope, Fields, FoundRelay, Hex, Joining, JoiningScanned, Judge, KeyForm, LightStatus, Made, ManifestView, MemberProofRead, NameMarks, NamesFree, OwnAccounts, Package, PackageBytes, PackageForm, PairCoded, PairMemberForm, PairOwn, PairPhoneForm, PairRefused, PairSlot, PublishOfferForm, PublishCard, PublishOfferMade, PublishOffered, PublishRecord, SiteAddress, SiteMark, SiteAnswer, SiteFrame, SitePage, Step, WayBackThing, Task, ToSign, ZonePut, ZoneRecordForm } from "./types.js";
/** `0x` and the hex of `bytes`. */
export declare function hexOf(bytes: Uint8Array): Hex;
/** The account of an Ed25519 key `key`, in both written forms of the network of `prefix` (`salt`, `tsalt`, `dsalt`). */
export declare function addressOf(module: Module, key: Hex, prefix: string): AddressForms;
/** The address a token made for `creator` under its `serial` stands at (specs/49-kernel.md §6.1), in both written
 * forms of the network of `prefix`: what a token's making names before it is made. */
export declare function tokenOf(module: Module, creator: string, serial: number, prefix: string): AddressForms;
/** The chain's own accounts (specs/49-kernel.md §5.4, §11.4) — its modules and its funds —, each by the kernel's
 * name of it, in both written forms of the network of `prefix`: what a host names one of them by — the `salt` module
 * in a trade's path — and holds no table of. */
export declare function ownOf(module: Module, prefix: string): OwnAccounts;
/** The public key of the account key whose secret is `secret` — zeroized in the module once used — and its account. */
export declare function keyOf(module: Module, secret: Hex, prefix: string): AddressForms & {
    public: Hex;
};
/** An address in either written form of the network of `prefix`, in both. */
export declare function readAddress(module: Module, text: string, prefix: string): AddressForms;
/**
 * An app's package made of its parts (specs/54-apps.md §4), for whoever publishes one: the manifest of `form`'s words
 * in its one encoding, the package's hash — what a name's record holds as its app —, the bytes a `setApp` declares
 * for it at the least, and the core's blobs in the order they are brought through a relay (the manifest, the icon,
 * the bundle). The icon's and the bundle's bytes are held to their forms as a keeper holds them; a package the
 * nodes would refuse throws `Refused` with the name of the first rule it breaks.
 */
export declare function packageOf(module: Module, form: PackageForm): Package;
/** The bytes of a piece a file goes between the nodes that keep it by (`salarium_types::archive::PIECE`, specs/26-archive.md
 * §18): what {@link filePiece} takes at most, and what a host cuts a file's sealed bytes into. */
export declare const ARCHIVE_PIECE = 1048576;
/** A piece's root of its bytes — 1 to {@link ARCHIVE_PIECE} of a file's sealed bytes —, as a relay counts a file's
 * (specs/26-archive.md §18; specs/58-node-interface.md §10.4). {@link Refused} `size` where no piece is that long. */
export declare function filePiece(module: Module, bytes: Hex): Hex;
/** A file's data root over its pieces' roots in order (each {@link filePiece}'s), as a relay counts it. {@link Refused}
 * `size` where no file is `size` bytes long, `pieces` where the roots are not as many as its pieces. */
export declare function fileRoot(module: Module, size: number, pieces: Hex[]): Hex;
/** The pin of the file `pin.id` of the account `pin.key` makes (specs/26-archive.md §5; specs/48-agents.md §23.1),
 * counted `pin.days` past the chain's day the module reads of `pin.clock` (0: a drop): its account, its blob, the last
 * day it counts in, and what the key signs, as it is. {@link Refused} by the first rule of the pin's own form it breaks
 * — `id`, `clock`, `term` (more days than a pin counts), `size`, `future` (a `version` past `pin.now`, the host's clock,
 * and its skew). */
export declare function filePinMessage(module: Module, pin: FilePinForm): FilePinAsked;
/** The pin `pin` signed, as a relay takes it in `file_keep` and `pin_put` (`pin`, base64url of its Borsh).
 * {@link Refused} `signature` where that is not the key's over the pin's message. */
export declare function filePinSigned(module: Module, pin: FilePinForm, signature: Hex): FilePinMade;
/** The chain's day of `clock` — the state's clock record as a read gave it —, by the one reading every day the module
 * reads is: what a host that holds a pin to a day asks, and never counts. {@link Refused} `clock` where it is none. */
export declare function clockDay(module: Module, clock: Hex): number;
/**
 * A package of bytes someone handed over (specs/58-node-interface.md §10.4): the manifest as a read of its app shows
 * it, and each blob given held to it — its size, its hash, its form — as a keeper holds it. A blob the manifest names
 * and nobody gave is named in the answer and held to nothing. Bytes the network would not keep throw `Refused` with
 * the name of the first rule they break, and a blob of a kind the manifest names none of, `blob`.
 */
export declare function readPackage(module: Module, bytes: PackageBytes): ManifestView;
/** The link that begins of an account's data chain (specs/63-data-protection.md §6.6): the module answers it outside
 * its reads, and the secrets it is handed are wiped once used. */
export declare function dataBegin(module: Module, form: DataBeginForm): DataBegun;
/** The words one device gives of a link, placed by the form (specs/63-data-protection.md §6.6). */
export declare function dataWords(module: Module, form: DataWordsForm): DataWords;
/** A link with the words of however many devices, judged against the hold's head (specs/63-data-protection.md
 * §6.6). */
export declare function dataLink(module: Module, link: Hex, words: Hex[], held?: Hex | null): DataSigned;
/** The next link by one change of the chain's devices or keys, made by a member of the hold's head that holds the
 * secret in force (specs/63-data-protection.md §6.6, §11.2). */
export declare function dataNext(module: Module, form: {
    held: Hex;
    secret: DataSecret;
    word: Hex;
    change: DataChange;
}): DataNext;
/** The hand-overs made to a member since `before`, the newest secret it holds — `run`, each item's sealed bytes in
 * the order `dataHead` names their keys —, opened in turn: every secret of the run, each its member's to keep, the last
 * the one in force, held to the hold's head. */
export declare function dataHandover(module: Module, form: {
    held: Hex;
    word: Hex;
    member: Hex;
    before: DataSecret;
    run: Hex[];
}): {
    secrets: DataSecret[];
} | {
    refused: string;
};
/** The secret in force at the hold's head handed over again to every other member, by the member of `word` that holds
 * it and the one before (specs/63-data-protection.md §11.2): what finishes a generation its maker left. */
export declare function dataHandovers(module: Module, form: {
    held: Hex;
    word: Hex;
    before: DataSecret;
    secret: DataSecret;
}): {
    handovers: DataHandover[];
} | {
    refused: string;
};
/** The keys an account's protection begins with (specs/63-data-protection.md §5.3): a new ring above the carried
 * ones, a new contact key and app data secret, the grain secret carried. `above`: the epoch of an envelope that stands
 * and is written over. */
export declare function dataKeys(module: Module, form: {
    account: string;
    prefix: string;
    generation: number;
    carried: DataRing[];
    grain_secret: Hex;
    above?: number;
}): DataKeys & {
    generation: number;
    epoch: number;
};
/** The envelope of an account's data keys for the vault item of `version`, under the root of the phrase and the
 * device secret. */
export declare function dataEnvelope(module: Module, form: {
    account: string;
    prefix: string;
    phrase: DataPhrase;
    secret: DataSecret;
    version: number;
    keys: DataKeys;
}): {
    key: Hex;
    epoch: number;
    sealed: Hex;
} | {
    refused: string;
};
/** The generation an envelope names: the root its reader tries. */
export declare function dataEnvelopeTold(module: Module, sealed: Hex): {
    generation: number;
} | {
    refused: string;
};
/** An envelope opened by the root of the phrase and the device secret. */
export declare function dataEnvelopeOpen(module: Module, form: {
    account: string;
    prefix: string;
    phrase: DataPhrase;
    secret: DataSecret;
    version: number;
    epoch: number;
    sealed: Hex;
}): {
    keys: DataKeys & {
        generation: number;
        epoch: number;
    };
} | {
    refused: string;
};
/** The head of a hold as it stands (specs/63-data-protection.md §6.6): its number and generation, its level and wait,
 * whether it ended the chain, its members by their device and their chip's word key, and the devices it admits. Asked
 * `since`, the generation of the newest secret a member holds, each member's row names the keys of the hand-overs made
 * to it since; asked `led_by`, a device secret, whether it is the one in force. */
export declare function dataHead(module: Module, held: Hex, asked?: {
    since?: number;
    led_by?: DataSecret;
}): DataHead;
/** What a thing's signer is answered with; `words`, once, of a new sheet: what its person writes down. */
export interface WayBackMade {
    signer: Hex;
    words?: string;
    generation?: number;
    key?: Hex;
}
/** A way back's signer for an account — the device of kind 4 a quorum adds — and, of a new sheet, its words, once;
 * with `held`, the key its copy of the hold's head's generation is kept under, what a phone coming back reads it by. */
export declare function wayBackSigner(module: Module, form: {
    account: string;
    prefix: string;
    thing: WayBackThing;
    held?: Hex;
}): WayBackMade | {
    refused: string;
};
/** A way back's copy of the device secret `link` names — or the head of the hold `held` —, for the vault item of
 * `version`. */
export declare function wayBackSeal(module: Module, form: ({
    link: Hex;
} | {
    held: Hex;
}) & {
    secret: DataSecret;
    thing: WayBackThing;
    version: number;
}): {
    key: Hex;
    sealed: Hex;
} | {
    refused: string;
};
/** A transaction's message — what its proof's device signs — signed by a way back's signer: the quorum's half a
 * phone coming back sends with the root (specs/63-data-protection.md §8.4). */
export declare function wayBackSign(module: Module, form: {
    account: string;
    prefix: string;
    thing: WayBackThing;
    message: Hex;
}): {
    signer: Hex;
    signature: Hex;
} | {
    refused: string;
};
/** How a way back's thing is asked for, as its copy tells it. */
export type WayBackHow = "sheet" | "signing_device" | "password" | {
    hardware_key: {
        credential: Hex;
    };
};
/** What a way back's copy tells in the clear: its generation, and how its thing is asked for. */
export declare function wayBackTold(module: Module, sealed: Hex): {
    generation: number;
    how: WayBackHow;
} | {
    refused: string;
};
/** Why `password` may not be a way back's — `short`, `simple` — or `null` of one that may (specs/63-data-protection.md
 * §8.1): the one rule of it, asked as its person types. */
export declare function wayBackPassword(module: Module, password: string): "short" | "simple" | null;
/** A strong password made by the module, for its person to write down: another at each asking, and kept by nobody. */
export declare function wayBackPasswordMade(module: Module): string;
/** A way back's copy opened at the head of the hold a phone coming back read, by its own phrase. */
export declare function wayBackOpen(module: Module, form: {
    held: Hex;
    phrase: DataPhrase;
    thing: WayBackThing;
    version: number;
    sealed: Hex;
}): {
    secret: DataSecret;
} | {
    refused: string;
};
/** What `text` — an address as a person wrote it, or a page's own — names under `.salt` (specs/67-sites.md §3); null
 * for anything of the internet's. The one reading of an address: no host has a rule of its own for one. */
export declare function siteAddress(module: Module, text: string): SiteAddress | null;
/** Whether `host`, as a browser's engine names it, is under `.salt`: no request leaves the computer for it. */
export declare function siteUnder(module: Module, host: string): boolean;
/** The mark `bytes`, a bundle's `site.json`, are (specs/67-sites.md §4), of a bundle that holds `files`; null for what
 * makes the app no site. */
export declare function siteMark(module: Module, bytes: Uint8Array, files: readonly string[]): SiteMark | null;
/** What a site's `path` is answered with (specs/67-sites.md §5), `start` its manifest's first page: the files in the
 * order they are looked for. Where the bundle holds none of them, the page its mark names answers, as missing. */
export declare function sitePages(module: Module, path: string, start: string): SitePage[];
/** What every path of a site of these `files` that has a page is answered with, `start` the manifest's first: `sitePages`
 * asked ahead, for a worker, which runs no reader. A path stands as its escapes say it; one that is not here is what is
 * missing. */
export declare function siteTable(module: Module, files: readonly string[], start: string): Record<string, SiteAnswer>;
/** What a bundle is unpacked by, `bundle` its bytes in base64 as an app's task gives them (specs/12-grains.md §8). */
export declare function bundleEntries(module: Module, bundle: string): BundleEntry[];
/** What every file of a sealed app is served with (specs/12-grains.md §8, 67-sites.md §5): the headers by their names, of
 * the manifest's `connect` origins, and of who may show its pages in a frame of theirs. */
export declare function siteHeaders(module: Module, connect: readonly string[], frame: SiteFrame): Record<string, string>;
/** The type a bundle's `file` is served as, by its name: bytes and nothing more where the name says none. */
export declare function siteType(module: Module, file: string): string;
/** The new phone's code of a pairing (specs/63-data-protection.md §7.1) and its one-time key. */
export declare function pairCode(module: Module, form: {
    relay: Hex;
    sid: Hex;
    account: string;
    prefix: string;
    device: DeviceKey;
    own: PairOwn;
}): PairCoded;
/** The member's `Scanned` of a phone's code. */
export declare function pairScan(module: Module, form: {
    code: string;
    prefix: string;
    relay: Hex;
    sid: Hex;
    held: Hex;
    secret: DataSecret;
}): {
    scanned: string;
    account: string;
    joins: boolean;
    slot: PairSlot;
    device: DeviceKey;
} | PairRefused;
/** The phone's judgment at the head the member named: the link it joins by, and the message its chip signs. */
export declare function pairJoin(module: Module, form: PairPhoneForm): {
    joins: boolean;
    link: Hex;
    id: Hex;
    message: Hex;
    slot: PairSlot;
} | PairRefused;
/** The phone's `Keys` and `Word`, its chip's signature given in `own.chip`. */
export declare function pairWord(module: Module, form: PairPhoneForm): {
    keys: string;
    word: string;
} | PairRefused;
/** The member's judgment of the phone's `Keys` and `Word`: the link to sign with the phone's `Joined` word, or that
 * the phone is a member already. */
export declare function pairJudge(module: Module, form: PairMemberForm): {
    joins: false;
} | {
    joins: true;
    link: Hex;
    id: Hex;
    message: Hex;
    joined: Hex;
} | PairRefused;
/** The member's `Secret`, once its head is the pairing's link. */
export declare function pairSecret(module: Module, form: PairMemberForm): {
    secret: string;
} | PairRefused;
/** The device secret the member's `Secret` hands the phone, once its head is the link. */
export declare function pairOpen(module: Module, form: PairPhoneForm): {
    secret: DataSecret;
} | PairRefused;
export declare class Light {
    #private;
    private constructor();
    /** A client at epoch 0, from the genesis file's bytes: the genesis checked as a node opens it. */
    static fromGenesis(module: Module, genesis: Uint8Array): Light;
    /** A client of the network of `genesis` brought back from what `save` gave. What another network's client saved,
     * or one of a form the module reads no more, is `Refused`, `saved`: its host starts anew, from the genesis. */
    static restore(module: Module, genesis: Uint8Array, saved: Hex): Light;
    /** What it keeps across a start: its list, its records, its newest checked headers. */
    save(): Hex;
    /** Whether each of `names` is free, by the marks it holds and with no request to any node (specs/55-issuers.md §5.6):
     * what `Chain.namesFree` answers once it brought the marks to where the chain is. */
    namesFree(names: readonly string[]): NamesFree;
    /** Its marks of the names that are not free, as its host keeps them for its next start; `null` where it holds none. */
    saveMarks(): string | null;
    /** What `saveMarks` gave, taken back by a client of the same network. Another network's, or a text that is no set's, is
     * `Refused`, `saved`, and its own stay. */
    restoreMarks(saved: string): NameMarks;
    /** Its place in the module freed. */
    close(): void;
    /** What it holds, as of its last request here or its last run's end. */
    get status(): LightStatus;
    /** `task` begun at the host's clock `now`, the time since 1970 in milliseconds (specs/58-node-interface.md §5.7):
     * its run's first step — a request to carry, a rest, or its result at once. */
    start<T>(task: Task, now: number): Step<T>;
    /** The run's next step, at the host's clock `now`: `reply` is the reply to the request it asked last — JSON-RPC's
     * object, or its text —, `null` where none came or after a rest, `false` where the host has no node of the kind
     * and place asked. */
    step<T>(run: number, now: number, reply: unknown): Step<T>;
    /** A run let go before its end. */
    drop(run: number): void;
    /** The forms of `keys`, as `state_records` asks them. */
    keys(keys: KeyForm[]): Hex[];
    /** A transaction signed by the account key whose secret is `secret`, zeroized in the module once used. */
    sign(fields: Fields, secret: Hex): Made;
    /** What each signer of `by`'s proof signs, in the proof's order, for signers that hold their keys elsewhere — a
     * phone's secure hardware, a phrase's root, a signing device, which is given the transaction itself (`shown`) —,
     * the gas the transaction is given, and what its call locks. With `judge`, what the network would make of the
     * transaction too (`when`, `refused`): asked before anyone signs, so that a call one device's signature would only
     * register is put to the quorum. */
    message(fields: Fields, by: By, judge?: Judge): ToSign;
    /** The keys of the state a judgment of `account`'s transaction calling `to` with `data` reads beside the account's
     * record and the chain's clock (the kernel's admission): what a host reads with those two, proven under one header,
     * and gives `message`'s `judge` as its `records`. None for a transaction that calls nobody. */
    judgeReads(account: string, to: string | null, data?: Hex): KeyForm[];
    /** The transaction of `by`'s proof of `signatures`, in the proof's order, each checked against its signer's key. */
    assemble(fields: Fields, by: By, signatures: Hex[]): Made;
    /** The address and the data of an operation an account makes for itself. */
    call(call: Call): CallData;
    /** What a call of `to` with `data` does, in the words the key of a protected Ethereum key's account signs
     * (specs/68-protected-key-accounts.md §4.1): what a wallet shows beside its signing device's screen, and of an action
     * that waits whose call it knows. */
    callWords(to: string | null, data?: Hex): string;
    /** The code a new phone shows of its joining, which waits: what its QR code holds
     * (specs/68-protected-key-accounts.md §8). */
    joiningCode(joining: Joining): string;
    /** What such a `code` lets in at `account`, whose record's bytes a read proved as `record` — `null` where the address
     * holds nothing. **Given only what the camera read of the other phone's screen**, never a picture, a file or a link:
     * a code that arrived by a message is the code of whoever sent it. */
    joiningScanned(code: string, account: string, record: Hex | null): JoiningScanned;
    /**
     * What the transaction of `envelope` is, read from its bytes alone: what someone shown a transaction holds its
     * giver's word to — a payment's receiver, by the payer's card — before its receipt is asked for (`wait`).
     * {@link Refused} `envelope` for what is no transaction of the network's, or is from no account.
     */
    envelope(envelope: Hex): Envelope;
    /** The hash a pending action keeps of the call it registered, which its `execute` gives again whole. */
    pendingCall(to: string, value: string, data?: Hex): Hex;
    /** What a new phrase's first root — its key `publicKey` — signs to take `account` over. */
    newRoot(account: string, publicKey: Hex, nextDigest: Hex): Hex;
    /**
     * The relay `ticket` names — a text a person handed over (specs/41-transport.md §18.6) —, read with nothing asked and
     * its time judged by no clock: the next look for relays proves it. {@link Refused} by the reason where it is no
     * ticket of a relay this client may use.
     */
    relayTicket(ticket: string): FoundRelay;
    /**
     * What a signing device signs to be a way back of `account` (specs/63-data-protection.md §8.1): the digest of the
     * typed data under this network's domain, its type, and the notice the device shows.
     */
    wayBackMessage(account: string): {
        digest: Hex;
        type: string;
        notice: string;
    };
    /**
     * What a server key signs to be named among an app's (specs/54-apps.md §6.1): its word for this network, the name
     * and the key that signs the app's documents. The server's key signs the message as it is.
     */
    serverWord(name: string, appKey: Hex): Hex;
    /**
     * An app's document made of its signer's words (specs/54-apps.md §6), its body held to its kind's rules as every
     * reader holds it: what the app's key signs, as it is. {@link Refused} `document` where the body would say
     * nothing — a server key without its word, an account twice, a role nobody knows.
     */
    documentMessage(document: DocumentForm): {
        kind: number;
        message: Hex;
    };
    /**
     * The document `document` signed: its bytes, which a relay takes at `PUT /_app/<name>/<package>/document`.
     * {@link Refused} `signature` where that is not the app's key's over this document.
     */
    documentSigned(document: DocumentForm, signature: Hex): {
        kind: number;
        count: string;
        signed: Hex;
    };
    /**
     * What stands at a label under a name, said by whoever holds the zone's key (specs/59-zones.md §4): what that key
     * signs, as it is. {@link Refused} `name`, `label` or `leads_to` where one has no name's form.
     */
    zoneRecordMessage(record: ZoneRecordForm): Hex;
    /**
     * The record `record` signed: the `zone_put` frame a relay takes it by. {@link Refused} `signature` where that is
     * not the zone's key's over this record.
     */
    zoneRecordSigned(record: ZoneRecordForm, signature: Hex): ZonePut;
    /**
     * An app's next package proposed to its owner's wallet by a server paired with the app (specs/12-grains.md §10),
     * for this network: what the server's key signs, as it is, and when the offer ends (Unix ms). {@link Refused}
     * `slug`, `key` or `manifest` where no wallet would take such an offer.
     */
    publishOfferMessage(offer: PublishOfferForm): {
        message: Hex;
        expires_at: string;
    };
    /**
     * The offer `offer` signed: its bytes, the text a card of the app's console carries, and the link a wallet scans —
     * none where it would be longer than a QR code carries. {@link Refused} `signature` where that is not the server's
     * key's over this offer.
     */
    publishOfferSigned(offer: PublishOfferForm, signature: Hex): PublishOfferMade;
    /**
     * An offer as a wallet takes it: the `link` it scanned, held to its form, this network, the clock `now` (Unix ms)
     * and its key's signature — all a wallet holds one to before it reads anything of the chain. With `judge` — the
     * wallet's account and the name as its reads left it (`null`: nobody holds it) —, what the offer is to that
     * wallet too. {@link Refused} by the rule's name: `not_publishing`, `older_sdk`, `size`, `malformed`, `version`,
     * `unknown_network`, `key`, `slug`, `manifest`, `life`, `other_network`, `ahead`, `expired`, `signature`.
     */
    publishOffered(link: string, now: number, judge?: {
        account: string;
        record: PublishRecord | null;
    }): PublishOffered;
    /**
     * The same of an offer's `text`, as a card of the app's console carries it (22-grain-chats §11): the text whole,
     * with no prefix and nothing around it, bounded by an offer's own form and by no code's size. {@link Refused} as
     * {@link publishOffered} refuses, a link in a text's place `malformed`.
     */
    publishOfferedByText(text: string, now: number, judge?: {
        account: string;
        record: PublishRecord | null;
    }): PublishOffered;
    /**
     * What a card of an app's console carries — an offer's `text` —, read by its form alone (22-grain-chats §11): what
     * a wallet takes the message by, and what the card shows. Nothing of what the offer is worth is held — its
     * network, the clock, its key's signature: a card is taken, and stays a record, though its offer ran out, and
     * what it is worth is {@link publishOfferedByText}'s to say before anything is signed. With `judge`, where the
     * card stands by the name as that wallet's reads left it. {@link Refused} by the rule's name where the text is
     * no offer's: `malformed`, `version`, `unknown_network`, `key`, `slug`, `manifest`, `life`.
     */
    publishCard(text: string, judge?: {
        account: string;
        record: PublishRecord | null;
    }): PublishCard;
    /**
     * A member's proof held to all a reader holds it to before it reads anything of an account (specs/24-app-studio.md
     * §2a): for the app `app` and the key `key` its account uses in it, alive at `now` (Unix ms), and signed on this
     * network — by the key it names, or as typed data by the key that makes its account. What is left to judge is
     * the task `signer`'s: a server asks this, then that task of what `judge` names, and holds neither rule.
     */
    memberProof(proof: Hex, app: string, key: Hex, now: number): MemberProofRead;
    /**
     * The code a wallet shows for a license, which its person types on the computer (specs/47-computers.md §16.1),
     * under a session chosen anew at each asking: the session goes back with the computer's code
     * ({@link computerAnswer}). No host mixes a code's digits.
     */
    computerCode(license: number | string): ComputerCode;
    /**
     * A computer's code, as scanned, judged against the code the wallet shows — its license and session — in
     * §16.3's order, its proof by the kernel's own message: what {@link call}'s `set_license_keys` carries, or the
     * first reason it is refused. No host reads a code's bytes.
     */
    computerAnswer(answer: string, license: number | string, session: number): ComputerAnswerRead;
    /** The account of an Ed25519 key, in both written forms of its network. */
    address(key: Hex): AddressForms;
    /** The address a token made for `creator` under its `serial` stands at, in both written forms of its network. */
    token(creator: string, serial: number): AddressForms;
    /** The public key of the account key whose secret is `secret`, and its account in both written forms. */
    key(secret: Hex): AddressForms & {
        public: Hex;
    };
    /** An address in either written form, in both. */
    readAddress(text: string): AddressForms;
}

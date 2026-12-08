/**
 * A client that holds no state (specs/51-execution.md §15.4), in the module: an epoch's list, from the genesis or a
 * checkpoint's block, and the headers it checked. A node's answers reach it one way alone — as the replies to what a
 * task of its asked (`start`, `step`; specs/58-node-interface.md §5.7) —, each checked there by the chain's own
 * code: a header by its certificate, a record by its proof under a header it checked, a transaction's result by its
 * receipt's path under the next header. This class only names the module's requests, and holds no order of its own:
 * `Chain` carries a task's.
 */
import type { Module } from "./module.js";
import type { AddressForms, By, Call, CallData, DocumentForm, Envelope, Fields, Hex, Judge, KeyForm, LightStatus, Made, MemberProofRead, OwnAccounts, Package, PackageForm, PublishOfferForm, PublishCard, PublishOfferMade, PublishOffered, PublishRecord, Step, Task, ToSign } from "./types.js";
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
     * the task `signer`'s: a server asks this, then that task where `judge` names one, and holds neither rule.
     */
    memberProof(proof: Hex, app: string, key: Hex, now: number): MemberProofRead;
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

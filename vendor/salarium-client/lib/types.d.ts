/**
 * The forms the client's interface and the node's interface speak (specs/58-node-interface.md §3–§5; the crate
 * salarium-client's `forms` and `api`). Bytes are `0x` and their lower-case hex; a chain's item is the hex of its one
 * Borsh encoding; an integer wider than 32 bits that a reader must not round — wei, gas, a nonce — is its decimal digits.
 */
/** `0x` and lower-case hex digits. */
export type Hex = string;
/** An epoch's last block, by its height and hash: a checkpoint a host gives, and a rung of a release's ladder
 * (specs/58-node-interface.md §5.7), named as a checkpoint is. */
export interface Checkpoint {
    height: number;
    hash: Hex;
}
/** An unsigned integer: a number where it is safe, its decimal digits where it may not be. */
export type Integer = number | string;
/** What a network is to a client. */
export interface ChainInfo {
    genesis: Hex;
    epoch_heights: number;
    /** The written addresses' prefix: `salt`, `tsalt`, `dsalt`. */
    prefix: string;
    /** Its number for Ethereum's tools. */
    chain_id: number;
    /** When it began, in milliseconds since 1970: its headers' times count from it. */
    time: number;
    /** How far back a start is trusted with no witness, in milliseconds (specs/58-node-interface.md §5.7). */
    ws_period: number;
}
/** A header the client checked: the protocol version its block ran under (specs/49-kernel.md §14) — which a wallet
 * reads to know what its network sells and by which forms —, its time in milliseconds since the genesis, its slot
 * the second it falls in. */
export interface CheckedHeader {
    height: number;
    hash: Hex;
    version: number;
    time: number;
    slot: number;
    /** Wei a gas. */
    base_fee: string;
    /** The state's root after `height − 2`, and the receipts' root of `height − 1`. */
    state: Hex;
    receipts: Hex;
}
/** What a client holds: its epoch and that epoch's heights, the list in force at its start, its newest header — and,
 * where its start was found to have two certified histories, the two headers of one height they part at, each with
 * its certificate: while it holds them every task ends `disputed`, and its host starts it anew from a checkpoint it
 * trusts. And **how its newest header was held to be the chain's newest** when a task last asked (§5.7): by the
 * host's clock, near the header's own time; by as many of the release's pins as showed nothing above it, `pins` of
 * them; or by `none` — no pin answered, and the node read from is believed alone —, with the clock `at` which it was
 * so; `null` before any task asked. A host of several places records each change of it, which `Turns` tells it
 * (`head_held`). */
export interface LightStatus {
    chain: ChainInfo;
    epoch: number;
    heights: {
        from: number;
        to: number;
    };
    list: {
        license: number;
        weight: number;
    }[];
    newest: CheckedHeader | null;
    held: {
        by: "clock";
        at: number;
    } | {
        by: "pins";
        pins: number;
        at: number;
    } | {
        by: "none";
        at: number;
    } | null;
    disputed: {
        height: number;
        ours: NodeForms.HeaderItem;
        theirs: NodeForms.HeaderItem;
    } | null;
}
/** A state's key as a client names it — and as a node's view of its state takes it (`state_view`,
 * specs/58-node-interface.md §5.10): one language of keys, whoever is asked. **Every kind of the state's keys is
 * named by the state's own name of it** with what it is of, and a kind of one record by its name alone. */
export type KeyForm = {
    address: string;
} | {
    name: string;
} | {
    license: Integer;
}
/** A license's work: its tallies of the epochs being reported and paid. */
 | {
    work: Integer;
} | {
    escrow: Hex;
} | {
    anchor: {
        owner: string;
        label: Hex;
    };
} | {
    day: Integer;
} | {
    list: Integer;
} | {
    removed: Integer;
} | {
    leaves: string;
}
/** The registry's count, and the licenses that stand. */
 | "licenses" | "standing"
/** An epoch's own records, by its number: its attendance, what its members earned by the transactions their
 * batches carried, what its work came to, what its walk pays, the payouts of the days that closed in its blocks,
 * the paid mebibytes its licenses were counted, its keeping pot, the candidates of the list being built, its
 * randomness, and the members of concerted doubles judged in it. */
 | {
    attendance: Integer;
} | {
    earned: Integer;
} | {
    totals: Integer;
} | {
    pay: Integer;
} | {
    accrued: Integer;
} | {
    kept_total: Integer;
} | {
    keep_pot: Integer;
} | {
    candidates: Integer;
} | {
    randomness: Integer;
} | {
    attacks: Integer;
}
/** A height's: the licenses judged at it, the checkpoints a stalled one went on from. */
 | {
    doubled: Integer;
} | {
    recovered: Integer;
}
/** A worker's line's end. */
 | {
    line: {
        epoch: Integer;
        worker: Integer;
    };
}
/** The keeping's sums, and the sums of the apps whose keeping is paid to a day. */
 | "keeping" | {
    keep_end: Integer;
}
/** From protocol version 14: the storage terms' sums, the sums of the terms paid for to a day by that day, the
 * full nodes' room, an epoch's storage pot, and an account's term by its address; from version 15, what the full
 * nodes' archives were proven to hold in an epoch. */
 | "stored" | {
    stored_end: Integer;
} | "room" | {
    storage_pot: Integer;
} | {
    term: string;
} | {
    archived: Integer;
}
/** The last block's output, the epoch's randomness being folded, and the lanes' counts the base fee follows from. */
 | "output" | "accumulator" | "fee"
/** A key's mark, by its 32 or 48 bytes; a code, by its hash; one of the latest blocks, by its height's last byte. */
 | {
    mark: Hex;
} | {
    code: Hex;
} | {
    recent: number;
}
/** A word of a contract's storage. */
 | {
    word: {
        contract: string;
        slot: Hex;
    };
}
/** What activated an address for the messenger: shown as `ActivationView`, `null` where nothing did. */
 | {
    activation: string;
}
/** A guest's pass, by its host and its id: shown as `GuestPassView`, `null` where that host bought none by it. It is
 * read under each form of the pass's contract — the form's address's record and the pass's word there —, and is
 * no one key of the state: `keys` refuses it. */
 | {
    guest_pass: {
        host: string;
        id: Hex;
    };
}
/** What a guest's pass costs and whom it is paid to: shown as `GuestPassPriceView`, read of the licenses' count,
 * the open day's record and the record of each form's address — the days about the newest header's day, which a
 * task `records` checks first: never the host's clock. It is no one key of the state: `keys` refuses it. */
 | "guest_pass_price"
/** The chain's own accounts without a key: shown as `FundView[]`, read of each fund's address's record. It is no
 * one key of the state: `keys` refuses it. */
 | "funds"
/** SALT's supply: shown as `SupplyView`, read of the calendar's days about the newest header's day, which a task
 * `records` checks first — the open day's record among them. It is no one key of the state: `keys` refuses it. */
 | "supply"
/** How the network sells a name, by its characters: shown as `NameSaleView`, read of the name's record, the chain's
 * clock and, of each form of the name issuer's contract, the record of its address and the name's auction's two words
 * there. It is no one key of the state: `keys` refuses it. **The node it is read of is told the name**: that a name
 * of eight characters or more is free is learned at home, by `names_free`, and it is bought by `name_purchase`. */
 | {
    name_sale: string;
}
/** A name at once as its buyer pays for it (specs/55-issuers.md §5.6): shown as `NamePurchaseView`, read of the
 * record of the issuer's address, the word of `buyer`'s commitment to `name` under `secret`, and the chain's clock.
 * The node is asked for the commitment, which says neither the name nor the secret. It is no one key of the state:
 * `keys` refuses it. */
 | {
    name_purchase: {
        name: string;
        buyer: string;
        secret: Hex;
    };
}
/** A name as the chain holds it whichever form its record is of, by its characters: shown as `HeldNameView`, `null`
 * where nobody holds it by the chain's clock — never issued, released, or lapsed. */
 | {
    name_held: string;
}
/** A license as the chain holds it whichever form its record is of, by its number: its holder, its slot of issue
 * and its kind (specs/49-kernel.md §10.5). */
 | {
    license_held: Integer;
}
/** How a computer's node key stands to a license (specs/47-computers.md §16.2): shown as `LicenseNodeView`, `null`
 * where the state holds no such license, read of the license's record and the key's mark by the kernel's one
 * reading of the two. What a wallet asks once it has judged the code a computer answered with, before it offers the
 * call. It is no one key of the state: `keys` refuses it. */
 | {
    license_node: {
        license: Integer;
        node_key: Hex;
    };
} | {
    node_mark: Hex;
}
/** How many of the network's licenses are of each kind, and how it sells them (specs/49-kernel.md §10.5). Neither
 * is one key of the state: `keys` refuses them. */
 | "license_kinds" | "license_sale"
/** A person's account as the rules read it, by its address in either written form: shown as `PersonView`, `null`
 * where the address holds no person's account — **whichever rule set wrote its controller's record**
 * (specs/49-kernel.md §6.3, §6.8, §6.9): a version appends a rule set, and a host that reads the record by a rule
 * set's own name stops reading it at the account's next transaction under that version. */
 | {
    person: string;
}
/** Who signs for an account off the chain — at a relay, in its vault (specs/09-relay.md §13.3) —, by its address
 * in either written form: shown as `SignersView`, read of the address's record and the chain's clock under the
 * header's version; `null` under a version the client does not run. It is no one key of the state: `keys` refuses
 * it. */
 | {
    signers: string;
}
/** What a call must carry for an app's keeping, by the name's characters: shown as `AppKeepView`, read of the
 * name's record and the chain's clock — a `set_app_paid` of `package` with its declared `size`, or with neither a
 * `fund_app` of the app the name carries —, for `days` days from the day the call lands on; or, with `more` in
 * their place, a `fund_app` for that many days beyond those the app has, which are then the days it buys
 * whichever day it lands on. It is no one key of the state: `keys` refuses it. */
 | {
    app_keep: {
        name: string;
        package?: Hex;
        size?: Integer;
        days: number;
    } | {
        name: string;
        more: number;
    };
}
/** An account's storage term (specs/49-kernel.md §6.11): shown as `StorageView`, read of the term's record, the
 * terms' sums, the full nodes' room and the chain's clock; and, asked with `days` or `more`, what a call must carry
 * — a `rent_storage` of `gib` gibibytes for `days` days from the call's own, or with no `gib` a `fund_storage` of the
 * term as it stands, for `days` or for `more` beyond those it has. It is no one key of the state: `keys` refuses
 * it. */
 | {
    storage: {
        account: string;
        gib?: number;
        days?: number;
    } | {
        account: string;
        more: number;
    };
}
/** A pool of the exchange (specs/60-bank.md §3.1), by its two assets in either order — SALT's module or a token —:
 * shown as `PoolView`, read of the exchange's address's record and the pool's two words. No one key: `keys` refuses
 * it, as it does the three below. */
 | {
    pool: {
        a: string;
        b: string;
    };
}
/** A holder's share of a pool: shown as `PoolShareView`, the pool's read and the holder's word, with what taking
 * `shares` of it out — the whole share where none is said — pays of each side and the least a removal asks at
 * `tolerance` (hundredths of a percent, 50 where none is said, 1 500 at the most). */
 | {
    pool_share: {
        a: string;
        b: string;
        holder: string;
        shares?: string;
        tolerance?: number;
    };
}
/** A liquidity of at most `want_a` of `a` and `want_b` of `b` (specs/60-bank.md §3.2), as the exchange's `join`
 * would make it now: shown as `JoinView`, by the exchange's own arithmetic in the pool's order, turned to the order
 * asked. A side typed alone is asked with the other's want past any holding: the ratio says what it needs. */
 | {
    join: {
        a: string;
        b: string;
        want_a: string;
        want_b: string;
        tolerance?: number;
    };
}
/** A trade's amounts along `path`, two to four assets none twice, by the exchange's own arithmetic over the pools
 * proved: shown as `QuoteView`; `amount` in wei or the token's units, what goes in where `exact` is `in`, what
 * comes out where it is `out`. */
 | {
    quote: {
        path: string[];
        amount: string;
        exact: "in" | "out";
    };
}
/** The best trade from `give` to `get` (specs/60-bank.md §3.5, the route): the pool of the two and the paths through
 * the network's coin and `via` — three assets at the most —, each of three pools at the most, every pool proved by
 * its pair and every path priced by the exchange's own arithmetic: shown as `RouteView`. `tolerance`, in hundredths
 * of a percent — 50 where none is said, 1 500 at the most —, makes its limit. A host finds no path of its own. */
 | {
    route: {
        give: string;
        get: string;
        amount: string;
        exact: "in" | "out";
        via?: string[];
        tolerance?: number;
    };
}
/** A patron and a token's creator (specs/55-issuers.md §6), by its address: shown as `PatronView`, read of what it
 * gave at the patrons' record and the tokens it made at the token issuer, with both contracts' records. */
 | {
    patron: string;
}
/** A shared account (specs/62-shared-accounts.md §3.2, §5.3), by its address: shown as `SharedView`, read of its
 * record and the chain's clock — each proposal with its state on that clock. Its proposals' calls are the task
 * `shared`'s, which proves each of the transaction that made it. */
 | {
    shared: string;
}
/** What an address is as a shared account's member (specs/62-shared-accounts.md §4.1): shown as `MemberKindView`. */
 | {
    member_kind: string;
}
/** A shared account's making judged before it is signed (specs/62-shared-accounts.md §3.1, §5.3): shown as
 * `SharedMakingView`, the kernel's own `createShared` run over the maker's record, the address's and each member's,
 * kept nowhere. */
 | {
    shared_making: {
        maker: string;
        serial: number;
        members: string[];
        threshold: number;
        delay: Integer;
        value: string;
    };
}
/** A call proposed for a shared account judged before it is signed (specs/62-shared-accounts.md §5.3): shown as
 * `SharedCallView`, as the member's proposal of it and as the account's call made now; `beside` names the records
 * the call reads beyond `to` — a token's recipient —, which only say where to look. */
 | {
    shared_call: {
        account: string;
        member: string;
        to: string;
        value: string;
        data?: Hex;
        expires: Integer;
        beside?: string[];
    };
}
/** A word on a shared account's proposal judged before it is signed (specs/62-shared-accounts.md §5.3): shown as
 * `SharedWordView`. `word` is the data of an `approve_shared`, a `reject_shared` or an `execute_shared` of the
 * account, as `call` makes it and as the transaction will carry it; `by` sends it; `beside` names the records a
 * call carried out reads — its `to`, a token's recipient. */
 | {
    shared_word: {
        account: string;
        by: string;
        word: Hex;
        beside?: string[];
    };
}
/** A call a proposal of a shared account holds, shown as what it does (specs/62-shared-accounts.md §5.3): shown as
 * `ProposalCallView`. `to`, `value` and `data` are the call as the transaction that made the proposal names it —
 * what a full node's `history_transaction` says it `proposed` —; read of the account's record and `to`'s. What a
 * host that reads a node's word alone shows a proposal's call by: a client that proves asks the task `shared`. */
 | {
    proposal_call: {
        account: string;
        to: string;
        value: string;
        data?: Hex;
    };
}
/** A token's liquidity as a wallet counts it (specs/60-bank.md §6): shown as `LiquidityView`, read of its pool with the
 * network's coin and, for each hub of `via` (three at the most), its pool with the hub and the hub's with the coin. */
 | {
    liquidity: {
        token: string;
        via?: string[];
    };
}
/** A token's own call by `caller` (specs/49-kernel.md §8.3) — `send_token`, `mint_token`, `release_token`,
 * `set_token_authority`, `lower_token_cap`, `set_token_meta`, `lock_token_meta` or `give_back_token`, as `Call`
 * writes it —: shown as `TokenCallView`, read of the token's address's record and the caller's, judged by the
 * kernel's own rules of a token before the call is signed. Any other call is refused. */
 | {
    token_call: {
        caller: string;
        call: Call;
    };
}
/** The chain's clock (specs/50-ordering.md §5.4): the last final block's time and the clock after it, each in
 * milliseconds — a block counts the clock's whole seconds. Read beside an account in the one read, its `bytes` are
 * what a judgment of that account's transaction is given (`Judge.clock`). */
 | "clock" | {
    form: Hex;
};
/** What activated an address for the messenger (specs/56-activation.md §5.1): the slot of its block, the price it paid
 * in wei — "0" by a license —, and the license it was by — "0" by a payment. */
export interface ActivationView {
    at: string;
    paid: string;
    license: string;
}
/** A guest's pass (specs/17-guests.md §13.1): the first 24 bytes of the node key of the relay that admits its guest,
 * and the time it ends, in seconds since 1970. */
export interface GuestPassView {
    relay: Hex;
    expires: string;
}
/** What a guest's pass costs and whom it is paid to (specs/17-guests.md §13.1, §13.2): the price in wei as the
 * contract asks it of the open day `day` and the `licenses` issued, and `contract`, the address a purchase is sent
 * to — the form of the pass's contract a wallet buys by under the protocol version of the header the read was
 * proven under, where that header's state holds the form's code. `null` there where it does not: nothing sells a
 * pass on the network then, and value sent to that address would buy none. What a purchase pays is the contract's
 * own answer in its block. */
export interface GuestPassPriceView {
    price: string;
    day: string;
    licenses: string;
    contract: Hex | null;
}
/** One of the chain's own accounts without a key (specs/49-kernel.md §11.4), as the key `funds` shows each, in the
 * kernel's order: its name as the kernel names it — `future payments fund`, `ordering`, `penalty fund`, `payouts`,
 * `work fund`, `insurance fund`, `project fund`, `developer reward treasury`, and what a later version adds —, its
 * address in both written forms, and its address's record as an address's is shown: `null` where nothing has
 * entered it. A host holds no table of the funds' addresses. */
export interface FundView {
    fund: string;
    address: AddressForms;
    /** Whether the fund takes gifts (specs/49-kernel.md §11.4): the kernel's word, which the patrons' record asks. */
    takes_gifts: boolean;
    /** Whether it is one of the network's accounts rather than a fund — the ordering account, the payouts account
     *  (specs/60-bank.md §5.1) —: a wallet's list of the funds leaves it to the network's page. */
    network_account: boolean;
    record: {
        account: AccountView;
        token: unknown;
    } | null;
}
/** A pool of the exchange (specs/60-bank.md §3.1) as a read proved it: its id, its assets and its reserves in the
 * order the read asked them, and its shares outstanding — the locked thousand among them —, each amount in its
 * asset's units (wei for SALT). */
export interface PoolRowView {
    id: Hex;
    a: AddressForms;
    b: AddressForms;
    reserve_a: string;
    reserve_b: string;
    shares: string;
}
/** A pool's read: `exchange`, the exchange's address where its code stands — `null` where it does not, and then no
 * pool is read —, and the pool, `null` where the pair has none. */
export interface PoolView {
    exchange: Hex | null;
    pool: PoolRowView | null;
}
/** A holder's share of a pool, and what taking `shares` of it out — the whole share where none was asked — would pay
 * of each side, rounded down as the pool rounds, with the least of each a removal's call asks at the tolerance; `why`
 * the exchange's refusal of those shares (`shares`: none, or more than the holder has). */
export interface PoolShareView extends PoolView {
    share: string;
    shares: string;
    out_a: string;
    out_b: string;
    least_a: string;
    least_b: string;
    why: "shares" | null;
}
/** A liquidity's quote (specs/60-bank.md §3.2): the amount of each side the ratio takes and the shares it makes — at a
 * pool's first both wants whole —, with the least of each the call asks at the tolerance; `null` figures and `why`
 * (`too_little`, `too_much`) where the exchange would refuse it, and every figure `null` where its code does not
 * stand. An `add_liquidity` call asks `want` of these amounts and `least` of the leasts; SALT given by value is its
 * amount exactly. */
export interface JoinView extends PoolView {
    amount_a: string | null;
    amount_b: string | null;
    shares: string | null;
    least_a: string | null;
    least_b: string | null;
    why: "too_little" | "too_much" | null;
}
/** A trade's amounts at each asset of its path, by the exchange's own arithmetic over the pools proved — or `why` the
 * exchange would refuse it (`no_pool`, `too_little`, `too_much`) —, with each step's pool. A trade sent asks at least
 * (or at most) what a host allows off these, as prices move between the read and the block. */
export interface QuoteView {
    exchange: Hex | null;
    amounts: string[] | null;
    why: "no_pool" | "too_little" | "too_much" | null;
    pools: (PoolRowView | null)[];
}
/** A route's best trade (specs/60-bank.md §3.5): its path's assets, each asset's amount along it, each step's pool
 * in the step's direction, the price's `moved` — how far the trade's out falls short of what its first amount buys at
 * the pools' prices now, the fee left out, in hundredths of a percent, rounded up — and its `limit`: the least out an
 * exact in sends, the most in an exact out sends, as the call's own figure. */
export interface RouteBestView {
    path: {
        address: string;
        hex: Hex;
    }[];
    amounts: string[];
    pools: {
        id: Hex;
        reserve_in: string;
        reserve_out: string;
        shares: string;
    }[];
    moved: string | null;
    limit: string | null;
}
/** A route's read: `exchange` where its code stands; the `best` trade, `null` where none stands — and then `why`
 * (`no_pool`: no path's pools all stand; or the exchange's own refusal of the paths that do, `too_little`,
 * `too_much`) —; and how many paths were `weighed`, those whose every pool stands. */
export interface RouteView {
    exchange: Hex | null;
    best: RouteBestView | null;
    why: "no_pool" | "too_little" | "too_much" | null;
    weighed: number;
}
/** A patron and a token's creator (specs/55-issuers.md §6): `given`, in wei, and its `tier` (0 to 4: bronze, silver,
 * gold, platinum); the next tier and what it `lacks` of it, `null` at platinum; what it lacks of silver, which makes a
 * token, `null` from silver; the tokens it `created` at the issuer, those its tier `allowed` all time and those
 * `left`, at `price` wei each; and the contract each call goes to — `record` the patrons' record where its code
 * stands and the version lists the funds (from protocol version 6), `issuer` the token issuer where its code stands
 * and the version names it the network's —, `null` where none takes the call; and the bounds of a token it would make, the
 * kernel's own — `most_decimals`, `most_units` in the token's smallest units. The whole record is `null` under a
 * protocol version the client does not run. */
export interface PatronView {
    given: string;
    tier: number;
    next: {
        tier: number;
        lacks: string | null;
    } | null;
    to_silver: string | null;
    record: Hex | null;
    created: number;
    allowed: number;
    left: number;
    price: string;
    issuer: Hex | null;
    most_decimals: number;
    most_units: string;
}
/** A token's liquidity in wei of the network's coin (specs/60-bank.md §6): the coin's side of its pool with the coin
 * (`salt`), each hub side's worth along the hub's pool with the coin (`through`, in `via`'s order), their sum, and
 * whether it is at least 100 000 of the coin — the token `backed`, never where the exchange's code does not stand
 * (`exchange` `null`) —, that figure in wei (`backed_at`). A wallet marks a token that is not wherever it shows one,
 * and says the figure by `backed_at`. */
export interface LiquidityView {
    exchange: Hex | null;
    salt: string;
    through: {
        via: AddressForms;
        worth: string;
    }[];
    liquidity: string;
    backed: boolean;
    backed_at: string;
}
/** A token's own call as the kernel's rules of a token take it now (specs/49-kernel.md §8.3), over the token's record
 * and its caller's: whether a token `stands` at the call's address, and `fails`, the kernel's name of the failure its
 * rules give before anything is written — `amount`, `cap`, `not_caller`, `recipient`, `meta_locked`,
 * `no_authority` —, `null` where none, or where no token stands. What the call then writes may still fail on what it
 * reads beyond the two: a recipient's new holding's deposit, the account it makes. The whole record is `null` under
 * a protocol version the client does not run. */
export interface TokenCallView {
    stands: boolean;
    fails: string | null;
}
/** SALT's supply (specs/49-kernel.md §11.1, §11.3), each amount in wei: the open day `day` with what it emits,
 * `today`, and what its close credits to which fund, by the kernel's names of them, the payouts' last; `supply`,
 * what the genesis gave and the calendar has minted through the last day that closed — what SALT's own face
 * answers as its total supply —; `genesis`, the part of it the genesis gave; and `cap`, the most there will ever
 * be. */
export interface SupplyView {
    day: string;
    today: string;
    credits: {
        fund: string;
        amount: string;
    }[];
    supply: string;
    genesis: string;
    cap: string;
}
/** A name's auction (specs/55-issuers.md §5.3): its leader, the leading bid in wei, the chain's clock at its end, the
 * least bid that beats the leader's — a twentieth above it —, the clock from which anyone may lapse it, and where it
 * stands by the clock the read proved: `open` to bids, `ended` and its leader's to settle, or `lapsed`. Clocks are
 * seconds of the chain's clock. */
export interface NameAuctionView {
    leader: AddressForms;
    bid: string;
    ends: string;
    least: string;
    lapses: string;
    state: "open" | "ended" | "lapsed";
}
/** How the network sells a name (specs/55-issuers.md §5), under the protocol version of the header the read was
 * proven under: whether the name may be issued in a block of the clock the read proved — the kernel's own rule —,
 * and `why` not (`held`, `cooling`, `reserved`, `name_form`); `issuer`, the contract a purchase or a bid is sent to —
 * the name issuer's, where the network's name issuer is it and that header's state holds its code, `null` where it
 * does not: no contract sells a name on the network then, and value sent to that address would buy none;
 * `at_once`, the price in wei of a name of eight characters or more, and `commits`, whether it is paid for a
 * commitment first (`commit_name`, §5.6) — as from protocol version 16 — or with the purchase; or `start`, the least
 * first bid for a shorter one; its `auction` where it has a leader; `left`, an auction that stays at the issuer the
 * network named before, whose settlement there gives its leader the bid back; and `clock`, the chain's clock the read
 * proved, in seconds. The whole record is `null` under a protocol version the client does not run. */
export interface NameSaleView {
    free: boolean;
    why: string | null;
    issuer: Hex | null;
    at_once: string | null;
    commits: boolean;
    start: string | null;
    auction: NameAuctionView | null;
    left: {
        issuer: Hex;
        auction: NameAuctionView;
    } | null;
    clock: string;
}
/** A purchase by a commitment (specs/55-issuers.md §5.6), under the protocol version of the header the read was proven
 * under: `commits`, whether the network sells a name at once so under that version — where it does not, one is bought as
 * `NameSaleView` says —; `issuer`, the contract the price is paid to and the name taken of — `null` where the network
 * names another or its code does not stand there, and then no name is bought so —, and its `price` in wei; `made`, where
 * the commitment stands: the clock and the height it was made `at`, those its name may be taken from (`takes`, both of them), the
 * clock anyone may clear it from (`expires`), and `ripe`, whether a `buy_name` sent now is old enough; and the `clock`
 * and the `height` the read proved. The whole record is `null` under a protocol version the client does not run. */
export interface NamePurchaseView {
    commits: boolean;
    issuer: Hex | null;
    price: string;
    made: {
        at: ChainMoment;
        takes: ChainMoment;
        expires: string;
        ripe: boolean;
    } | null;
    clock: string;
    height: string;
}
/** A moment of the chain: its clock, in seconds, and its height. */
export interface ChainMoment {
    clock: string;
    height: string;
}
/** What a call must carry for an app's keeping (specs/49-kernel.md §9.6; specs/54-apps.md §5.1), by the kernel's own
 * rule over the name's record and the chain's clock a read proved: `today`, the chain's day the call's days are
 * counted from; `class` and `rate`, the class the app's days are bought at and a day of it in wei; `days`, the days
 * priced, counted from that day — those asked, or with `more` the days the app has and those more —, within `least`
 * and `most`, what the call buys at the least and the most; `value`, in wei, the least with which the call leaves
 * the app paid for those days whether it lands on the day proved or the next — days counted from the call's own day
 * cost a day more on the second, days `more` the same on both, so that what is asked is what is bought;
 * `paid`, the day the app is then paid through at the least. A name nobody holds is priced as it will stand once it
 * is its publisher's, a first app's: what an app costs is said before its name is bought. Where nothing is priced
 * the record is `null` and its `CheckedRecord.why` says why: `keeping` — the version pays for none by the day —,
 * `no_app`, `package_size`, `amount`. */
export interface AppKeepView {
    today: number;
    class: number;
    rate: string;
    days: number;
    least: number;
    most: number;
    value: string;
    paid: number;
}
/** An account's storage term as it stands, by the chain's day the read proved, `today`: `gib`, the gibibytes it holds
 * beyond the account's free part (0: no term); `paid`, its last paid day, and `days`, those it is paid for from
 * `today`; `keep`, in wei, what bought no day; `kept`, the last day its files are kept; and whether it `stands` paid
 * for, in its `grace` — not paid for, its files kept to `kept` —, `ended`, or there is none. `room` is what the full
 * nodes keep for the terms and `sold` what of it is; `gib_max` the largest term, `least` and `most` the fewest and
 * the most days a rent buys. `price` is what a call must carry, `value` in wei, where one was asked; `why` what the
 * chain would refuse it for. The record is `null`, its `CheckedRecord.why` `storage`, under a version that rents
 * none. */
export interface StorageView {
    today: number;
    term: {
        gib: number;
        paid: number;
        class: number;
        keep: string;
        days: number;
        kept: number;
        stands: "none" | "paid" | "grace" | "ended";
    };
    room: number;
    sold: number;
    gib_max: number;
    least: number;
    most: number;
    price: {
        class: number;
        rate: string;
        days: number;
        least: number;
        most: number;
        value: string;
        paid: number;
    } | null;
    why: string | null;
}
/** A record checked: its kind, the record shown field by field — `null` where the key holds none —, and its bytes;
 * a guest's pass, a pass's price, a name's sale and its purchase, an app's keeping, the funds and the supply, which several records
 * make, have no bytes of their own; `why`, where an app's keeping is not priced. An address asked by the key `address` is said beside its
 * record: `address`, both forms it is written in, and `own`, what it is the chain's own of — `null` for any other. */
export interface CheckedRecord {
    kind: string;
    record: unknown;
    bytes: Hex | null;
    why?: string;
    address?: AddressForms;
    own?: ChainOwn | null;
}
/** What an address is the chain's own of (specs/49-kernel.md §5.4, §11.4), by the kernel's name of it: a module, which
 * a transaction to it calls — `accounts`, `tokens`, `names`, `registry`, `escrow`, `anchors`, `salt`, `work` —, or a
 * fund, an account without a key that SALT enters and leaves by the kernel's rules. */
export type ChainOwn = {
    module: string;
} | {
    fund: string;
};
/** An account's record as it is shown: its fields by their names (the kernel's `Account`). */
export interface AccountView {
    nonce: string;
    balance: string;
    locked: string;
    class: number;
    short: string | null;
    controller: unknown;
    holdings: {
        token: Hex;
        amount: string;
        class: number;
    }[];
    code: unknown;
}
/** An account as `Chain.account` reads it: its record's fields, and `person` — the person's account it holds as the
 * rules read it, whichever rule set wrote its controller's record, or an Ethereum key's that ever turned its
 * protection on; `null` for any other: a key's, a shared one, one that never sent anything. **Who signs for a person's account, its devices and whether it
 * is protected are read of `person`, never of `controller`**, which names the record's own form. */
export interface AccountRead extends AccountView {
    person: PersonView | null;
    waits: WaitsView | null;
}
/** What one signer's word waits for a protected account, or for one whose protection is not turned on yet, under the
 * header's version (the key `person`'s `waits`; specs/49-kernel.md §6.8, §6.12), seconds: `add` a new device's,
 * `weaken` what else one signer weakens, `probation` how long after it was carried out a device added so is on
 * probation; `least_device_limit`, base units a day such a device pays at the least whatever limit is set; and
 * `speaks`, whether it speaks for the account off the chain meanwhile. `null` under a version whose devices are never
 * on probation. **A host says these waits by this and holds no number of days.** */
export interface WaitsView {
    add: string;
    weaken: string;
    probation: string;
    least_device_limit: string;
    speaks: boolean;
}
/** A device's key as a record shows it, by the kernel's name of its kind. */
export type DeviceKeyView = {
    Ed25519: Hex;
} | {
    P256: Hex;
};
/** An account that devices sign for as the rules read it (the key `person`) — a person's, or an Ethereum key's that
 * ever turned its protection on (specs/68-protected-key-accounts.md §3, §9) —: the kernel's one reading of its
 * controller's record, whichever rule set wrote it (specs/49-kernel.md §6.3, §6.8, §6.9) — the fields of the record's own names, the
 * device limit the rules read where an earlier rule set's record holds none, and `protected`: whether the second
 * protection is on, which from protocol version 11 its person turns on and off (`set_protected`) — of an account
 * not protected the root alone is a quorum —, and `data_root` with `data_head`, the anchor of the account's data
 * (specs/49-kernel.md §6.10; specs/63-data-protection.md §6.3): the first and the newest link of its device chain,
 * each by its id, as a quorum last named them (`anchor_data`, from protocol version 12) — zero where the record
 * names none. The chain holds neither word to anything: a reader holds the links to them. A device of `kind` 4 is
 * a way back's signer, which signs only beside the root and speaks for nobody off the chain. Times are the chain's
 * clock's seconds. */
export type PersonView = RootedView | KeyedView;
/** A person's account: its root's digest and its place in the root's line. */
export interface RootedView extends DevicesView {
    root?: undefined;
    root_digest: Hex;
    root_index: number;
}
/** An Ethereum key's account that turned its protection on, once or still (specs/68-protected-key-accounts.md §3):
 * no root — the address's own key stands in its place, which the record neither holds nor replaces. While `protected`
 * the key alone pays nothing and speaks for nothing, and what waits `by` `"Root"` is what the key registered;
 * otherwise the record keeps its key events' count and tip alone, and the key is the whole of the account. `paid` is
 * the day of the account's last payment by the key with a device on probation, which makes one a day; `null` where
 * none is counted. */
export interface KeyedView extends DevicesView {
    root: "key";
    paid: string | null;
}
/** What the two have in common. */
export interface DevicesView {
    devices: {
        key: DeviceKeyView;
        kind: number;
        limit: string;
        spent: string;
        day: string;
        added: string;
        proven: string;
    }[];
    policy: {
        delay: string;
        dispute_timeout: string;
        device_limit: string;
    };
    pending: {
        id: Hex;
        call: Hex;
        by: "Root" | {
            Device: DeviceKeyView;
        };
        effective: string;
    }[];
    dispute: string | null;
    log_seq: number;
    log_tip: Hex;
    protected: boolean;
    data_root: Hex;
    data_head: Hex;
}
/** Who signs for an account off the chain (the key `signers`): the kernel's one reading of its address's record at
 * the chain's clock, under the header's version (specs/49-kernel.md §6.9; specs/09-relay.md §13.3). `root` is the
 * root that signs — `current`, the one whose digest the controller holds, given as `root_digest`; `first`, of an
 * address whose record holds no controller: the first root, whose digest makes the address, alone; `silent`, none:
 * a protected account's from protocol version 11, and a shared account's. `devices` are those that sign: of a
 * protected account those not on probation at that clock, of any other every device — and never a way back's
 * signer, a device of kind 4 (§6.10). **A host holds no rule of who
 * signs**: it asks this, as a relay's node asks the same reading of its own state. */
export interface SignersView {
    log_seq: number;
    root: "current" | "first" | "silent";
    root_digest: Hex | null;
    devices: {
        key: DeviceKeyView;
        kind: number;
    }[];
}
/** A receipt checked by its path. */
export interface ReceiptView {
    transaction: Hex;
    /** 1 applied, 0 failed. */
    status: number;
    reason: number;
    reason_name: string | null;
    gas_used: string;
    logs: {
        address: string;
        topics: Hex[];
        data: Hex;
    }[];
}
/** Which node a run's request is for: the node the client reads from; the member of a license — a home of a sender's
 * (specs/50-ordering.md §11.7) —; a witness of an old start's leg (specs/58-node-interface.md §5.7): the relay of a
 * place among those the client's release pins, or among the others it knew before; or the relay the client reads
 * through, asked a path of its endpoint's (`RelayRequest`). */
export type NodeName = "reader" | "relay" | {
    home: number;
} | {
    witness: {
        pin: boolean;
        place: number;
    };
};
/** What a task asks of the relay the client reads through (specs/58-node-interface.md §5.7), a path of its endpoint's:
 * `GET` of `get` — under `/_app/`, an app's task's `manifest`, `piece` or `document`, a package's keepers' `kept`; at
 * `/_tickets`, the `tickets` a look for relays asks —, or `PUT` at `put` of `body`, base64 — a blob or a document of a
 * package brought. A host gives back its answer as `RelayReply`, `null` where none came, `false` where it holds no
 * relay. */
export type RelayRequest = {
    method: "manifest" | "piece" | "document" | "kept" | "tickets";
    get: string;
} | {
    method: "blob_put" | "document_put";
    put: string;
    body: string;
};
/** What became of a blob or a document of a package brought, within the task's time (specs/58-node-interface.md
 * §5.7): taken; held there, or by the keepers, already; a document whose time is past; or waiting — not put yet, and
 * a task begun again goes on from what the relay holds. */
export type PutState = "taken" | "held" | "lapsed" | "waiting";
/** What a bringing came to: the height of the header the name's record was read under, whether nothing waits, and
 * each blob and document in the order it was given. */
export interface BroughtPackage {
    height: number;
    whole: boolean;
    blobs: Array<{
        kind: "manifest" | "icon" | "bundle";
        hash: Hex;
        state: PutState;
    }>;
    documents: Array<{
        kind: number;
        count: string;
        state: PutState;
    }>;
}
/** How many of a package's keepers hold its core, of how many the network gives it, as the relay the client reads
 * through says — its word, which opening the app then proves or does not —; `unknown` where its node does not say. */
export type KeepersCount = {
    keepers: number;
    of: number;
} | {
    unknown: true;
};
/** A relay a ticket names (specs/41-transport.md §18): its license, its node key — what a host's log names it by, in a
 * fingerprint, never by an address —, when its record was issued, in milliseconds since 1970, the endpoints a client
 * may dial, each with its certificate's hash where the record pins one, and the ticket's text, which a host keeps for
 * the next look. */
export interface FoundRelay {
    license: string;
    node_key: Hex;
    issued_at: string;
    endpoints: Array<{
        url: string;
        cert_sha256: Hex | null;
    }>;
    ticket: string;
}
/** A relay's ticket as a host keeps it: whether a look through a pin of its release's brought it. */
export interface KeptTicket {
    ticket: string;
    through_pin: boolean;
}
/** What a host gives a look for relays: the tickets it keeps, 16 at the most; the endpoints its release pins, by their
 * URLs; and whether the relay the client reads through is one of those pins. */
export interface KnownRelays {
    kept: KeptTicket[];
    pins: string[];
    through_pin: boolean;
}
/** What a look for relays came to (specs/58-node-interface.md §5.7, *relays found*): the height of the header the
 * licenses' records were proven under, `null` where no ticket was left to prove; the relays that stand, one a license,
 * 16 at the most — what the host keeps from now on, in place of what it kept —; how many stand and found no room; how
 * many tickets were refused, by the reason's name; and how many the relay handed out past what a client reads. */
export interface RelaysFound {
    height: number | null;
    relays: Array<FoundRelay & {
        through_pin: boolean;
    }>;
    left: number;
    refused: Record<string, number>;
    unread: number;
}
/** A relay's answer as a host gives it back: its status, the seconds its `Retry-After` names and the height its
 * `Salarium-Height` names where it had them, and its body in base64. */
export interface RelayReply {
    status: number;
    retry_after: number | null;
    height: number | null;
    body: string;
}
/** A request a run asks its host to carry (specs/58-node-interface.md §5.7): JSON-RPC's `request`, posted as it is to
 * the node named. `attempt` counts how often it was carried before and not answered: a host with several ways to a
 * node takes another for each. `method` is what a host's telemetry names it by. */
export interface Ask {
    node: NodeName;
    attempt: number;
    method: string;
    request: unknown;
}
/** A task a client's run carries out: a start at a checkpoint, an epoch's last block by its height and hash, with its
 * release's ladder below it; a sync; a
 * read of keys — under a header of height `from` at the least, where it is given: the height a relay's `account`
 * frame told —; a read judged by a rule every reader shares — a relay's answer of a zone, a key that would speak
 * for an account —; a send of a transaction of the network's own type, by its envelope; a wait for one, for
 * `for_ms` at the most, sent `ago` milliseconds before. */
export type Task = {
    checkpoint: {
        height: number;
        hash: Hex;
        ladder?: readonly Checkpoint[];
    };
} | "sync" | {
    records: {
        keys: KeyForm[];
        from?: number;
    };
} | {
    zone: {
        name: string;
        label: string;
        answer: ZoneAnswer;
        holds?: Integer;
    };
} | {
    signer: {
        account: string;
        key: DeviceKey | "ethereum";
    };
} | {
    send: {
        envelope: Hex;
    };
} | {
    wait: {
        envelope: Hex;
        for_ms: number;
        ago?: number;
    };
} | {
    app: {
        name: string;
        holds?: AppHolds;
        kinds?: number[];
        face?: boolean;
        for_ms?: number;
    };
} | {
    bring: {
        name: string;
        package: Hex;
        blobs: Hex[];
        documents?: Hex[];
        for_ms?: number;
    };
} | {
    kept: {
        name: string;
        package: Hex;
    };
} | {
    past: {
        address: string;
        before?: string | null;
        count?: number;
        calls?: boolean;
        for_ms?: number;
    };
} | {
    pools: {
        from: number;
        count: number;
        holder?: string;
        proven_from?: number;
    };
} | {
    tops: {
        board: TopsBoard;
        after?: string;
        count: number;
    };
} | {
    shared: {
        account: string;
        proven_from?: number;
    };
} | {
    memberships: {
        member: string;
        after?: string;
        count: number;
        known?: string[];
        proven_from?: number;
    };
} | {
    incoming: {
        to: string;
        after?: string;
        count: number;
        proven_from?: number;
    };
} | {
    names: {
        owner: string;
        after?: string;
        count: number;
        proven_from?: number;
    };
} | {
    name_marks: {
        anew?: boolean;
    };
} | {
    relays: KnownRelays;
} | {
    positions: {
        holder: string;
        from: number;
        count: number;
        proven_from?: number;
    };
};
/** A transaction of an address's past as the task `past` proved it (specs/58-node-interface.md §5.7): every field
 * the transaction's own, its receipt's or its block's header's — none a node's word. A row is the address's where the
 * address sent it, was called by it, or is a shared account a step of which its logs tell. */
export interface ProvenPast {
    /** Its block's time, in milliseconds since 1970. */
    time: number;
    /** Its block's slot, the second its time since the genesis falls in: a new account's first nonce is the slot of
     * the block that made it (S1 §6.6). */
    slot: number;
    sender: AddressForms;
    /** The address it called, with what it is the chain's own of; `null` for a creation. */
    to: (AddressForms & {
        own: ChainOwn | null;
    }) | null;
    /** What it carried, in wei. */
    value: string;
    /** Its sender's nonce: the rows an account sent hold every nonce of each of its lives — from the slot of the block
     * that made it up to its `close` or to the one its record names —, or a list left one out (§5.7, item 5). */
    nonce: string;
    data: Hex;
    /** Its receipt's: 1 applied, 0 failed — and why, as a receipt names it. */
    status: number;
    reason: number;
    reason_name: string | null;
    /** It is its sender's `close` of the `accounts` module, and applied: the account's life ended with it (S1 §6.6). */
    closes: boolean;
    gas_used: string;
    /** What its gas cost, in wei. */
    fee: string;
    /** The steps of shared accounts its receipt's logs tell, in the logs' order, by the kernel's own reading of them
     * (specs/62-shared-accounts.md §4.6): none of a transaction that is no word on a shared account, or that failed. */
    shared: SharedStep[];
}
/** Why a proposal of a shared account ended, by the kernel's name (specs/62-shared-accounts.md §4.6). */
export type SharedEnd = "carried_out" | "withdrawn" | "rejected" | "stopped" | "expired" | "rules_changed";
/** A step of a shared account as a transaction's log tells it (specs/62-shared-accounts.md §4.6): the `account` it is
 * of, and its own words — a proposal `id` is the hash of the transaction that made it; `call` is the hash of the call
 * it holds; `at` and `expires` are the chain's clock, seconds; `delay` is seconds. */
export type SharedStep = {
    account: string;
} & ({
    step: "created";
    maker: string;
    threshold: number;
    delay: number;
    members: string[];
} | {
    step: "proposed";
    id: Hex;
    by: string;
    call: Hex;
    expires: number;
} | {
    step: "approved";
    id: Hex;
    by: string;
} | {
    step: "rejected";
    id: Hex;
    by: string;
} | {
    step: "ready";
    id: Hex;
    at: number;
} | {
    step: "ended";
    id: Hex;
    why: SharedEnd;
} | {
    step: "set";
    threshold: number;
    delay: number;
    members: string[];
});
/** A row of an address's past: its place in the chain, `"height:index"`, its hash, and what proved of it — `null`
 * where nothing did: the node listed a transaction there, and nothing more is known of it. */
export interface PastRow {
    place: string;
    hash: Hex;
    proven: ProvenPast | null;
}
/** What a proposal of a shared account does, as the past says it (specs/62-shared-accounts.md §4.6): the proposal's
 * `id` — the hash of the transaction that made it — and its `account`, and its call as that transaction proved it:
 * where it goes, with what and what data, who sent that transaction and when (milliseconds since 1970), and what it
 * does, `null` where the release runs no version the call is read under. */
export interface PastCall extends ProvenCall {
    id: Hex;
    account: string;
}
/** What the task `past` came to: the rows, the newest first; the place to go on below, `null` where the list gave no
 * row; whether the list ended at the address's first transactions; and, only where the calls were asked for, the call
 * of each proposal the proven rows' steps name whose own transaction was proven, by their ids ascending — a proposal
 * a step names that is not among them has its steps and no call: nothing proved the transaction that made it. */
export interface AccountPast {
    rows: PastRow[];
    next: string | null;
    first: boolean;
    calls?: PastCall[];
}
/** What a host holds of a name's app already (specs/58-node-interface.md §5.7): the manifest's bytes, blobs by their
 * hash — not asked again —, and the documents a task left it of the app before, each its signed bytes
 * (`OpenedApp.documents[].signed`) as it took them: of each kind the task leaves the higher count of the host's and
 * a keeper's, so a relay hands the host no older document than it took. */
export interface AppHolds {
    manifest?: Hex;
    blobs?: Hex[];
    documents?: Hex[];
}
/** What an app's documents say to whoever hosts or uses it (specs/54-apps.md §6.1), by the client's one reading of
 * them: the keys that speak for it with the category it lists itself under — `null` where none speaks —; who may
 * use it and who its members are, under the name's owner as the task's read proved it — open to all where the app
 * says nothing of its access, its owner's alone where what it said says nothing now —; and the kinds whose document
 * says nothing though the app has one (its body does not read, or it lapsed): a host's to report, never to act on;
 * and of kind 6, where it was asked, the app's token list. A member's `roles` are the bits of 24-app-studio §2a: 1 uses the app, 2 develops it, 4 views it. */
export interface AppSaid {
    servers: {
        keys: Hex[];
        category: number;
    } | null;
    access: {
        owner: Hex;
        public: boolean;
        members: {
            account: Hex;
            roles: number;
        }[];
    };
    /** Where the host asked kind 6 too: the tokens the app confirms and those it names scams, in the tokens' order,
     * each with its note — the app's word, never the network's (54-apps §6.2); `null` where it has no list, where its
     * list says nothing, or where none was asked. */
    standings: {
        token: Hex;
        standing: "confirmed" | "scam";
        note: string;
    }[] | null;
    silent: number[];
}
/** A manifest as the client read it (specs/54-apps.md §4.1). */
export interface ManifestView {
    bytes: Hex;
    package: Hex;
    name: Record<string, string>;
    description: Record<string, string>;
    icon: {
        hash: Hex;
        size: number;
    } | null;
    entry: {
        sealed: {
            bundle: {
                hash: Hex;
                size: number;
            };
            start: string;
            connect: string[];
            content: unknown | null;
        };
    } | {
        hosted: {
            url: string;
            origins: string[];
        };
    } | "chat";
    permissions: number;
    app_key: Hex | null;
    min_host: number;
    core: string;
    declared: string;
}
/** What an app's task came to (specs/58-node-interface.md §5.7): the name's record as a read shows it, under the
 * header of `height`; the app it names paid for by the day — `null` where none, or one set under a deposit —, with
 * the chain's day `today` and the version's `grace`, from which a host shows the days of its keeping; the manifest
 * as it was read; each blob it asked, whole and checked, its bytes base64; of each kind of document asked the one
 * it left — the highest count the app's key signed that the host held or a keeper gave, `lapsed` where its time is
 * past and it says nothing —, whose `signed` bytes the host holds for its next task; and, where the host asked the
 * documents of both kinds 1 and 2, what they say (`said`; `null` otherwise, and where the name names no app). */
export interface OpenedApp {
    height: number;
    record: unknown | null;
    app: {
        package: Hex;
        size: string;
        paid: number;
        class: number;
    } | null;
    today: number;
    /** The chain's clock as the task's read proved it, in slots: what a document's `until` is counted in. */
    slot: number;
    grace: number | null;
    manifest: ManifestView | null;
    blobs: {
        kind: "icon" | "bundle";
        hash: Hex;
        bytes: string;
    }[];
    documents: {
        kind: number;
        count: string;
        until: string;
        lapsed: boolean;
        body: Hex;
        signed: Hex;
    }[];
    said: AppSaid | null;
}
/** What a run wants next of its host: a request carried, a rest, or nothing more — its result, with the requests it
 * asked and the time it rested. */
export type Step<T> = {
    run: number;
    ask: Ask;
} | {
    run: number;
    rest: number;
} | {
    done: T;
    asks: number;
    rested_ms: number;
};
/** What a key is to an account for a site that signs it in (specs/19-connect.md §5 rule 5) — a login's signer, a
 * site's profile's key —, by the one rule every verifier asks.
 *
 * - `own_key`: the key makes the account as a key's account's does, so it is that account's one key for good:
 *   nothing was read, and no node was asked.
 * - Else the account's record and the chain's clock were proven under the header of `height` and `hash`, and the
 *   key judged against them: `speaks` — an established phone of the account, not being removed, no dispute lasting
 *   —, or the first reason it does not: `protected` (the key that makes an Ethereum key's account, asked as
 *   `"ethereum"`, of one whose protection is on: its devices speak for it), `not_a_device` (the address holds no
 *   controller, or its controller lists no such key), `not_a_phone` (a linked browser's or a service's key), `probation` until the chain's clock
 *   reaches `until`, `removing` (a pending action removes this device), `dispute`. `time` is the time of the last
 *   block the proven state holds, in milliseconds since 1970 — what a server holds the read's freshness to (§15.2
 *   step 5) —, and `clock` the chain's clock there, in seconds. */
export type SignerVerdict = {
    verdict: "speaks";
    own_key: true;
} | ({
    height: number;
    hash: Hex;
    time: number;
    clock: number;
} & ({
    verdict: "speaks" | "protected" | "not_a_device" | "not_a_phone" | "removing" | "dispute";
} | {
    verdict: "probation";
    until: number;
}));
/** A relay's `zone` frame, as it came (specs/09-relay.md §13.4): what it answers `zone_get {name, label}` — the
 * naming it answers under, the zone's key in base64url and its `since`, absent where its node holds no zone for the
 * name; and the record it carries, base64url, absent where the label's keepers hold none. */
export interface ZoneAnswer {
    type: "zone";
    name: string;
    label: string;
    naming?: {
        key: string;
        since: number;
    };
    record?: string;
}
/** What stands at `label.name` as whoever holds the zone's key says it (`Light.zoneRecordMessage`; specs/59-zones.md
 * §4): the naming of that key, as a proven read of the name shows it (`name_held`'s `zone`, a reading's `zone`); where
 * the label leads, in a reading's own words, or `nothing`, which withdraws it; a count above every one the label has had
 * under that naming; and, in the chain's clock's seconds, when it says nothing any more — none where it names none. */
export interface ZoneRecordForm {
    name: string;
    label: string;
    zone: {
        key: Hex;
        since: Integer;
    };
    leads_to: {
        account: string;
    } | {
        key: Hex;
    } | {
        name: string;
    } | "nothing";
    count: Integer;
    until?: Integer;
}
/** The frame a relay takes a zone's record by (specs/09-relay.md §13.4), at any connection. */
export interface ZonePut {
    type: "zone_put";
    record: string;
}
/** What a reader makes of a relay's answer (specs/59-zones.md §6), the name's record and the chain's clock proven
 * under the header of `height` and `hash`: `zone` is the zone that record holds — `null` where the name is nobody's
 * or names none —, which a host keeps its counts by, and `clock` the chain's clock there, in seconds. `reserved`: the
 * label is a word the network lets nobody take as a name, which under a name is its owner's to give: a page marks it.
 *
 * - `another`: the answer is of another naming than the header holds — the relay's node is at another block —, or
 *   of another name or label. Nothing is said: the relay is asked again, or another.
 * - `nothing`: nothing stands at the label — no record, a withdrawal, or a record past its end —; `count` is the
 *   record's, which the host holds as it holds any, `null` where there is none.
 * - `stands`: where the label leads — an account's address in hex, a key's 32 bytes, or a name by its characters,
 *   which is answered by that name's own record —, with the record's count and its end (0 for none).
 * - `unsigned`: a record the zone's key did not sign for this naming, this network and this label: not taken.
 * - `below`: a record below the count the host holds: an older one. Another relay is asked. */
export type ZoneReading = {
    height: number;
    hash: Hex;
    zone: {
        key: Hex;
        since: number;
    } | null;
    clock: number;
    reserved: boolean;
} & ({
    reading: "another";
} | {
    reading: "nothing";
    count: number | null;
} | {
    reading: "stands";
    target: {
        account: Hex;
    } | {
        key: Hex;
    } | {
        name: string;
    };
    count: number;
    until: number;
} | {
    reading: "unsigned";
} | {
    reading: "below";
});
/** A page of the bank's pools (specs/60-bank.md §3.5) as the task `pools` or `positions` proved it: the header its last
 * read was proven under; the exchange where its code stands, `null` where it does not — and then every list is
 * empty —; the list's length — the pools', or the holder's places, zero shares among them —; and the page's pools in
 * the list's order, each with the holder's `share` where the page is of a holder (`null` where it is not). */
/** The boards of the tops (specs/61-tops.md §3). */
export type TopsBoard = "salt" | "patrons" | "names" | "earnings" | "earnings_30d";
/** What a figure or a name on a board is (specs/61-tops.md §7): `chain` where a read proved it, `node` where it is the
 * node's word, `otherwise` where a read proved it otherwise than the node said. */
export type TopsProof = "chain" | "node" | "otherwise";
/** A row of a page of the tops: its place on the board as the node keeps it, its rank and its rank at the day's mark
 * (the node's word), its `value` — the proven one where proven, the node's then in `said` — and its proof; its `name`
 * (none where a read proved it not the row's) and its proof; and whose it is — an account, or a license with its
 * holder and what the network paid it, in wei. */
export interface TopsRowView {
    place: string;
    rank: number | null;
    was: number | null;
    value: string;
    proof: TopsProof;
    said: string | null;
    /** A patron's tier at `value` by the patrons' record's rule (0 below bronze, 1 to 4); `null` on another board. */
    tier: number | null;
    name: string | null;
    named: TopsProof;
    address: AddressForms | null;
    license: number | null;
    holder: AddressForms | null;
    credits: number | null;
    ordering: string | null;
    service: string | null;
    keeping: string | null;
}
/** A page of a board of the tops (specs/61-tops.md §7): the full node's ranking with each row's figure and name proven
 * where one record of the state holds them, under `header`; the board's totals and its day's mark, the node's word;
 * `disorder`, the place of the first row whose proven value rises above the one before it. */
export interface TopsPage {
    board: TopsBoard;
    indexed: number | null;
    from: number | null;
    total: number;
    sum: string;
    marked: {
        day: number;
        height: number;
    } | null;
    header: CheckedHeader | null;
    disorder: number | null;
    rows: TopsRowView[];
}
/** A proposal's state on the clock of the read that showed it (specs/62-shared-accounts.md §4.3): fewer than the
 * threshold approved; ready and waiting its delay, in which any member stops it; due, carried out by anyone; or its
 * time ran out. */
export type ProposalState = "open" | "waiting" | "due" | "expired";
/** A shared account's proposal as a read of its record shows it: its id — the hash of the transaction that made it —,
 * who proposed it, its call's hash, its life, the members who approved, rejected, and whom its call removes, when it
 * is ready, its state, and `noes_short`: how many more no's of the members its call removes stop it while its delay
 * runs — any other member stops it alone. */
export interface ProposalView {
    id: Hex;
    by: string | null;
    call_hash: Hex;
    expires: number;
    approvals: string[];
    rejections: string[];
    removes: string[];
    ready: number | null;
    state: ProposalState;
    noes_short: number;
}
/** A shared account's record (specs/62-shared-accounts.md §3.2), the key `shared`'s: its rules, what it holds, its
 * proposals, the chain's clock of the read. */
export interface SharedView {
    members: string[];
    threshold: number;
    delay: number;
    clock: number;
    balance: string;
    spendable: string;
    holdings: {
        token: string;
        amount: string;
    }[];
    proposals: ProposalView[];
}
/** What an address is as a member (specs/62-shared-accounts.md §4.1), and whether its own calls can approve. */
export interface MemberKindView {
    as: "account" | "person" | "shared" | "contract" | "token" | "module" | "fund";
    approves: boolean;
}
/** What a run of the kernel's said of a call tried before it is signed (specs/62-shared-accounts.md §5.3): the name of
 * the failure it meets, null where it applies — and `judged` false where it read a record the read did not prove,
 * which says nothing of it. */
export interface Tried {
    judged: boolean;
    fails: string | null;
}
/** A shared account's making judged (specs/62-shared-accounts.md §3.1, §5.3), the key `shared_making`'s: its address,
 * what the kernel's own run of it met, the least first SALT its steps lock (wei), each member in the order asked, and
 * the version's bounds and deposits (wei). */
export interface SharedMakingView extends Tried {
    address: {
        address: string;
        hex: string;
    };
    least: string;
    members: (MemberKindView & {
        address: string;
    })[];
    rules: {
        members_most: number;
        delay_least: number;
        delay_most: number;
        life_most: number;
        proposals_each: number;
        account_deposit: string;
        member_deposit: string;
        proposal_deposit: string;
    };
}
/** A call proposed for a shared account judged (specs/62-shared-accounts.md §5.3), the key `shared_call`'s: as the
 * member's proposal, as the account's call made now, and the latest a proposal of it may expire at — null where no
 * shared account stands. */
export interface SharedCallView {
    proposal: Tried;
    call: Tried;
    expires_most: number | null;
}
/** Why a proposal ends (specs/62-shared-accounts.md §4.6), by the kernel's names. */
export type ProposalEnd = "carried_out" | "withdrawn" | "rejected" | "stopped" | "expired" | "rules_changed";
/** A word on a proposal judged (specs/62-shared-accounts.md §5.3), the key `shared_word`'s: what the kernel's own run
 * of it met, and what it would do, read of the logs that run writes — `ends`, why the proposal ends by it, null where
 * it stays; `ready`, the chain's clock from which its call may be carried out, where this approval makes it ready. */
export interface SharedWordView extends Tried {
    ends: ProposalEnd | null;
    ready: number | null;
}
/** What a proposal's call does, by the kernel's own decoding (specs/62-shared-accounts.md §5.3): SALT paid; a token
 * sent; a leave to spend what the account holds — of SALT where `token` is null, of every unit where `amount` is —;
 * the account's own rules, with whom they add and remove — both null in a past's calls: they are counted against the
 * members of the record a page read, and a past reads none —; a name it holds offered — to anyone where `to` is
 * null —; or any other call, by its module (`token` for a token's own, with the token) and the kernel's name of its
 * operation, null where its data selects none. */
export type CallShown = {
    kind: "payment";
    to: string;
    value: string;
    memo: Hex;
} | {
    kind: "token";
    token: string;
    to: string;
    amount: string;
} | {
    kind: "leave";
    token: string | null;
    spender: string;
    amount: string | null;
} | {
    kind: "rules";
    members: string[];
    threshold: number;
    delay: number;
    adds: string[] | null;
    removes: string[] | null;
} | {
    kind: "name_offer";
    name: string | null;
    price: string;
    to: string | null;
    until: number;
} | {
    kind: "operation";
    module: string;
    token: string | null;
    name: string | null;
};
/** A call handed to the key `proposal_call` (specs/62-shared-accounts.md §5.3): the kernel's hash of it, the ids of
 * the account's proposals that hold that hash, in the record's order — none where the call is no proposal's of the
 * account now —, and what it does: `to`'s record telling a token's call from a payment's memo, a change of the rules
 * counted against the account's members now; `shown` null under a version this release does not run. The key
 * answers null where no shared account stands. */
export interface ProposalCallView {
    call_hash: Hex;
    proposals: Hex[];
    shown: CallShown | null;
}
/** A proposal's call as the transaction that made it proved it, on a shared account's page and in a past's calls
 * alike: where it goes, with what and what data, who sent that transaction and when, and what it does. */
export interface ProvenCall {
    to: string;
    value: string;
    data: Hex;
    sender: string;
    time: number;
    shown: CallShown | null;
}
/** A shared account's page, the task `shared`'s (specs/62-shared-accounts.md §5.3): the header its record was proven
 * under and the chain's clock of that read; where a shared account stands there, its rules, what it holds and each
 * proposal with its call proven of the transaction that made it — `call` null where nothing proved it. */
export interface SharedPage {
    header: CheckedHeader;
    clock: number;
    account: {
        members: string[];
        threshold: number;
        delay: number;
        balance: string;
        spendable: string;
        holdings: {
            token: string;
            amount: string;
        }[];
        proposals: (ProposalView & {
            call: ProvenCall | null;
        })[];
    } | null;
}
/** A shared account an address takes part in, proven of its record (specs/62-shared-accounts.md §5.2): its rules,
 * what it holds of SALT, and of its proposals on the clock of the read how many wait for this member's word and how
 * many are ready or due. */
export interface MembershipRow {
    account: string;
    members: string[];
    threshold: number;
    delay: number;
    balance: string;
    waiting: number;
    ready: number;
}
/** Where an address takes part, the task `memberships`'s, a page of it: the accounts a full node listed and those the
 * host named as known, each proven to list the member, ascending; `left`, the known ones a read proved to list it no
 * more; `next`, the last account the node listed, where the list goes on; `unproven`, how many the node listed,
 * unknown to the host, that no read proved. */
export interface Memberships {
    header: CheckedHeader | null;
    clock: number;
    rows: MembershipRow[];
    left: string[];
    next: string | null;
    unproven: number;
}
/** What is passed to an account, the task `incoming`'s, a page of it: the header the names were proven under — none where
 * the node listed none — and the chain's clock of that read, in seconds; each name offered to the account alone, by
 * its own record; `next`, the last name the node listed, where the list goes on; `unproven`, how many it listed that
 * no read proved so. */
export interface Incoming {
    header: CheckedHeader | null;
    clock: number;
    rows: IncomingName[];
    next: string | null;
    unproven: number;
}
/** A name passed to the account: who holds it and passes it on, its price in wei — `"0"` where it is passed for
 * nothing — and the chain's clock, in seconds, until which it can be taken. */
export interface IncomingName {
    name: string;
    sender: string;
    price: string;
    until: number;
}
/** The names an account holds, the task `names`'s, a page of them: the header they were proven under — none where the
 * node listed none — and the chain's clock of that read, in seconds; each name the account's by its own record;
 * `next`, the last name the node listed, where the list goes on; `unproven`, how many it listed that no read proved
 * the account's. */
export interface Names {
    header: CheckedHeader | null;
    clock: number;
    rows: OwnName[];
    next: string | null;
    unproven: number;
}
/** Which names of eight characters or more are not free, as a client holds them (specs/55-issuers.md §5.6): `height`,
 * the block their marks are as of, and `count`, how many they are. */
export interface NameMarks {
    height: number;
    count: number;
}
/** The marks as the task `name_marks` left them: `whole`, whether it took the whole set, and how many the changes
 * brought, `held`, and took away, `freed`. */
export interface NameMarksTaken extends NameMarks {
    whole: boolean;
    held: number;
    freed: number;
}
/** Whether names are free, by the marks the client holds, as the block of `height` left them — `null` where it holds
 * none. `free` is `null` where the marks do not say, and `why` it is not true: `reserved` or `name_form`, a name nobody
 * is issued; `held`, its mark is there, so that it is another's, or was until a month ago — or, once in some thousands,
 * is free under another name's mark, which its record alone would say; `auction`, a name of one to seven characters,
 * which is asked by its name; `no_marks`, the client holds none yet. */
export interface NamesFree {
    height: number | null;
    names: {
        name: string;
        free: boolean | null;
        why: "reserved" | "name_form" | "held" | "auction" | "no_marks" | null;
    }[];
}
/** A name the account holds: its characters, and the name as the key `name_held` shows one. */
export interface OwnName {
    name: string;
    record: HeldNameView;
}
/** A name as the chain holds it (specs/49-kernel.md §9), by the kernel's one reading of a held name. Amounts and
 * clocks are text, the clocks in seconds.
 *
 * - `owner`, the account's id, and `operator`, whom a record of the first form lets move it;
 * - `carries_app`, **the one word of whether a site or an app stands at the name**: `app`, one set under a deposit,
 *   and `kept`, one paid for by the day, are its two forms today, and a version may append another;
 * - `offer`, its owner's offer — whether it still stands is said by the chain's clock —, and `zone`, the key that
 *   speaks for what stands under it;
 * - `term`, until when it is held, and `lapses`, when it is anyone's: `null` under a version whose names never lapse. */
export interface HeldNameView {
    owner: Hex;
    operator: Hex | null;
    version: number;
    issued: string;
    term: string | null;
    lapses: string | null;
    offer: {
        price: string;
        to: Hex | null;
        until: string;
    } | null;
    zone: {
        key: Hex;
        since: string;
    } | null;
    app: {
        package: Hex;
        size: number;
        class: number;
    } | null;
    kept: {
        package: Hex;
        size: string;
        paid: number;
        class: number;
    } | null;
    keep: string;
    carries_app: boolean;
}
export interface BankPage {
    height: number;
    hash: Hex;
    header: CheckedHeader;
    exchange: Hex | null;
    count: number;
    rows: (PoolRowView & {
        share: string | null;
    })[];
}
/** Records read by a run: the header they were proven under — named by its height and hash too —, and each key's
 * record. */
export interface ReadRecords {
    height: number;
    hash: Hex;
    records: CheckedRecord[];
    header: CheckedHeader;
}
/** What a start at a checkpoint came to: taken — the client holds the list of the epoch after the checkpoint's —, or
 * not, by a client that is not behind it and keeps what it holds. */
export interface Started {
    taken: boolean;
}
/** What a send came to: held by a node's intake, or refused by a rule another node holds too — the refusal's name
 * (specs/51-execution.md §17) and the node that gave it. */
export type Sent = {
    held: {
        by: NodeName;
    };
} | {
    refused: {
        by: NodeName;
        refusal: string;
    };
};
/** What a wait came to: applied, its receipt checked under the header above its block, with `base_fee`, the price
 * of a gas in its block in wei (its digits) — the block's own header's, held to the one above: what its gas cost is
 * `gas_used` at it —; its nonce used, by itself in a block the node no longer finds by hash or by another transaction
 * of its account; expired, its sender's record holding its nonce still under the header of `height`; or pending
 * still, with the node's last word of a block that left it out for now. */
export type Outcome = {
    applied: {
        height: number;
        receipt: ReceiptView;
        base_fee: string;
    };
} | {
    used: true;
} | {
    expired: {
        height: number;
    };
} | {
    pending: {
        word: {
            height: number;
            reason: string;
        } | null;
    };
};
/** A transaction's fields as a sender gives them. */
export interface Fields {
    nonce: Integer;
    max_priority_fee_per_gas: Integer;
    max_fee_per_gas: Integer;
    /** None for what the transaction needs, as the client counts it: its intrinsic gas, which counts a kernel's
     * operation whole — and, for a call of the messenger's activation, what the engine executes of it and the gas its
     * words' deposits take at `max_fee_per_gas` (specs/52-contracts.md §4.4, §9.2). */
    gas_limit?: Integer | null;
    /** The address called, in either written form; `null` creates a contract. */
    to: string | null;
    /** Wei. */
    value: string;
    /** A call's data, or a memo. */
    data?: Hex;
    /** The last slot a block may take it in. */
    valid_until: Integer;
}
/** A device's key: an Ed25519 key's 32 bytes, or a P-256 point's 33, compressed. */
export type DeviceKey = {
    ed25519: Hex;
} | {
    p256: Hex;
};
/** One device of a proof: its place among its account's devices, and its key. */
export interface ProofDevice {
    index: number;
    key: DeviceKey;
}
/** Who signs a transaction, by which proof (specs/49-kernel.md §5.3): a key's account by its key, or a person's — in
 * either written form — by one device, by two in the order of their places, by its root, or by its root and a device.
 * `events` is the account's count of key events as the signing device knew it. And `ethereum`: the secp256k1 key of
 * an Ethereum key's account (§6.1), `account` in either written form — no proof of the network's own, but Ethereum's
 * `0x02` under its one signature: what a signing device signs. Of such an account whose protection is on
 * (specs/68-protected-key-accounts.md §4): that key alone, `key_alone`, which only registers a call or takes one
 * back; or with a device of the account's, `key_and_device`, a quorum — its message signed by the key as typed data,
 * the device's word beside it. */
export type By = {
    proof: "key";
    key: Hex;
} | {
    proof: "ethereum";
    account: string;
} | {
    proof: "device";
    person: string;
    events: Integer;
    device: ProofDevice;
} | {
    proof: "devices";
    person: string;
    events: Integer;
    first: ProofDevice;
    second: ProofDevice;
} | {
    proof: "root";
    person: string;
    public_key: Hex;
    next_digest: Hex;
} | {
    proof: "root_and_device";
    person: string;
    public_key: Hex;
    next_digest: Hex;
    events: Integer;
    device: ProofDevice;
} | {
    proof: "key_alone";
    account: string;
} | {
    proof: "key_and_device";
    account: string;
    events: Integer;
    device: ProofDevice;
};
/** What a proof's signers sign, in the proof's order — a key `m`; one device `d`; two devices `q`, each; the root its
 * use; the root its use, then the device `q` —, the gas the transaction is given, and the wei its call locks where it
 * applies: the deposits of the words it sets (specs/52-contracts.md §9.2), which its sender pays beside the gas its
 * receipt names — `"0"` for a call that locks nothing the client knows of. A wallet shows it beside the fee before
 * the transaction is signed, and counts it once a block took the transaction. An Ethereum key signs one thing, the
 * Keccak-256 of `shown`: the transaction as a signing device is given it, which reads and shows it before it signs;
 * its signature is 65 bytes, `r ‖ s ‖ y_parity`, where every other is 64. Of a protected account it signs the digest
 * of `typed`, the first of `signs`, in the same 65 bytes. */
export interface ToSign {
    gas_limit: string;
    locks: string;
    signs: Hex[];
    /** An Ethereum key's alone: `0x02 ‖ rlp(the transaction's fields)`. */
    shown?: Hex;
    /** Of a protected Ethereum key's account (`key_alone`, `key_and_device`): EIP-712's request of the message its
     * signing device shows and signs, handed to it whole — a wallet builds no message of its own. */
    typed?: TypedRequest;
    /** Where a `Judge` was given: when the transaction's call would be carried out — `at_once`, by the transaction
     * itself; `after_delay`, only registered by it and carried out by an `execute` once the account's delay has
     * passed: what one signer of a person's account makes of a call that weakens the account or gives away what it
     * holds, where a quorum's is carried out at once (specs/49-kernel.md §6.4). */
    when?: "at_once" | "after_delay";
    /** Where a `Judge` was given and the network would refuse the transaction: the name of the first rule it breaks —
     * `not_allowed`, `signer`, `balance`, `nonce`, `expired`. Never beside `when`; neither, under a protocol version
     * the client does not run, or for an Ethereum key's transaction. */
    refused?: string;
}
/** A request to sign typed data (EIP-712), as `eth_signTypedData_v4` and a signing device's QR take it. */
export interface TypedRequest {
    types: Record<string, {
        name: string;
        type: string;
    }[]>;
    primaryType: string;
    domain: Record<string, unknown>;
    message: Record<string, unknown>;
}
/** The code a new phone shows of its own joining a protected Ethereum key's account
 * (specs/68-protected-key-accounts.md §8): the `addDevice` the account's key registered, in the new phone's words. */
export interface Joining {
    account: string;
    key: DeviceKey;
    kind: number;
    limit: Integer;
}
/** Such a code scanned by a phone of the account's that stands: the request that waits of it — its `id`, the clock it
 * is due at by itself, and the call a `confirm` of it carries —, or why it lets nothing in: `not_code`; `other_network`,
 * `other_account`; `nothing_waits`, where nothing in the record is this phone's joining. */
export type JoiningScanned = {
    joining: {
        id: Hex;
        effective: string;
        key: DeviceKey;
        kind: number;
        limit: string;
        to: string;
        data: Hex;
    };
    refused?: undefined;
} | {
    refused: "not_code" | "other_network" | "other_account" | "nothing_waits";
    joining?: undefined;
};
/** What a transaction is judged over before its signers are asked for it (`Light.message`): the sender's record and
 * the chain's clock's (the key `"clock"`), each as one read gave it — the read's `bytes`; null where the state holds
 * none —, the `records` of the keys `Light.judgeReads` names for the transaction's call, each with its `bytes` of the
 * same read, and the header that read was proven `under`, as the read showed it. All are written always: a record
 * left out is judged as nothing at its key — a token's leave was judged a transfer to an address of nothing, carried
 * out at once, where the network only registered it. The judgment is the kernel's own, of a newcomer to a home's
 * intake (specs/49-kernel.md §5.5, rules 11 and 13 to 18), over a state that holds those records and nothing else.
 * The clock is the state's, never the header's slot: it falls behind the slots by what the chain stood still
 * (specs/50-ordering.md §5.4), and a probation's end and a dispute's are counted by it. */
export interface Judge {
    account: Hex | null;
    clock: Hex | null;
    records: {
        key: KeyForm;
        bytes: Hex | null;
    }[];
    under: {
        height: number;
        version: number;
        slot: number;
        base_fee: Integer;
    };
}
/** An operation an account makes for itself: the `accounts` module's (specs/49-kernel.md §6.5, §6.6), the
 * messenger's activation's two (specs/56-activation.md §5.2), a guest's pass's purchase (specs/17-guests.md
 * §13.1) — its id, and the first 24 bytes of the node key of the relay that admits its guest —, the `names`
 * module's (specs/49-kernel.md §9), and the name issuer's (specs/55-issuers.md §5). */
export type Call = {
    add_device: {
        key: DeviceKey;
        kind: number;
        limit: Integer;
    };
} | {
    remove_device: {
        key: DeviceKey;
    };
} | {
    set_limit: {
        key: DeviceKey;
        limit: Integer;
    };
}
/** From protocol version 3 (specs/49-kernel.md §6.8, 6): what a device added by one signer pays a day at the most. */
 | {
    set_device_limit: {
        limit: Integer;
    };
}
/** From protocol version 11 (specs/49-kernel.md §6.9): the account's second protection turned on or off. On, any
 * signer's at once; off, a quorum's at once and one signer's after the account's long delay. */
 | {
    set_protected: {
        on: boolean;
    };
}
/** From protocol version 12 (specs/49-kernel.md §6.10): the anchor of the account's data named — its device
 * chain's first link and its newest, each by its id. A quorum's alone: one signer's is refused, never registered.
 * A way back's signer is `add_device` with `kind` 4, a quorum's alone too. */
 | {
    anchor_data: {
        root: Hex;
        head: Hex;
    };
}
/** From protocol version 17 (specs/68-protected-key-accounts.md §6.1): an Ethereum key's account's protection turned
 * on by the account's own `0x02` — `key` its first device, a phone (`kind` 0) or a browser (1), and `device_limit`
 * what a device on probation pays a day at the most. Turned off by `set_protected`. */
 | {
    protect: {
        key: DeviceKey;
        kind: number;
        device_limit: Integer;
    };
}
/** What the key of such an account registered, carried out at once on a standing device's word (§5.3): the call it
 * registered, whole. A new phone's is `Light.joiningScanned`'s to say. */
 | {
    confirm: {
        id: Hex;
        to: string;
        value: string;
        data?: Hex;
    };
} | {
    set_policy: {
        delay: Integer;
        dispute_timeout: Integer;
    };
} | {
    cancel: {
        id: Hex;
    };
} | {
    execute: {
        id: Hex;
        to: string;
        value: string;
        data?: Hex;
    };
} | {
    replace_root: {
        public_key: Hex;
        next_digest: Hex;
        signature: Hex;
    };
} | {
    close: {
        to: string;
    };
} | "activate" | {
    by_license: {
        license: Integer;
    };
}
/** A guest's pass bought: its id, the first 24 bytes of its relay's node key, and the contract it is bought of —
 * `GuestPassPriceView.contract`, a form of the pass's contract; any other address is refused. */
 | {
    buy_guest_pass: {
        id: Hex;
        relay: Hex;
        contract: string;
    };
}
/** A name offered by its owner (specs/49-kernel.md §9.5, protocol version 4): for `price` wei — "0", a gift —, to
 * `to` or, without it, to whoever takes it first, until the chain's clock is past `until`, in seconds. */
 | {
    offer_name: {
        name: string;
        price: string;
        to?: string;
        until: Integer;
    };
} | {
    retract_name: {
        name: string;
    };
}
/** From protocol version 9 (specs/49-kernel.md §9.7): the caller's names, one to sixty-four, each kept a year from the
 * call. */
 | {
    renew_names: {
        names: string[];
    };
}
/** From protocol version 10 (specs/49-kernel.md §9.8): a name passed to the caller declined — its offer gone, the
 * name its owner's as it was. */
 | {
    decline_name: {
        name: string;
    };
}
/** A name taken by the offer its owner `seller` made: the transaction's value pays its price. */
 | {
    take_name: {
        name: string;
        seller: string;
    };
}
/** The key that signs what stands under a name (specs/59-zones.md §3), an Ed25519 key's 32 bytes; zeros are
 * refused — a zone is cleared by `clear_zone`. */
 | {
    set_zone: {
        name: string;
        key: Hex;
    };
} | {
    clear_zone: {
        name: string;
    };
}
/** The app a name carries: its package's hash and its size in bytes. The form of the protocol versions before
 * the fifth, under which a package locks a deposit; a network of the fifth takes it for none. */
 | {
    set_app: {
        name: string;
        package: Hex;
        size: number;
    };
}
/** From protocol version 5 (specs/49-kernel.md §9.6): the app a name carries, its keeping paid for by the day —
 * its package's hash and its declared bytes, sixty-four bits wide (a string where a number would lose them). The
 * transaction's value, with what the name's record holds, pays the grace the app owes and buys whole days. A
 * network of a version before takes it for none: ask by the version a checked header names. */
 | {
    set_app_paid: {
        name: string;
        package: Hex;
        size: number | string;
    };
}
/** From protocol version 5: a name's app paid for longer by the transaction's value. Anyone's call. */
 | {
    fund_app: {
        name: string;
    };
}
/** From protocol version 7 (specs/62-shared-accounts.md §4): a shared account made at the caller's and `serial`'s
 * address — its members in any order and either written form, written ascending —, the transaction's value its
 * first SALT; a member's proposal, approval of the call it was shown (`call`, its hash), no or stop; anyone's
 * carrying out of a due proposal; and the account's own rules, the data of a proposal to the `accounts` module. */
 | {
    create_shared: {
        members: string[];
        threshold: number;
        delay: Integer;
        serial: number;
    };
} | {
    propose_shared: {
        account: string;
        to: string;
        value: string;
        data?: Hex;
        expires: Integer;
    };
} | {
    approve_shared: {
        account: string;
        id: Hex;
        call: Hex;
    };
} | {
    reject_shared: {
        account: string;
        id: Hex;
    };
} | {
    execute_shared: {
        account: string;
        id: Hex;
        to: string;
        value: string;
        data?: Hex;
    };
} | {
    set_shared: {
        members: string[];
        threshold: number;
        delay: Integer;
    };
} | {
    clear_app: {
        name: string;
    };
} | {
    release_name: {
        name: string;
    };
}
/** A name bought, bid for, settled or lapsed at the name issuer's contract (specs/55-issuers.md §5): `issuer` is
 * `NameSaleView.issuer`; any other address is refused. A bid's transaction carries the bid as its value, and a
 * purchase's the price — but where the issuer sells by a commitment (`NameSaleView.commits`; §5.6): there the price
 * is the value of `commit_name`, for `buyer`'s commitment to the name under `secret` — 32 bytes its host draws for
 * this purchase alone and keeps until the name is bought, for without them the price is lost —, and `buy_name` says
 * the name and the secret, with no value, once `NamePurchaseView.made.ripe`. A commitment is paid for no name the
 * issuer would not sell so: `name` says why (`auctioned`, `reserved`, `form`). `expire_name` clears a commitment
 * its buyer did not come for in its thirty days: by anyone, its price passed on. */
 | {
    buy_name: {
        name: string;
        issuer: string;
        secret?: Hex;
    };
} | {
    commit_name: {
        name: string;
        buyer: string;
        secret: Hex;
        issuer: string;
    };
} | {
    expire_name: {
        commitment: Hex;
        issuer: string;
    };
} | {
    bid_name: {
        name: string;
        issuer: string;
    };
} | {
    settle_name: {
        name: string;
        issuer: string;
    };
} | {
    lapse_name: {
        name: string;
        issuer: string;
    };
}
/** A leave (specs/52-contracts.md §11.2): `spender` may move up to `amount` of the caller's `asset` — a token, or
 * SALT at its module —, in the place of any leave it had. */
 | {
    approve: {
        asset: string;
        spender: string;
        amount: string;
    };
}
/** A token's own calls (specs/49-kernel.md §8.3): sent; and its authority's — more made up to its cap, the
 * authority handed on (to nobody, for good, without `to`), its cap lowered, its description named by its hash and
 * then fixed for good —, and a holding given back. */
 | {
    send_token: {
        token: string;
        to: string;
        amount: string;
    };
} | {
    mint_token: {
        token: string;
        amount: string;
    };
}
/** What a token holds of its own supply given out by its authority: one to sixty-four payouts. A token's first
 * supply is made into what the token holds, and reaches its holders so. */
 | {
    release_token: {
        token: string;
        payouts: {
            to: string;
            amount: string;
        }[];
    };
} | {
    set_token_authority: {
        token: string;
        to?: string;
    };
} | {
    lower_token_cap: {
        token: string;
        cap: string;
    };
} | {
    set_token_meta: {
        token: string;
        meta: Hex;
    };
} | {
    lock_token_meta: {
        token: string;
    };
} | {
    give_back_token: {
        token: string;
        amount: string;
    };
}
/** The exchange's calls (specs/60-bank.md §3.2–§3.4), each before `deadline` on the chain's clock, in seconds.
 * SALT by the transaction's value is the call's most of it exactly — `want` of its side, `amount_in`, `most_in` —,
 * and what is not used comes back; a token, or SALT without value, by the caller's leave for the exchange. */
 | {
    add_liquidity: {
        a: string;
        b: string;
        want_a: string;
        want_b: string;
        least_a: string;
        least_b: string;
        to: string;
        deadline: Integer;
    };
} | {
    remove_liquidity: {
        a: string;
        b: string;
        shares: string;
        least_a: string;
        least_b: string;
        to: string;
        deadline: Integer;
    };
} | {
    swap_in: {
        path: string[];
        amount_in: string;
        least_out: string;
        to: string;
        deadline: Integer;
    };
} | {
    swap_out: {
        path: string[];
        amount_out: string;
        most_in: string;
        to: string;
        deadline: Integer;
    };
}
/** A gift through the patrons' record (specs/55-issuers.md §6.2) to a fund that takes gifts — any other is
 * refused —: the transaction's value is the gift. */
 | {
    give: {
        fund: string;
    };
}
/** A token made at the token issuer (specs/55-issuers.md §6.1): `issuer` is `PatronView.issuer`, any other address
 * refused; `serial` the caller's choice of its address; its ticker of eight bytes at the most. The transaction's
 * value pays its price, and what is sent above it comes back. */
 | {
    create_token: {
        issuer: string;
        serial: number;
        ticker: string;
        name: string;
        decimals: number;
        initial: Integer;
        cap: Integer;
    };
};
/** A call as a transaction carries it: the address it is sent to, in both written forms, and its data. */
export interface CallData extends AddressForms {
    data: Hex;
}
/** A transaction made: its envelope, its hash, and its sender's account — where its homes are asked of. */
export interface Made {
    envelope: Hex;
    hash: Hex;
    sender: AddressForms;
}
/**
 * A transaction as its envelope's bytes say it: the hash a receipt is proven under, the account it is from — the one
 * a `0x53` names, or the one an Ethereum type's signature recovers —, whom it calls — none where it makes a
 * contract —, the wei it carries, its nonce, the last slot a block may take it in — none for an Ethereum type, whose
 * nonce alone ends it —, and its data. A `0x53`'s proof is not checked: it is its sender's once a receipt says it
 * applied.
 */
export interface Envelope {
    hash: Hex;
    sender: AddressForms;
    to: AddressForms | null;
    value: string;
    nonce: string;
    valid_until: number | null;
    data: Hex;
}
/** What an app is shown as (specs/54-apps.md §4.1): its names and descriptions by language code — `en` among the
 * names —, and its icon. */
export interface PackageFace {
    name: Record<string, string>;
    description?: Record<string, string>;
    /** The icon's bytes: an opaque PNG of 512 × 512. None: the app has no icon (its monogram). */
    icon?: Hex;
}
/** What an app is, as its publisher says it (specs/54-apps.md §4.1): the manifest's fields, with the icon's and the
 * bundle's bytes where the manifest names their hashes. */
export interface PackageWhole extends PackageFace {
    /** What runs: a sealed bundle — its ZIP's bytes in the one form the network keeps, the path it opens at, the
     * origins it may reach —, pages of a developer's own HTTPS origins, or a chat alone. */
    entry: {
        sealed: {
            bundle: Hex;
            start: string;
            connect?: string[];
        };
    } | {
        hosted: {
            url: string;
            origins?: string[];
        };
    } | "chat";
    /** The bits of 12-grains §6. */
    permissions?: number;
    /** The Ed25519 key that signs the app's documents, where it has any. */
    app_key?: Hex;
    /** The lowest bridge version the app needs; 1 where none is said. */
    min_host?: number;
}
/** The next package of an app with another face (specs/58-node-interface.md §10.4): `of`, the manifest of the
 * package its name carries now, as a read gave it; everything but the face is as `of` says it, and a blob it keeps —
 * a sealed app's bundle — is named as `of` names it, its bytes the bringer's to bring. */
export interface PackageNext extends PackageFace {
    of: Hex;
}
/** The form a package is made of: an app whole, or the next package of one with another face. */
export type PackageForm = PackageWhole | PackageNext;
/** A package made (`packageOf`): its hash, its manifest's bytes, the bytes a `setApp` declares for it at the least
 * — a decimal number —, its core's bytes, and the core's blobs in the order they are brought, each by the hash its
 * `PUT /_app/<name>/<package>/<hash>` names it by (64 hex digits, no `0x`). */
export interface Package {
    package: Hex;
    manifest: Hex;
    size: string;
    core: number;
    blobs: {
        kind: "manifest" | "icon" | "bundle";
        hash: string;
        size: number;
    }[];
}
/** A package as it was handed over (`readPackage`): its manifest's bytes and, of the blobs it names, those at hand. */
export interface PackageBytes {
    manifest: Hex;
    icon?: Hex;
    bundle?: Hex;
}
/** A document as whoever signs it says it (specs/54-apps.md §6): the app's name, a count above every count its key
 * signed of the kind, the slot it says nothing after — none where it names none —, the key that signs it, and what
 * it says by its kind: its server keys, each with its word (`Light.serverWord`), and its category; its access, the
 * members in any order; or, of a kind the client holds no form of (3 to 5), its maker's bytes. */
export interface DocumentForm {
    name: string;
    count: Integer;
    until?: Integer;
    app_key: Hex;
    said: {
        servers: {
            keys: {
                key: Hex;
                proof: Hex;
            }[];
            category: number;
        };
    } | {
        access: {
            public: boolean;
            members?: {
                account: string;
                roles: number;
            }[];
        };
    } | {
        body: {
            kind: number;
            body: Hex;
        };
    };
}
/** An app's next package as the server that proposes it says it (`Light.publishOfferMessage`; specs/12-grains.md
 * §10): the app's name, the package the name's record carries now, the next package's manifest (`Package.manifest`),
 * the server's key, and its host's clock in Unix ms, which the offer's 30 minutes are counted from. */
export interface PublishOfferForm {
    name: string;
    over: Hex;
    manifest: Hex;
    key: Hex;
    created_at: Integer;
}
/** An offer made (`Light.publishOfferSigned`): its bytes; its text, which a card of the app's console carries
 * (22-grain-chats §11); the link a wallet scans — that text behind its prefix, at most 2 048 characters, what a QR
 * code carries, and `null` where the offer says more than a code holds: such a version is proposed in the console
 * alone —; the package it proposes; and when it ends, in Unix ms. */
export interface PublishOfferMade {
    offer: Hex;
    text: string;
    link: string | null;
    package: Hex;
    expires_at: string;
}
/** A license's kind as a view says it (specs/49-kernel.md §10.5): a full node's, with what its record holds for its
 * holder and how many mining licenses it admits; or a mining license, with the full node's license it was bought
 * from — "0": of none — and whether that one admits it. */
export type LicenseKindView = {
    kind: "full";
    due: string;
    admitted: number;
} | {
    kind: "mining";
    from: string;
    admitted: boolean;
};
/** A computer a license's key set names (specs/47-computers.md §16.5): its node key, the fingerprint people tell
 * computers apart by, and the epoch the set is in force from. */
export interface LicenseComputerView {
    key: Hex;
    fingerprint: string;
    from: string;
}
/** A license's move to another holder (specs/49-kernel.md §10.3): who takes it, `0x` and 40 digits, and the chain's
 * clock, in seconds since the genesis, from which they may. */
export interface LicenseMoveView {
    to: Hex;
    settles: string;
}
/** A license's part of the ordering (specs/50-ordering.md §15.1), as its record holds it whichever form the record
 * is of: its key sets, the keys it has marked, whom its unit may count for — now, and what an epoch began with —, the
 * runs `[from, member]` of whom its unit counted for (`"0"`: no one), the epoch it was renewed for, its last list,
 * its rest and its streak, its penalty, the height an incident ended at and the list it last stood for. A number of
 * sixty-four bits is decimal digits. */
export interface LicenseOrderingView {
    keys: {
        node: Hex;
        draw: Hex | null;
        committee: Hex | null;
        from: string;
    }[];
    marked: number;
    backing: {
        now: string[];
        before: [string, string[]] | null;
    };
    counts: [string, string][];
    renewed_for: string;
    last_member: string | null;
    rest_until: string;
    streak: number;
    penalty: {
        Excluded: {
            from: string;
            until: string;
        };
    } | {
        Revoked: {
            from: string;
        };
    } | null;
    incident_end: string | null;
    stood: string;
}
/** A license as the chain holds it (the key `license_held`; specs/49-kernel.md §10.5), whichever form its record is
 * of: its holder, its slot of issue, its kind, the computer it runs on — `node`, the one its key set in force names
 * for the epoch of the height after the header the read stands under, and `next`, the one a set not in force yet
 * names; `null` where no set is —, a move to another holder under way (`null` where none is) and its part of the
 * ordering: what a host shows of a license, never the record's own view (the key `license`), whose parts each of
 * its forms puts in another place. */
export interface LicenseHeldView {
    license: string;
    holder: {
        address: string;
        hex: Hex;
    };
    issued: string;
    kind: LicenseKindView;
    node: LicenseComputerView | null;
    next: LicenseComputerView | null;
    moving: LicenseMoveView | null;
    ordering: LicenseOrderingView;
}
/** The license a node key is marked by (the key `node_mark`; specs/50-ordering.md §4.3): the one license that key
 * may ever serve. A view's record is `null` where no license ever named the key. */
export interface NodeMarkView {
    license: string;
}
/** How a computer's node key stands to a license (the key `license_node`; specs/47-computers.md §16.2), for `epoch`
 * — the epoch of the height after the header the read stands under, the one a node reads its own license for:
 * `serves`, the license's key set in force names the key; `named`, a set not in force yet does, from the epoch
 * `from`; `free`, none does and a `setKeys` of the license's holder may — `elsewhere` where the set in force names
 * another computer's key —; `taken`, the key is the license `by`'s for good; `marks_full`, the license has marked as
 * many keys as one may in its life. */
export interface LicenseNodeView {
    license: string;
    holder: {
        address: string;
        hex: Hex;
    };
    kind: LicenseKindView;
    epoch: string;
    stands: {
        stands: "serves";
    } | {
        stands: "named";
        from: string;
    } | {
        stands: "free";
        elsewhere: boolean;
    } | {
        stands: "taken";
        by: string;
    } | {
        stands: "marks_full";
    };
}
/** The code a wallet shows for a license, which its person types on the computer (`Light.computerCode`;
 * specs/47-computers.md §16.1): the license, the session the client chose for this showing — handed back with the
 * computer's code, `Light.computerAnswer` — and the digits as they are shown, in groups of three. */
export interface ComputerCode {
    license: string;
    session: number;
    digits: string;
}
/** A computer's code as the client judges it (`Light.computerAnswer`; specs/47-computers.md §16.3): what the call
 * `set_license_keys` carries — the license, the node key, its proof, and the epoch the key set is named from, with
 * how many heights from the client's newest header that epoch begins, each `null` before the client's first sync —
 * with the computer's name, its system and the fingerprint people tell computers apart by, or the first reason it
 * is refused. */
export type ComputerAnswerRead = {
    answer: {
        license: string;
        name: string;
        system: string;
        node_key: Hex;
        fingerprint: string;
        proof: Hex;
        from: string | null;
        heights: string | null;
    };
} | {
    refused: string;
};
/** A name as a wallet's reads left it, for an offer's judgement (`Light.publishOffered`): its owner, in either
 * written form, and the package its record carries, by a proven read (`name_held`); the key that package's manifest
 * names for the app's documents and the server keys its document names, by a read of the app (the task `app`).
 * `package` and `app_key` are written always: `null` where the name carries no app, and where its manifest names no
 * key. */
export interface PublishRecord {
    owner: string;
    package: Hex | null;
    app_key: Hex | null;
    servers: Hex[];
}
/** What an offer is to a wallet, from the chain's record of its name, in the order they are asked (specs/12-grains.md
 * §10): `no_app`, nobody holds the name or it carries no app; `another_account`; `published`, the record carries
 * this package already; `moved`, it carries another than the offer was made over; `unpaired`, the app names no such
 * server key; `other_key`, the manifest does not carry on the key that signs the app's documents; `next`, the one
 * verdict a wallet signs for. */
export type PublishVerdict = "no_app" | "another_account" | "published" | "moved" | "unpaired" | "other_key" | "next";
/** An offer as a wallet takes it (`Light.publishOffered`): the app's name, the package it replaces and the one it
 * proposes, the server's key and its fingerprint, its life in Unix ms, and the next package's manifest as every
 * keeper reads it; with a judgement asked, what it is to that wallet and whether it signs — `null` and `false` where
 * none was. */
export interface PublishOffered {
    name: string;
    over: Hex;
    package: Hex;
    key: Hex;
    fingerprint: string;
    created_at: string;
    expires_at: string;
    manifest: ManifestView;
    verdict: PublishVerdict | null;
    signs: boolean;
}
/** What a card of an app's console carries, read by its form alone (`Light.publishCard`; specs/22-grain-chats.md
 * §11): as an offer taken, but with nothing held of what it is worth — its network, the clock, its signature —, its
 * `manifest` `null` where that is none a keeper reads, and then no verdict either. */
export type PublishCard = Omit<PublishOffered, "manifest"> & {
    manifest: ManifestView | null;
};
/** A member's proof as the client read it (`Light.memberProof`; specs/24-app-studio.md §2a): the account it is of,
 * its end in Unix ms, and what is left to judge — the account and the key as the task `signer` takes them, `ethereum`
 * where the account's own key signed in its signing device —; or the rule that refuses it, with nothing of the
 * account. */
export type MemberProofRead = {
    account: AddressForms;
    expires_at: string;
    judge: {
        account: string;
        key: DeviceKey | "ethereum";
    };
} | {
    refused: "mismatch" | "expired" | "signature";
};
/** An address in both written forms: the network's own, and EIP-55's for Ethereum's tools. */
export interface AddressForms {
    address: string;
    hex: string;
}
/** The chain's own accounts, as `ownOf` answers them: every module and every fund by the kernel's name of it. */
export interface OwnAccounts {
    modules: {
        module: string;
        address: AddressForms;
    }[];
    funds: {
        fund: string;
        address: AddressForms;
    }[];
}
/** The node's own forms (specs/58-node-interface.md §4, §5), as it answers them. */
export declare namespace NodeForms {
    interface Status {
        genesis: Hex;
        lowest: number | null;
        headers_from: number | null;
        passages_from: number | null;
        snapshot: number | null;
        height: number;
        hash: Hex;
        provable: {
            from: number;
            to: number;
        } | null;
        license: number | null;
        /** The newest final block's time, in milliseconds since the chain began. */
        time: number;
        /** When the chain began, in milliseconds since 1970: the genesis's, which a block's time, a slot and the
         * chain's clock count from. No field from a node of a release before it. */
        genesis_time?: number;
        root: Hex;
        /**
         * The protocol version the node's next height is of, and the next one its release schedules with the epoch it
         * begins at (specs/49-kernel.md §14): a node's word, by which a client says that a release is to be updated and
         * no more — the version that runs is the one a header held by proof names. No `protocol` from a node of a release
         * before it; no `ahead` where the node's release schedules none.
         */
        protocol?: number;
        ahead?: {
            version: number;
            epoch: number;
        };
        /** The epoch the newest final block is in, and the heights an epoch has. No field from a node of a release
         * before it. */
        epoch?: {
            number: number;
            heights: number;
        };
        stopped: boolean;
        waiting: number;
        checked: number;
        reused: number;
        late_held: number;
        applied: number;
        signing_from: number | null;
        members: number[];
        network: Record<string, number>;
        /**
         * The chain's history as a full node holds and brings it (specs/51-execution.md §15.6): the height it begins at,
         * the epoch it is bringing with the height it has reached, why it brings none (`nothing`, `no_peer`,
         * `no_holder`, `no_room`, `window`, `busy`), the segments of it marked as not read whole, and the bytes its disk
         * has left. A node's word, for its operator; no field from a node that keeps no history, or of a release before
         * it.
         */
        history?: {
            from: number | null;
            bringing: {
                epoch: number;
                height: number;
            } | null;
            waits: string | null;
            /** The segments of its history marked as not read whole, which it brings again; none from a release before. */
            damaged?: number;
            /** What failed at its last turn, in its release's own words, where one did. */
            fails: string | null;
            room: number | null;
        };
    }
    interface HeaderItem {
        header: Hex;
        certificate: Hex;
    }
    interface Records {
        height: number;
        hash: Hex;
        /** The header of `height`, which the records are proven under, with its certificate: a read is one request. */
        under: HeaderItem;
        records: {
            record: Hex | null;
            proof: unknown;
        }[];
    }
    /** `under`: the header of `height + 1`, whose receipts the path is proven under, with its certificate; `at`: the
     *  header of `height` itself, the parent `under` names, whose base fee is the price the block's gas was paid at. */
    interface Applied {
        height: number;
        receipt: Hex;
        path: {
            index: number;
            count: number;
            path: Hex[];
        };
        under: HeaderItem;
        at: Hex;
    }
    type Found = {
        applied: Applied;
    } | {
        final: {
            height: number;
        };
    } | {
        left_out: {
            height: number;
            reason: string;
        };
    } | {
        waiting: true;
    };
}
/** The phrase as a host hands it to make a link (specs/63-data-protection.md §6.6): its network's master input of
 * the phrase's seed, 64 bytes, and the account's number on the phrase. */
export interface DataPhrase {
    seed: Hex;
    account: number;
}
/** A device secret as its device keeps it, under its owner's body: its generation and its 32 bytes. */
export interface DataSecret {
    generation: number;
    secret: Hex;
}
/** The link that begins (`dataBegin`): the account's first where `held` is none, else its devices begun anew after
 * the head of the hold `held`; its one member the device of `member` — the key it is in the account's record by,
 * its chip's P-256 word key, and its own secret, of which its other two keys are made. */
/** A device made a member: the key it is in the account's record by, its chip's word key, and its own secret. */
export interface DataNewMember {
    device: DeviceKey;
    word: Hex;
    secret: Hex;
}
export interface DataBeginForm {
    account: string;
    prefix: string;
    member: DataNewMember;
    phrase: DataPhrase;
    level: "protected" | "strict";
    wait?: number;
    held?: Hex | null;
}
/** A link to sign: its bytes, its id, and the message its words sign, which a phone's chip signs by its own
 * SHA-256 — and, of a link that begins, the device secret it makes, which its device keeps from then. */
export interface DataBegun {
    link: Hex;
    id: Hex;
    message: Hex;
    secret: DataSecret;
}
/** What one device holds to give a link's words by (`dataWords`), against the head of the hold `held` — none of an
 * account's first: the phrase, the device secret, and its member's own secret with its chip's word key and the
 * chip's signature of the link's message. */
export interface DataWordsForm {
    link: Hex;
    held?: Hex | null;
    phrase?: DataPhrase;
    secret?: DataSecret;
    member?: {
        secret: Hex;
        word: Hex;
        chip: Hex;
    };
}
/** The words a device gave, each of the kind and at the place the form asks; or what it holds that no key of the
 * two links names. */
export type DataWords = {
    words: Hex[];
} | {
    not_given: "phrase" | "secret" | "member" | "chip";
};
/** A link signed (`dataLink`): the signed link and its id, or the rule of specs/63-data-protection.md §6.2 it
 * breaks first. */
export type DataSigned = {
    signed: Hex;
    id: Hex;
} | {
    refused: string;
};
/** A phone's own keys in a pairing (specs/63-data-protection.md §7.1): its chip's word key, its own secret, and —
 * of `pairWord` — the chip's signature of the pairing's message. */
export interface PairOwn {
    word: Hex;
    secret: Hex;
    chip?: Hex;
}
/** An address under `.salt` (specs/67-sites.md §3), and what stands there or why nothing can. */
export type SiteAddress = {
    host: string;
    /** The address as a browser's pages have it. */
    url: string;
    /** The address as people are shown it: `vanya.salt/shop`. */
    written: string;
} & ({
    name: string;
    /** What follows the host as it was written: a path, a query, a fragment, or nothing. */
    tail: string;
    /** Of an address under a name, `label.name.salt`: the name's zone says where it leads, and no page runs at it. */
    label?: string;
    why?: undefined;
}
/** Nobody's address: two labels before a name, a label that is no name, or a port, a user or a password in it. */
 | {
    why: "zone" | "name" | "authority";
    name?: undefined;
});
/** The mark that makes a bundle a site's (§4): the page for an address that names no file, or null for its reader's
 * own words. */
export interface SiteMark {
    missing: string | null;
}
/** A file a site's path may be answered with (§5), and where the address goes on to with it: a folder's page, whose
 * links count from its `/`. */
export interface SitePage {
    file: string;
    settled: string | null;
}
/** What a path of a site is answered with (§5), said ahead of the asking; `folder` where the address goes on to the path
 * with a `/` after it, before its query. */
export interface SiteAnswer {
    file: string;
    folder: boolean;
}
/** Who may show a sealed app's pages in a frame of theirs (specs/67-sites.md §5, §9): null of an app that is no site;
 * `"none"`, nobody, of a site in a view of its own; or the page of the origin `by`, which shows the site at the origin
 * `at` of its own, where a worker answers the bundle's `files`. */
export type SiteFrame = null | "none" | {
    by: string;
    at: string;
    files: readonly string[];
};
/** An entry of a bundle's directory (specs/12-grains.md §8): how its bytes are kept — 0 as they are, 8 deflated —, what
 * they come to with their CRC-32, and where in the bundle they begin. */
export interface BundleEntry {
    name: string;
    folder: boolean;
    method: 0 | 8;
    crc: number;
    packed: number;
    unpacked: number;
    at: number;
}
/** The phone's code to show, and the one-time key's seed it keeps for the pairing's life alone. */
export interface PairCoded {
    code: string;
    one_time: Hex;
}
/** What the phone carries after its code: the member's `Scanned` as it came, the hold of the chain it read, its
 * phrase and its keys — and, of `pairOpen`, the hold it paired at and the member's `Secret`. */
export interface PairPhoneForm {
    code: string;
    one_time: Hex;
    scanned: string;
    held: Hex;
    phrase: DataPhrase;
    own: PairOwn;
    at?: Hex;
    secret?: string;
}
/** What the member carries after its scan: its own `Scanned`, the phone's `Keys`, its hold and its phrase — and,
 * of `pairJudge`, the phone's `Word`; of `pairSecret`, the hold it paired at and its device secret. */
export interface PairMemberForm {
    code: string;
    scanned: string;
    keys: string;
    held: Hex;
    phrase: DataPhrase;
    word?: string;
    at?: Hex;
    secret?: DataSecret;
}
/** A step of a pairing refused, by the judgment's own name — or `message`, a payload that is no message of the
 * step's kind under the code. */
export type PairRefused = {
    refused: string;
};
/** The head of a hold as it stands (`dataHead`). */
export interface DataHead {
    number: number;
    generation: number;
    level: "protected" | "strict" | "ended";
    wait: number;
    ended: boolean;
    /** `handovers`: the vault keys of the hand-overs made to the member, asked `since`. */
    members: {
        device: DeviceKey;
        word: Hex;
        handovers?: Hex[];
    }[];
    admitted: DeviceKey[];
    /** Asked `led_by`: whether that secret is the one in force at the head. */
    led?: boolean;
}
/** A hand-over of a device secret to one member, by its word key: the vault item its host writes. */
export interface DataHandover {
    word: Hex;
    key: Hex;
    sealed: Hex;
}
/** One change of a chain's devices or keys (specs/63-data-protection.md §11), made the next link by `dataNext`. */
export type DataChange = {
    remove: {
        words: Hex[];
        phrase?: DataPhrase;
    };
}
/** A new device secret with nobody gone from the chain: after a way back taken out of the account's record (§8.3). */
 | {
    renew: Record<string, never>;
} | {
    admit: {
        devices: DeviceKey[];
    };
} | {
    let_go: {
        devices: DeviceKey[];
    };
} | {
    phrase: {
        phrase: DataPhrase;
    };
} | {
    level: {
        level: "protected" | "strict";
        wait?: number;
    };
} | {
    end: Record<string, never>;
}
/** A phone come back by a way back (§8.4): itself a member, the phones gone removed by their word keys. */
 | {
    come_back: {
        member: DataNewMember;
        remove?: Hex[];
    };
};
/** The next link by a change: its bytes, id and message — and, where the change asks a new secret, that secret
 * and, on Protected, its hand-over to every other member, each the vault item its host writes. */
export type DataNext = {
    link: Hex;
    id: Hex;
    message: Hex;
    secret?: DataSecret;
    handovers?: DataHandover[];
} | {
    refused: string;
};
/** The thing a way back is (specs/63-data-protection.md §8.5), handed again to each request that needs its secret:
 * a hardware key's answer with its credential's id, a signing device's signature, a sheet's words, or a new sheet
 * made by the module; or a password with what it is stretched beside — the account's phrase, or the signature of the
 * device that holds its key —, and one being chosen, the module's (`wayBackPasswordMade`) or its person's own: refused
 * by its reason where it is among those a guesser tries first. */
export type WayBackThing = {
    password: {
        password: string;
        beside: PasswordBeside;
    };
} | {
    new_password: {
        password: string;
        beside: PasswordBeside;
    };
} | {
    hardware_key: {
        answer: Hex;
        credential?: Hex;
    };
} | {
    signing_device: {
        signature: Hex;
    };
} | {
    sheet: {
        words: string;
    };
} | {
    new_sheet: Record<string, never>;
};
/** The factor an account has already, which a password of its is stretched beside (specs/63-data-protection.md §8.1):
 * nobody without it can try a guess. */
export type PasswordBeside = {
    phrase: DataPhrase;
} | {
    signing_device: Hex;
};
/** One key epoch's keys of an account (specs/63-data-protection.md §5.1). */
export interface DataRing {
    epoch: number;
    messaging_secret: Hex;
    vault_key: Hex;
}
/** A protected account's data keys (§5.1), as the module answers and takes them. */
export interface DataKeys {
    contact_key: Hex;
    grain_secret: Hex;
    app_data_secret: Hex;
    rings: DataRing[];
}
/** A slot of a pairing's (09-relay §10.3): the relay that holds it, by its node key, and the slot — where the other side's
 * messages are delivered. Public, as a slot is. */
export interface PairSlot {
    relay: Hex;
    sid: Hex;
}
/** A file's pin of a key's account as a host gives it (`Light.filePinMessage`; specs/58-node-interface.md §10.4): the
 * key (its 32 bytes), the file's id as relays write it, its sealed size and data root (`Light.fileRoot`), when it is
 * written (Unix ms), the days it counts past the chain's day — which the module reads of `clock`, the state's clock
 * record as a read gave it; 0 drops the pin —, and the host's clock. */
export interface FilePinForm {
    key: Hex;
    id: string;
    size: number;
    data_root: Hex;
    version: number;
    days: number;
    clock: Hex;
    now: number;
}
/** What a file's pin is of, and what its key signs (`filePinMessage`). */
export interface FilePinAsked {
    account: Hex;
    blob: Hex;
    /** The last day of the chain's it counts in; 0 for a drop. */
    until: number;
    message: Hex;
}
/** A file's pin made and signed (`filePinSigned`): as `file_keep` and `pin_put` carry it. */
export interface FilePinMade {
    account: Hex;
    blob: Hex;
    until: number;
    pin: string;
}

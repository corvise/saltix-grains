# Relays: what an app's server says to them

> Reflects Saltix 09-relay §1.1–§1.3, §2, §3, §5, §6, §10.1, §10.3, §10.5, §10.5.2 and §10.7 (version 2, with the
> changes of 2026-10-15 to 2026-10-19), 10-storage §4 and 11-access §2–§5 (approved 2026-10-05), as of corvise/saltix
> `7d3744c5` (2026-10-19); the pool vocabulary (a channel with a pool's exchange) as of corvise/saltix `e6448704`
> (2026-10-22); finding relays without a public list from 41-transport §18 (the owner's rule of 2026-11-04, as two
> reviews of the same day revised it; its vectors `vectors/relay-tickets-v1.json`); an app's chat at the relays of the
> Salarium chain from 09-relay §13.4 (*An app's chat*, 2026-12-03; its vectors `vectors/app-chat-gate-v1.json`), as of
> corvise/saltix `e1a1806bb`; a file kept past its relay's days by its uploader's own pin from 26-archive §5 and
> 58-node-interface §10.4 (`file_keep`, `pin_put`; its vectors `vectors/relay-pins-v1.json`), as of corvise/saltix
> `b820f8f32`; what an account is shown by (a profile's version 3) from 09-relay §1.5, as of corvise/saltix `b95d12845`
> (2026-12-24). Only the client side an app's server, a Connect page or a program with an account of its own uses.

Relays carry messages between clients: Saltix wallets, grains' servers, Connect pages. Clients encrypt the content themselves; a relay cannot read it. Any relay is an entry point: a client connects to one,
and relays pass frames to each other and keep mailboxes for addresses that are offline.

The SDK: `RelayClient` (`@saltix/grain-server`) is a server's whole connection (register, asking to serve its app,
keys, frames, acks, files, numbers, reconnecting to another relay), `ChatServer` uses it, and `@saltix/connect` opens
link slots. The vectors: `vectors/relay-v1.json` (records, bindings, acks, the link code and payload) and
`vectors/app-chat-gate-v1.json` (an app's chat).

## Finding relays: relay tickets

The SDK carries no list of relays — none in its code, docs or templates —, and relays are found when it runs
(41-transport §18): a list anyone can read lets a censor block every relay.

**On the Salarium chain**, the release's network, what finds them is the chain's own client, which the SDK hosts
(`reachChain`), and nothing else. It starts from the relays a person gave — a pinned line (`--relay
wss://host:port/#<pin>`, `SALTIX_RELAYS`), or an access code, a relay's ticket handed over by somebody who reaches the
network (`--relay SALARIUM-RELAY:…`; Saltix shows one in its network settings) —, else from the release's entry
points: a few relays, obfuscated beside its other pins, never a list in the clear, in an order drawn anew at each
start. Beyond the entry points it looks for more: relays' own signed words, each checked by the client and never taken
on the word of the relay that handed it out, kept with what the client holds between runs (a project's
`.grain/chain.json`) at the endpoints that name a public address. Where no entry point answers it reads through a
found relay, the entry points its witnesses through that relay's pipes. Which relays are asked, how one relay under
several names counts once and how often a look is made are the client's rules (41-transport §18.5), the same code
every app of the chain runs. One given that cannot be a relay stops the command or the server at once (exit 78, with
the reason; a ticket is never told back). When no relay answers, the error says so in words, each relay by its
fingerprint and never by its address; where the relays answer for another network, it says to update the SDK.

**The steps below are the network's before** — a registry's, whose relays handed out tickets of version 1 through
`relay_tickets`. The SDK walked them itself until 2026-12-25 (`RelayFinder`, retired:
[agents/sdk.md](../agents/sdk.md)); no relay of the chain writes such a ticket, and the SDK finds nothing this way
now. It still reads a ticket of version 1 where a registry's own node names its relays by them (`relaysOfNode`, a
development registry's among them). A client of that network:

1. **Starts from what it has**, each endpoint once by its URL and pin (one URL under two pins is two relays, neither
   pin replacing the other): tickets or endpoints given by a person (checked when given; a ticket past its life is
   left out with a warning), its cache of relays that answered (at most 16, fastest first), then its release's entry
   points (a few, obfuscated: the last resort, never a list in the clear, always tried).
2. **Probes them**, 16 at a time: `node_status` through each one's `POST /rpc` under its pin (or a public CA's
   certificate), each request given up — its socket destroyed — at 5 seconds; keeps those that answer for the client's
   network with a genesis of 64 lower-case hex digits that begins as the app key's does, fastest first; goes on once three
   relays answered, never waiting for the slowest, and gives up the probes still under way when it is done. **A relay is
   one relay whatever its names**: its ticket's node key, or its host and port, count it once.
3. **Asks two relays that are not one** `relay_tickets {key}` (when an anchor answered too: a relay the person gave, or
   an entry point), with a fresh one-time X25519 key: the answer is `{sealed}`, its plaintext `{period, self, tickets}` —
   at most five relays chosen for the requester's network bucket (its IPv4 /16, or IPv6 /32; an IPv6 address carrying
   an IPv4 one counts as that address) and the week, under a key that takes the hash of the week's first final beacon
   block, the same five from every relay, changed within the week only where a chosen relay departs, so asking more
   relays, or again, from one place learns nothing more. Sealed: X25519 with the answer's one-time key `E` (its first 32
   bytes), `BLAKE3 derive_key("Salarium relay tickets seal v1", S ‖ E ‖ R)`, XChaCha20-Poly1305 with 24 zero bytes of nonce
   and the genesis that relay answered as associated data. It reads the relay's own ticket and five more, no further.
4. **Checks every ticket** (below) and refuses one naming a host and port twice, keeps the endpoints that name a public
   address (none on a private, loopback, link-local, shared, documentation or multicast address; a name only where every
   address it is found at is public, dialed at the first of them), and **uses a ticket only once an anchor other than the
   one relay that handed it out confirms its license**: `license_list {node_key}` at a relay the person gave or an entry
   point says the key holds an active license — never a cached or found relay. A ticket no anchor could check, or
   without a license, is dropped; with no anchor answering, nothing handed out is used. A relay it already has takes a
   ticket's form only from its own ticket (handed out as `self` over its own pinned connection) or a newer one of its
   key, never from another key's ticket naming its URL and pin. Then it probes the new relays, keeps what answers and
   caches it. Again when every relay used stops answering (at most once a minute; a look that found
   none is not repeated within the minute) and every hour.
5. **Adopts the network's genesis** only where two relays that are not one agree on it, one of them an anchor: a server
   signs under it, never under the first relay's `node_status`, and does not start without it.

**A ticket** is a relay's own signed record with the network it serves: `SALARIUM-RELAY:` and RFC 4648 base32 (upper case,
no padding) of `version (1) ‖ the network's genesis hash's first 8 bytes ‖ the record's version (2 or 3) ‖ the record as
nodes gossip it` (its Borsh body — `node_key`, `peer_id`, `endpoints [{url, cert_sha256?}]`, `issued_at`, and version
3's `store` and `country` — then the node key's 64-byte signature over `derive("Salarium relay record v2"/"v3", body)`).
It lives 30 days from `issued_at`. A reader trims Rust's whitespace (not U+FEFF) and compares ASCII letters only (`ſ` is
no S, `ı` no I), then refuses, in this order, the first that fails: `prefix`, `encoding` (not base32, over 1 152 bytes),
`version`, `network` (another genesis, when known), `record` (not the version named, or bytes left over), `bounds` (a
peer id of 1–64 bytes, at most 4 endpoints each `wss://` and at most 200 bytes, a country of two capitals),
`signature`, `future` (more than 10 minutes ahead: check the computer's clock), `expired`, `unreachable` (no endpoint).
The relay that hands a ticket out chooses which, and cannot forge or change another relay's; but it can sign records of
keys it holds without a license, which is why a second relay confirms each ticket's license. The SDK: `readTicket`,
`ticketProblem` (`@saltix/grain-server`).

**The genesis a command is held to.** `grain pair` holds the `--genesis` of the command from the app's page to the
genesis of the network that answers: where they differ it stops and says so — the release of the SDK, or the Saltix
the command came from, is behind the network; a test network begins again under a new genesis, with new relays — and
what to update. Never put a relay's address in an app.

## Relay records and certificate pinning

- **Where relays are.** A client finds a few when it runs, as relay tickets ([Finding
  relays](#finding-relays-relay-tickets)). `relay_list` ([wallet interface](wallet-interface.md#methods)) still gives
  every relay a node checked (`key`, `peer`, `endpoints` `[{url, cert_sha256}]`, `issued_at`, `version`; no endpoints:
  not reachable) at the relays' gateways until Saltix for Android moves to tickets, then leaves them; the SDK never asks
  it.
- **Choosing.** Connect to the fastest of a random sample of up to five; when the connection drops, register at the
  next within seconds. Nothing is lost by switching: an address's mailbox does not live on the relay it came in by.
- **TLS without a domain.** An endpoint is `wss://host:port/` with `cert_sha256`, the SHA-256 of the relay's
  self-signed DER certificate. A client accepts the connection exactly when the certificate's SHA-256 equals
  `cert_sha256`: names and certificate authorities are not checked. An endpoint without a fingerprint has a public
  CA's certificate. The SDK writes an endpoint as `wss://host:port/#<sha256 hex>` (`--relay`).
- **An endpoint's URL is a base** (41-transport §18.13): every route of a relay — `/rpc`, `/_tickets`, `/_file/…`,
  `/_blob/…`, `/_app/…`, `/_pipe` — stands under the endpoint's own path. The path is `/` at a relay's own port, and at
  its second entry, for networks that let out the web's ports alone, one only the relay's record says: past it the entry
  answers `404`. The path is a secret of whoever holds the record, so no log line and no error carries an endpoint's
  URL past its host and port.
- **Browsers cannot pin** a certificate: a web page reaches relays through a WebSocket path of its own site that pins
  them ([docs/connect.md](../connect.md)), and their files through its own relay's fetch-through (below).

## The connection

WebSocket; every frame is a JSON object with a `type`. Binary values are base64url (the relay takes it with or without
padding); addresses are Bech32m of the relay's network. The relay speaks first:

```text
hello {nonce, sts, relay, network, prices}
  nonce:   16 random bytes of this connection: an address record must name it
  sts:     the relay's clock, Unix ms
  relay:   its node key
  network: "mainnet", "testnet" or "devnet"
  prices:  {frame, file_mib, turn_kib}: µWORK on the paid lane, decimal strings
```

The relay may also send frames nobody asked for (such as `account {…}` when a registered address's account changes on
chain): a client ignores frame types it does not know.

**Presence and silence.** A connection registers visible (`register {record}`) or invisible (`register {record,
invisible: true}`), and switches with `presence {invisible}` (no answer). A visible connection counts as online in
`status` (below); the relay pings it after 45 seconds of silence (no frame, ping or pong) and closes it after 90. An
invisible one is never pinged and is closed after 10 minutes of silence. A server registers visible and lets its
WebSocket library answer pings: that is how Saltix tells its program runs.

## Registering an address

A server registers its own address (the personal address of its server key) with a record it signs itself:

```text
KeyBinding {                     the account's messaging key; only the account key signs it
  account_key:   [u8; 32]        the address is this key's personal address
  messaging_key: [u8; 32]        X25519 public key for messages
  key_epoch:     u32             0 for a server
  devices_after: u64             Unix ms; device certificates issued before it no longer count
  issued_at:     u64             Unix ms
  signature:     [u8; 64]        by account_key over derive("Salarium messaging key v1", Borsh(the fields above))
}
AddressRecord {                  where an address is now
  key:       KeyBinding
  relay:     [u8; 32]            the node key of the relay it registers at (hello.relay)
  issued_at: u64                 Unix ms, the client's clock
  nonce:     [u8; 16]            hello.nonce of this connection
  device:    Option<DeviceCert>  none for a server: it signs with the account key itself
  signature: [u8; 64]            by device.device_key, or the account key without one, over
                                 derive("Salarium address record v1", Borsh(the fields above))
}
DeviceCert { device_key: [u8; 32], kind: u8 (0 phone, 1 browser), issued_at: u64, expires_at: u64, signature: [u8; 64] }
  by the account key over derive("Salarium device certificate v1", Borsh((account_key, device_key, kind, issued_at, expires_at)))
```

A record is valid when the binding's key is valid and its signature verifies; `key.issued_at` and `issued_at` are at
most 10 minutes ahead (and a relay takes a record only when `issued_at` is within 10 minutes of its `hello.sts`, either
way); a device certificate, if any, is valid (its signature, unexpired, issued at most 10 minutes
ahead, at most 400 days long, issued at or after `devices_after`); and the record's signature verifies. Of two records
of one address the newer binding wins, then the newer record.

```text
register {record, invisible?}   record: base64url Borsh(AddressRecord)
  → registered {pubkey, keyEpoch, turn, profile}
  → error {message: "auth_failed", detail, keyEpoch?, keyIssuedAt?, issuedAt?, binding?}
```

`detail` `"stale"` means the relays know a newer binding of the address, or a newer record of this signer
(`keyIssuedAt`, `issuedAt` and `binding` say which): a server signs a new binding and a new record dated after both,
and registers (so a server whose clock is behind still registers). A date a relay gives — its `hello.sts`, a
`keyIssuedAt` — is that relay's word: a client keeps to it only where the relay it registers at would take it, at most
10 minutes past that relay's own `hello.sts`, and else signs by that relay's time, or one relay with a wrong clock
would leave its records refused by all the others. `"revoked"` means the known binding revokes the
record's device. A connection registers one address (`already_registered` for another); frames that need an address
(`message`, `get_key`, `file_new`, …) before it get `not_registered`. After registering, the relay hands the connection the frames its mailbox kept.

A grain's server derives its messaging secret from its key, `derive("Salarium grain server messaging key v1", the
Ed25519 secret)`, so it keeps one messaging key across restarts and SDKs ([grains §5.5](grains.md#55-notifications)).
Wallets register their users' grain aliases on their own connections (`register_alias {record, grain: true}`, at most
32 per connection besides 8 ordinary aliases): a server never needs it.

## What an address is called: profile_put

A program that writes to people from an address of its own — an agent, a notifier; never an app's server, whose name is
the chain's — says what it is called (09-relay §1.5, the form the Salarium chain's relays take), and every Saltix that
shows its chat shows that name where the person gave it none:

```text
Profile {
  version:    u8            1; 3 where the account is shown by a name of the network's
  account:    [u8; 20]      the account's id
  first_name: String        1–64 characters, in NFC: no control, format or private use character, no white space at
  last_name:  String        either end, no "@" first; the last name may be empty
  issued_at:  u64           Unix ms: of two profiles of an account the later counts
  signer:     u8 0 ‖ account_key [u8; 32] ‖ u8 0      the account's own key, with no device's certificate
  avatar:     u8 0          version 3 alone, as what follows: no photo, which is the wallets'
  name:       [u8; 32]      its characters from the left, the rest zero: anna
  label:      Option<[u8; 32]>   the label under that name, of the same form: helper, for @helper.anna
}
SignedProfile { profile, signature: [u8; 64] }        Ed25519 over derive("Salarium profile v1", Borsh(profile))

profile_put {profile}   base64url Borsh(SignedProfile), of the connection's own address
  → profile_stored {address, issuedAt, avatar}
  → error {message: "profile_refused", detail, profile}
```

`detail` `"stale"` means that the relay keeps a later one, which `profile` carries: sign again, dated after it. A new
profile is taken once a minute (burst 5; past it `rate_limited`, `detail` `"profile_put"`), the one a relay keeps
already costs nothing, and one lapses 30 days after its `issued_at`. It is public, and no identity: anyone may take any
name. The SDK: `RelayClient.present({firstName})` puts it at each registration and signs it again every seven days;
`accountNameOk` says whether a name is one, `accountNameOf` makes the nearest of any text, `signAccountProfile` signs.

**What it is shown by.** A profile of version 3 names a name the account holds, `@anna`, or an address under a name that
leads to it, `@helper.anna` ([addresses](addresses.md)): `present({firstName, shown: {name, label}})`. The first name
may then be empty where there is no last one. A relay asks the form alone (`shown_name` where it is no name's; the SDK's
`shownByOk` says it first) and says nothing of whose the name is. **An app shows it only where it proved it**: that the
chain's record of the name is held by this account, or that the address, read by the zone's own key, leads to it. So
give the address first, then name it; one that was taken back or sold is shown to nobody, whatever the profile says.

## Messaging keys: get_key

```text
get_key {pubkey}  → key_response {pubkey, record, encryptKey, managed, log, profile}
```

`record` is the newest plain address record the relays know of the address (base64url Borsh), or `null`. **Check the
record yourself** and take the messaging key only from a checked record's binding whose key's personal address is the
address asked for; never take the relay's word (`encryptKey`). A grain alias's record is a plain kind 0 record. A
managed account's address (a new wallet's is one) has `record: null` and its `managed` record and `log` instead
(base64url Borsh: the `ManagedRecord`, and the account's key event log's events, from the first): take its key only
from a record whose binding and record are signed by signers current in that log — a device that is not a guardian, or
a root of the current phrase —, the log checked offline from the account's origin under the network's genesis hash and
first account policy (`node_status.genesis`, `.accounts.policy`), at least at the binding's `seq`; an empty log is a new
address's, and only its first root signs then. A grain's server never needs it (its users write from their grain
aliases); an address of its own does. The SDK: `messagingKeyOf`, `recordProblem`; `managedMessagingKeyOf`,
`managedRecordProblem`, `splitLog`; `RelayClient` takes managed keys itself with the rules its `accounts` option gives or
its `node` tells.

## Sending and receiving

```text
message {to, payload, msgId, ephemeral?}     to: an address; payload: at most 64 KiB (a sealed frame, grains.md §5.4)
```

- **Kept** (the default): the frame goes live to every connected device of `to` and also to `to`'s mailbox, where it
  stays until a signed ack, for at most 7 days. A kept message needs a `msgId` of 1–128 bytes, by which it is
  acknowledged and kept once: without one it is refused (`bad_frame`, `detail: "message"`). Sent twice with one
  `msgId`, it is delivered once.
- **`ephemeral: true`**: live only, never kept; it may go without a `msgId`.
- The relay delivers the frame to the addressee with `from` (the sender's address, or the alias it names) and `sts`
  added. When no device of the addressee is connected the sender hears `peer-offline {pubkey, reason: "message"}`, and
  once a replica keeps a kept message `queued {msgId, to}`: it is on the network and may be shown as sent.
- A whole frame is at most 256 KiB. A frame to oneself is not forwarded.

**Acknowledging a kept frame**:

```text
message_ack {to, msgId, proof}       to: the message's sender; proof: base64url Borsh(MailboxAckProof)
MailboxAckProof { account_key: [u8; 32], msg_id: String, at: u64 (Unix ms), device: Option<DeviceCert>, signature: [u8; 64] }
  by account_key (or the device) over derive("Salarium mailbox ack v1", Borsh(the fields above))
```

The ack goes to the sender like a message, and with the proof the message also leaves the acknowledging address's own
mailbox; `at` must be within 10 minutes of the replica's clock, and a proof that does not check gets `bad_proof`. No
relay deletes mail on an unsigned word. One device's ack clears the frame for every device of the address. Ack a
request only once its answer is sent, so a request a server failed to answer comes back (`signMailboxAck`).

**Mailboxes** keep, per address, up to 500 frames and 1 MiB for 7 days.

## An app's chat, on the chain of names

On the Salarium chain a relay holds a frame to its sender's activation, and passes an app's chat whatever that is
(Saltix 09-relay §13.4, *An app's chat*; [grain chats §11](grain-chats.md#11-on-the-chain-of-names)): a frame of an
app's server, and a frame of a user's key in the app to that app's server. The app is named by the name it is
opened by.

**A server's connection.** Once registered, a server asks to speak as its app's:

```text
app_serve {app}                      app: the app's name, as it is written
  → app_serving {app}                the connection's address is one of the app's server keys'
  → app_refused {app, detail}        not_named: the app names no such key, or there is no such app
                                     unavailable: the relay's read answered nothing — ask again
                                     bad_frame: `app` is no name (then `app` is null)
```

- The relay reads the app's server keys of the app's own document ([apps §5.1](apps.md#51-the-server-keys-and-the-access)),
  proven, and answers by it: no relay's word names a server.
- A connection serves one app — a server key's word is for one —, and asks once a second at the most, with a burst
  of two: past it, `error {message: "rate_limited", detail: "app_serve"}`.
- While it serves, each frame it sends passes, stamped with the app by the relay as it leaves. The relay reads the
  keys again as what it remembers runs out: a connection whose key they name no more is told `app_refused {app,
  detail: "not_named"}` and is judged as any address from then on.
- **As its address begins to be served**, the relay hands the address's mailbox over again, as at a registration:
  what was kept for it as its app's was judged when it registered, before it served. A client may so be handed a
  kept frame twice on one connection, and hands it on once.
- A relay of a release from before an app's chat answers `error {message: "unsupported", detail: "app_serve"}`.

**A user's key in the app** registers with the app it is the user's in, each time it registers — `register_alias
{record, grain: true, app}` —, and its frames to the address of one of the app's server keys pass whatever its
activation. To any other address it passes by its own activation.

**While the relay reads.** Where nothing the relay remembers answers yet — its first frame of the app there, or a
"no" older than a minute —, the frame is refused, and its read has begun:

```text
error {message: "app_pending", detail, as?, msgId?}    detail: the frame's type; as: the alias it was sent as;
                                                       msgId: the frame's own, where it carries one
```

The same frame sent again in a second finds its answer. A sender whose several frames were refused sends again each
that was named, and none twice.

A stamp is a claim until the addressee's relay judges it, by what the addressee's connection registered there and
its own read of the app's keys: a client never writes one (the relay drops it), and never trusts one — a wallet
holds an app's message to the app's document of server keys it proved itself.

**What the SDK does.** `RelayClient` with `app` set asks to serve as soon as it registers, again after a moment
where the relay could not read or was asked past its rate, and counts as ready only once the relay says that it
serves (`ready()`; its `serving` event says when that changes, `appRefused` why). A relay that does not take the
key, or does not know the question, is left for the next. It keeps the frames it sent for a minute, by their ids,
and sends one again where `app_pending` names it — a second on, five times at the most. A frame that comes before
anybody listens for one (`frame`) is held, in its order, for the first listener: a mailbox is handed over the moment
a connection serves, and whoever made the connection may still be reading its app of the chain. `ChatServer` started on a
reached chain (`reached`) connects so, under its paired key, and `grain publish` does for as long as it runs
([grains §10](grains.md#10-for-developers)).

## Presence: status

```text
status {pubkeys}   (up to 100) → status {statuses: {address: online}}
```

"Online" means one of the address's devices has a live connection that is not invisible. Saltix asks it, over its
grain aliases' connection, to tell whether a chat-only app's program runs ([app studio §4](app-studio.md#4-in-saltix-my-apps)):
a server that stays registered counts as online. 2 a second per connection, burst 4.

## Files next to the relay

Messages carry files by reference. The sender encrypts a file under a fresh key, uploads the ciphertext to the relay it
is connected to, and sends a reference naming that relay; the key travels only inside the sealed message.

```text
file_new {size, ref?}  → file_slot {id, ref?}  | error {message: "file_refused", detail, ref?, lane?}
  size: the ciphertext's bytes, 1 to 50 MiB + 16;  ref: the client's tag, at most 64 bytes, given back
  id:   16 random bytes, base64url without padding (22 characters)
  detail: too_large | too_many (4 uploads in progress) | quota (100 MiB a UTC day on the free lane) | full (the node's
          room, or on the free lane its store half full) | unavailable
```

Over HTTPS on the relay's client port, with the WebSocket's certificate, under the endpoint's path (above):

| Request | Answer |
|---|---|
| `PUT /_file/<id>`, header `X-Offset: n`, at most 1 MiB of ciphertext | `200 {received}`; `409 {received}` when `n` is not the bytes received so far; `413` past the reserved size; `507` no room now (try again later) |
| `GET /_file/<id>/status` | `200 {size, received, done}` |
| `POST /_file/<id>/done` | `200 {size}` once every byte arrived, else `409 {received}` |
| `GET /_file/<id>`, optionally `Range: bytes=n-` | `200` or `206` with the ciphertext, for 30 days once done; `404`: unknown, unfinished or expired, gone for good; `416` |
| `GET /_file/<id>?at=<url>&pin=<cert_sha256>` | the same, fetched by this relay from another relay's endpoint that its relay list publishes with exactly that URL and fingerprint (for a client that cannot pin, such as a browser); `403` for any other |

A reservation that gets no byte within 10 minutes is dropped; an upload silent for 24 hours is dropped. A client IP has
at most 8 file requests at once (`429` past them). Whoever holds an id can download: it is a 128-bit capability, and
the content is ciphertext.

**The reference** a message carries:

```text
FileRef {
  relay: Option<String>   the endpoint: "wss://host[:port]/…" and "#<cert_sha256 in lowercase hex>" when it pins a
                          certificate; none: the reader's own relay (a server always names its relay)
  id:    String           the file's id (22 characters)
  key:   [u8; 32]         AES-256-GCM key, fresh per file
  iv:    [u8; 12]         its nonce
  hash:  [u8; 32]         SHA-256 of the plaintext
  size:  u64              the plaintext's bytes, at most 50 MiB — 2 GiB where `piece` (below) names its pieces
  name:  String           at most 255 bytes, no control characters, no "/" or "\"
  mime:  String           a media type, at most 127 bytes
}
```

- The ciphertext is AES-256-GCM of the plaintext under `key` and `iv`, the 16-byte tag at its end. A reader fetches
  `https://<host>:<port>/_file/<id>` from the endpoint, under the path its URL has, pinning `cert_sha256`, and checks
  the plaintext's SHA-256 against `hash` before using it.
- **A file sealed a piece at a time** (09-relay §10.5.2, `vectors/file-pieces-v1.json`): a reference with `piece`
  — the plaintext's bytes a piece, 1 048 576, the one size a reader takes; another is no file — names a ciphertext of
  pieces. Piece `n`, counted from 0, is AES-256-GCM under `key` with `iv` whose last four bytes are XORed by `n`
  big-endian, and the associated data `"Salarium file piece v1" ‖ n (4 bytes, big-endian) ‖ last (1 byte)`; each with
  its tag after it. A reader opens each piece by itself, so it never holds the file whole, holds a ciphertext of
  another length, or a piece that does not open, as no file, and checks `hash` once the last piece is open. A writer
  seals a file of at most 50 MiB whole and a larger one a piece at a time, at most 2 GiB. A grain's chat carries files
  sealed whole: the Borsh form has no `piece`.
- **Borsh**: the struct above, inside signed structures (a chat's `File` block and `File` value), of a file sealed
  whole.
- **JSON**, as a message of its own: `{"cmd": "file_ref", "id", "key", "iv", "hash", "size", "name", "mime", "relay"?,
  "piece"?, "owner"?}`, `key` and `iv` in standard base64 with padding, `hash` in hex (lower case written, either
  read). `owner` (09-relay §10.5.2) is the address of the account that uploaded the file, whose pin keeps it past the
  relay's days: a reader asks a relay for such a file as `GET /_file/<id>?account=<owner>`, by which any relay serves
  it from the network's archive once the relay it was uploaded to holds it no more. A reference without it is its
  message's sender's file.

**A file kept past its days** (26-archive §5, §18): a relay keeps a file 30 days; its uploader's own account keeps it
longer by a pin, which the network's full nodes keep the file by. The pin is made by the chain's client and signed by
the account's key where it is held — the SDK makes no pin's bytes and counts no day:

```text
file_keep {id, pin}  → file_kept {id, until}   | error {message: "file_refused", detail, id, reason?}
pin_put {pins}       → pin_stored {blob, version, copies}, each
                     | error {message: "bad_pin" | "pin_not_stored", detail, blob, version}
  pin:    a pin's Borsh, base64url, as the chain's client makes it (`filePinMessage`, then `filePinSigned` with the
          key's signature): the uploader's account, the file's blob, its sealed bytes and their data root, when it
          was written, the last day of the chain's it counts in (`until`, 0 drops it), its signer and signature
  id:     the done file's id, on a connection of the account that uploaded it, within the relay's 30 days
  detail: unavailable (no such done file here) | bad_pin (and `reason`, the check it failed) | quota | stale |
          rate_limited | bad_frame | unsupported (a relay of a release before it)
  blob:   the pin's blob, base64url — what a pin put again names, after the relay's days too
```

A pin counts its days past the chain's day, which the chain's client reads of the state's clock record (`clock_day`);
the data root is the client's count of the sealed bytes a piece of 1 MiB at a time (`file_piece`, `file_root`). The
SDK: `uploadKeptFile` (sealed, uploaded and kept for the days asked, its pin's account the key's own, which its
reference names as its `owner`), `pinAgain` (renewed for its days, or let go with none), both by one `KeepAs` (the
account's key and address, the chain's client and clock), `RelayClient.keepFile` and `putPin` (one at a time, each
answered or refused by the relay's word, `KeepRefused`); a reference with an `owner` is downloaded with `?account=`;
`uploadKeptBytes` (bytes kept as they are — public, or sealed already by whoever calls it —, up to the relay's 2 GiB, by
the same `KeepAs`: their id and their pin, no reference);
`keptFileOf` counts again what a kept file's pin names — its sealed size and data root — of its reference and its
plaintext, for an account that renews and lets go the pins it made before (an agent brought back from its backup).
The development relay takes both, holding a pin to the file its connection uploaded, its blob, its size and its
signature, and serves a file whose relay's days it is told are over (`daysOver`) only to a reader that names its
uploader while the pin stands; a data root is counted by no development relay.

The SDK: `sealFile`, `openFile`, `uploadFile`, `downloadFile` (a file sealed whole, read up to the bytes its reference
names), `downloadFileTo` (any file, to a file on the disk: a piece at a time, a stream cut short gone on with `Range`,
what is not the file — `NotTheFile` — never asked again), `openPiece`, `sealPiece`, `piecesOf`, `sealedBytesOf`,
`encodeFileRef`, `fileRefToJson`, `fileRefProblem`; `chat.upload`.

## An app's numbers

```text
grain_stats {stats}     stats: base64url Borsh(SignedGrainStats), at most 256 bytes (grain-chats.md §4)
  → grain_stats_taken {slug, at}  |  grain_stats_refused {reason}
```

The relay hands them to its node, which checks them against the registry, keeps the newest of each grain and shares
them with the network, so any node answers `grain_stats`. Reasons: `malformed`, `unknown_grain`, `private` (only a public grain's
numbers are published), `key` (not a server key the registry names), `old` (more than 2 days before the node's clock),
`ahead` (more than 5 minutes after it), `inconsistent` (not `users_1d ≤ users_30d ≤ requests_30d`), `stale` (not at
least 10 minutes after the numbers the node keeps), `signature` (another network's genesis gives this too),
`rate_limited`. A server sends its newest numbers after each signing (at most hourly) and again whenever it registers,
while its grain is public. At most one a minute, burst 4, per connection; not billed.

## Link slots

A client with no identity yet (a Connect page, a browser being linked) meets a phone through a relay:

```text
link_open {sid}                        sid: 32 random bytes, base64url; allowed before registering
  → link_opened {sid, relay}           the relay's node key, for the offer
link_payload {sid, payload}            what a phone delivered to the slot
link_deliver {relay, sid, payload}     (the phone's side) payload at most 8 KiB → link_delivered {sid, delivered}
```

A slot belongs to the connection that opened it (`sid_taken` for any other) and goes when it closes; it lives up to 5
minutes idle and 30 minutes in all, and `link_open` with the same `sid` again keeps it from going idle. Deliveries never
consume the slot, and a client ignores payloads it cannot open, so junk from someone who saw the QR code crowds nothing
out. Limits: 20 `link_open` and 40 `link_deliver` a minute per connection, 4 open slots per connection (`busy` past
them). A Connect page's payload is sealed as [connect §5](connect.md#5-the-login) says.

## Paying for relays: lanes and sponsors

A relay never asks which app a client is, only how its use is paid for:

| Lane | Who | What it gets |
|---|---|---|
| **Free** | any address | a fair share of the relay's free budget (20% of its forwarding, by bytes), split over IPv4 /24 and IPv6 /48 prefixes active in the last minute; an account that staked at least 1 SALT for access gets a weighted bucket of its own; files 100 MiB a day per address while the relay's store is at most half full |
| **Paid** | an address that presents an allowance from its payer's exchange | the relay's full service at its prices (`hello.prices`) |
| **Sponsored** | a key a sponsor certified | as paid, within the sponsor's caps |

Past the free share a forwarded frame gets `error {message: "payment_required", detail: "frames", lane: "free"}` and is
not forwarded: wait, or pay. A grain's server's frames use the free share (the SDK's `RelayClient` today). A grain's
users' frames go on the sponsor's lane when the manifest names a sponsor ([grains §5.4](grains.md#54-relays-real-time-between-users)),
and on the free share otherwise: never on the user's own channel.

**Channels.** A payer (a person, an app's backend) keeps WORK in a channel with one pool's exchange, part of its account:
`OpenChannel {exchange, amount}`, `TopUpChannel`, `CloseChannel` (the deposit returns 3 days later); at most 2 channels,
with different exchanges ([basics](basics.md#transactions-an-apps-tools-sign)). `exchange_list` names the exchanges.
The SDK: `grain sponsor init`, `grain sponsor`, `grain sponsor open --exchange <pool> --amount <WORK>`.

### Sponsor certificates

A payer authorizes another key to spend from its channels, here an app's users:

```text
SponsorCert {
  sponsor:  DeviceKey   who signs: Ed25519(the payer's key), the payer being its personal account; or a managed
                        payer's device
  user_key: [u8; 32]    the key it authorizes: for a grain, the user's grain key
  per_day:  u64         µWORK this key may spend a day (the exchange enforces it)
  services: u8          a bit set: 1 messages, 2 TURN, 4 files, 8 mailbox beyond the free (the relay enforces it)
  issued:   u64         slot
  expires:  u64         slot; issued < expires ≤ issued + MAX_GRANT_LIFE (2 592 000 slots, 30 days)
}
SignedSponsorCert { cert, signature: [u8; 64] }
  by sponsor over derive("Salarium sponsor certificate v1", genesis_hash ‖ Borsh(cert)): Ed25519, or P-256 with a low s
```

A grain's server issues one at login for the grain key `grain_login` returned, with `sponsor` the key whose personal
account is the manifest's `sponsor`, and the page passes it to `grain_relay_open {grant}`. The SDK: `grantFor`
(it reads the current slot from the node), `issueSponsorCert`, `sponsorCertProblem`; `vectors/access-v1.json` (`grant`,
`phone_grant`).

### Allowances: what the wallet does with a grant

The wallet asks, over its relay, the sponsor's exchange for an **allowance**: at most 5 WORK, for one relay, living at
most a day, signed by the exchange's operator key, whose `client_key` is the grain key (`allowance_request {request}` →
`allowance {allowance, nonce}` or `allowance_refused {reason, nonce}`; refusals such as `no_channel`, `closing`,
`not_authorized`, `over_daily`, `insufficient`). It pays the relay for the alias with it (`pay {allowance, grant, as}`)
and signs running totals (`voucher`) as frames go; the relay claims them from the sponsor's channel. Nothing of this is
the app's to do: the sponsor keeps WORK in its channel, and the certificate caps what each user may spend.

## Limits and errors

| What | Limit |
|---|---|
| Frames per connection | 30 a second, burst 120; a connection over it more than 20 times is closed |
| Connections per IP | 32 |
| Connections an address begins (the Salarium chain's relays, 09-relay §13.4) | of those that are nobody's — no activated account's session, and every HTTP request's — 32 at once and 32 more every 10 seconds, shared by everything behind the address; one past it is closed before its TLS handshake. A client keeps its connection for its next request: `relayRequest` does, at most 4 to a relay |
| A frame | 256 KiB; a message's `payload` 64 KiB |
| `msgId` | 1–128 bytes for a kept message |
| A mailbox | 500 frames and 1 MiB per address, 7 days |
| `status` | 2 a second, burst 4; 100 addresses each |
| An address record or ack proof | 2 048 bytes encoded |
| Files | 50 MiB + 16 bytes each; 4 uploads in progress; 100 MiB a day free; 8 requests at once per IP |
| `grain_stats` | one a minute, burst 4 |
| `profile_put` | a new profile a minute an address, burst 5; 1 024 bytes encoded |

Errors are `error {message, detail?}`: `auth_failed`, `not_registered`, `already_registered`, `too_many_aliases`,
`bad_frame`, `frame_too_large`, `payload_too_large`, `bad_address` (`to` is not of this network), `bad_proof`,
`rate_limited` (`detail` names what was refused), `file_refused`, `payment_required`, `too_many_connections`, `busy`,
`sid_taken`, `unsupported` (an unknown frame type, `detail` naming it), and on the Salarium chain `app_pending`
([above](#an-apps-chat-on-the-chain-of-names)). A frame refused for the rate is not served and not billed.

## The wallet interface at a relay

Every relay also serves the wallet interface at `POST /rpc` on its client port, over the same pinned TLS: that is how
the SDK reaches the network without a node of its own ([wallet interface](wallet-interface.md)).

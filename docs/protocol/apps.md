# Apps on the nodes: the package, the record and the keeping

> Reflects Saltix 54-apps (draft 16: an app's package, the record that names it, the nodes that keep it, how a
> phone opens it and by what it keeps a person's dealings with it, its documents and the two kinds every host
> reads), with what a publisher and an app's server ask of the chain's client from 58-node-interface (draft 32) and
> the names of 49-kernel §9, as of corvise/saltix `2507668e` (2026-12-02). Section numbers are this page's own: it gathers what an
> app's developer needs from three specifications.

On the Salarium chain a mini-app is **a package on the network's nodes and a record on the chain**. The package is the
bytes people run; the record — of a name — says which bytes are that name's app, and to which day their keeping is
paid. Nodes keep the package and hand it out. Nothing of an app runs on the chain, and nothing an app needs is a
server of its developer's. The SDK: `apps.ts` and `chain.ts` of `@saltix/grain-server` over the chain's own client
(`vendor/salarium-client`), and `grain publish`, `grain fund`, `grain show`, `grain doctor`
([how it works](../how-it-works.md#publish-a-page)).

What holds whatever else changes:

- **One hash on the chain fixes every byte an app's users run**: the record names the manifest, the manifest names the
  rest.
- **The record is the owner's word**: only the name's owner sets it, and nothing else signs a package.
- **Bytes prove themselves**: whoever holds them may bring them to the nodes, and nobody can bring others. Nothing is
  taken on a node's word.
- **Nothing is kept that no record names**, and nothing that nobody pays for, beyond a grace.
- **Nobody switches an app off**: anyone may pay for any app's keeping, no keeper's leaving takes it away, and no node
  holds an app alone.

## 1. An app is a package and a record

**The name.** An app's address is a name of the network: 1 to 32 characters of `a`–`z`, `0`–`9` and `_`, the first a
letter, no `__`, no `_` at the end, and none of the words the network reserves. People open the app at the name's address, `name.salt`
([sites §3](sites.md#3-the-address)); a project's `slug` is that name. A free name of 8 characters or more is sold at once for 10 SALT by the network's name
issuer; a shorter one by an auction of days. **From protocol version 16 a name at once is paid for before it is said**
(Saltix 55-issuers §5.6), since whoever hears of a free name can buy it before the person who asked: the price is the
value of `commit_name`, for a hash of the name, its buyer and a secret, and ninety seconds and sixteen blocks later
`buy_name` says the name and the secret and takes it — or, another's meanwhile, brings the price back. Whether a name is
free is looked up among the marks of the names that are not, which a node lists without being asked about one.
`publishApp`, `grain show` and `freeName` do so by themselves; whoever sends the calls keeps the secret until the name
is taken, for without it the price waits thirty days and is given up. Whoever holds the name owns the app, and a name is
given or sold with its app. A server may give its people [addresses under the name](addresses.md), `vanya.my_shop`.

**The package** is the manifest and what it names:

```text
Manifest {
  format:      u8                       1
  name:        Map<lang, String>        1–16 languages, "en" among them; at most 32 characters each
  description: Map<lang, String>        at most 16 languages; at most 200 characters each
  icon:        Option<Blob>             the icon: an opaque PNG of 512 × 512, at most 64 KiB
  entry:       Sealed { bundle: Blob, start: String, connect: Vec<String>, content: Option<Content> }
             | Hosted { url: String, origins: Vec<String> }
             | Chat
  permissions: u32                      the bits of a grain's permissions
  app_key:     Option<[u8; 32]>         an Ed25519 key that signs the app's documents; none: it has none
  min_host:    u16                      the lowest bridge version it needs, at least 1
}
Blob    { hash: [u8; 32], size: u32 }
package = H("Salarium app manifest v1", borsh(Manifest))        what the name's record holds
```

- The manifest holds no slug, no version, no owner and no signature: the name is the name, the version is the
  record's count, and the record is its owner's word.
- **Sealed**: the bundle's files — one ZIP in the form the network keeps, at most 16 MiB, at most 4 096 files, no
  comment, nothing encrypted — served by the wallet itself from an origin of its own, reaching only the manifest's
  `connect` origins. That origin is `https://<name>.grain.invalid`, each `_` of the name written `-` (a host's name
  takes no `_` and a name no `-`, so every name has its own): it is the `origin` a page's sign-in names
  (`sealedOrigin(name)`). **Answer CORS for any origin** (`access-control-allow-origin: *`), and take no cookie: in Saltix's
  web version the page asks from an origin of that browser's own, and the header proves nothing of who asks — the
  sign-in's signature and your session's token do. **Hosted**: pages from the HTTPS origins the manifest
  names. **Chat**: no page; such an app asks for notifications alone.
- A manifest is at most 16 KiB, in its one encoding: one that does not encode back to its own bytes is no manifest.
- **The SDK never encodes a manifest itself.** The chain's client makes the package of an app's words and bytes
  (`packageOf`) and checks it as every keeper checks one — the manifest's fields, the bundle's form, the icon's —,
  refusing by the name of the first rule broken (`name`, `entry`, `bundle`, `image`, …), so that nothing is paid for
  and brought that the nodes would refuse.

## 2. The record, and what keeping costs

The name's record holds its owner, its app — the package's hash, its declared size, the last day paid for — and a
version that grows by one with each package set and never falls.

| Call | Who | What it does |
|---|---|---|
| `setApp(name, package, size)` with value | the name's owner | the name carries the app whose manifest has this hash; the value, with what the record already holds, pays for its keeping |
| `fundApp(name)` with value | **anyone** | the app's keeping is paid for longer; nothing else changes |
| `clearApp(name)` | the name's owner | the name carries no app; what no day has taken waits in the record for its next app |

- **The size declared** counts the bytes as the nodes keep them: an app's manifest, icon and bundle stand at 8
  keepers, declared as eleven thirds of their bytes. The client says the least a package declares (`Package.size`).
- **The price** is 0.1 SALT a gibibyte in 30 days, a part of a mebibyte counted as a whole one; a day is the chain's.
  A sealed page of 4 MiB costs under two hundredths of a SALT a year.
- **A package is set with 30 days of its keeping at the least**, and paid at most three years ahead; what is paid
  beyond that waits in the record and buys days later.
- **A package set in an app's place inherits its days**: what the version before had paid ahead buys days of the new
  one, less the day the old one leaves on. An update of a page costs a day of its keeping.
- **Nothing is given back**, and what a stranger added is never the owner's to take out: it goes with the name.
- **Past its last paid day** an app is kept a week longer by its keepers, and what next pays for it pays those days
  first. After them its bytes may go; its record stays, and paid again it is brought again by whoever holds it.
- **What a call must carry is the chain's to say.** The client prices it from the name's proven record and the
  chain's clock (`app_keep`): the least value that leaves the app paid for the days asked — what the record holds
  counted, the grace owed, the day an old package leaves on. A tool multiplies nothing itself: `days × rate` is right
  for a first app and wrong for every update.
- **The days are asked one of two ways.** `days` count from the day the call lands on — a publisher's question: its
  app paid for thirty days, whichever day that is. A call lands in a block of the day its price was read on or of
  the next, where a paid app holds a day less, so the client takes the later day's value, and an update's call buys
  that day. `more`, of a `fundApp` alone, counts beyond the days the app has — the question of whoever pays for an
  app's keeping: there the two days' values are one, and **the days asked are the days bought**. Only an app past its
  last paid day (its grace grows) and one paid to the most the network takes ahead still cost a day more a day
  later. A tool never counts the days an app has itself to ask for them as `days`: it would buy a day nobody asked
  for, every time.
- **Paying for an app's keeping changes nothing else of it**: not its owner, its package or its version. That is the
  whole of what a stranger can do to an app — keep it in the network.

## 3. The nodes that keep it

- **Eight keepers, and no node's word.** A package's manifest, icon and bundle are kept whole by the first 8 nodes of
  a walk every node computes alike from the same records: the nodes that offer space, ranked by the package's hash
  and each node's license number, at most one of a network and two of a country while others are left. A license's
  number is given in order and chosen by nobody, so no operator picks the packages it keeps.
- **Bringing.** The record first, then the bytes: once the record is final, whoever holds the package brings it
  through any relay — the manifest, then each blob it names. A relay takes only what a record names and pays for,
  holds each blob to the manifest before it keeps a byte beyond the blob's own bound, and offers the package to its
  keepers, which fetch it a piece at a time, each piece held to its blob's hash.
- **Repair.** Each keeper knows the others by the walk; where one leaves, the next node of the walk fetches the
  package from those that hold it. A newcomer costs one copy, and an app is safe while one keeper holds it.
- **Proof.** A keeper is paid only for bytes it shows it holds: witnesses drawn by lot challenge it for pieces of
  what it claims, each answered with its path to the hash, and a keeper is counted what two thirds of its witnesses
  saw. An app's payment is shared among the nodes that keep paid bytes, by what they keep.

## 4. What a phone asks, and checks

A phone holds no state. It follows the chain's headers, takes the name's record with a proof under a header it
follows, and asks its relay for the bytes (`GET /_app/<name>/<package>/…`): the manifest, held to the record's hash;
the icon and the bundle, a piece at a time, each piece held to its blob's hash by the hash's own tree, each blob to
its form. It runs the version it holds until it holds the next whole and checked, and never goes back to an older
one. An app opens while the chain stands still: from the last record the phone proved, and from bytes that are where
they were.

`grain publish` ends by opening the app exactly so, through a relay other than the one it brought the bytes through:
what it calls published is what a phone can open.

**What a phone keeps of a person's dealings with your app, it keeps by your name and the name's issue** — the slot
the name was issued in: what the person allowed the app, what the app stored for them (`grain.storage`), its pages'
own storage, and the person's key in it (what `grain.login` signs with). So:

- **A name issued again begins with none of it.** If a name is released and, after its cooldown, bought by someone
  else, their app under it meets another key of the same person, reads nothing yours stored, and is asked for
  everything anew — though it runs under the same name, in the same wallet origin. Nothing of your users reaches
  whoever holds your name after you; and a name you buy brings you none of an earlier holder's.
- **A name sold with its app keeps its users.** A name taken by another account (an offer taken) keeps its issue:
  the app goes on under its new owner with what its users hold of it, and each user's wallet asks them again, from
  nothing, what they allow the new owner.
- **A sign-in still names the app by its name**: the `slug` a server reads in a login is the name, whatever the
  person's data is kept by.

## 5. Documents

What an app says of itself that changes often is **documents**, off the chain, signed by the key its manifest names
(`app_key`) and kept by the nodes that keep its package:

```text
Document       { name: [u8; 32], kind: u8, count: u64, until: u64, body: bytes }
                 name: as the chain writes a name;  until: the slot after which it says nothing, 0 for none
SignedDocument { document, signature: [u8; 64] }
                 Ed25519 by `app_key` over H("Salarium app document v1", genesis id ‖ borsh(Document))
```

| `kind` | It says |
|---:|---|
| 1 | the app's server keys: which keys speak for it, and the category it lists itself under |
| 2 | its access: open to all or to its members, and who they are |
| 3 | its Connect profile |
| 4 | the account that is paid for it, where it is not its owner's |
| 5 | its anchors |

- **A document is the app's while its package names the key that signed it.** A new package with another `app_key`,
  or none, ends every document before it: that is how an owner withdraws everything, for certain.
- **A document says its kind whole, and the highest count wins.** What is said replaces what stood; a reader that
  holds count *n* takes none below it, so a node between a reader and the app hands it no older word.
- **A document may name its end** (`until`, a slot of the chain's clock). Past it it says nothing, and nothing below
  it speaks in its place.
- **Documents go where the package goes.** A node keeps them with a package and lets them go with it: whoever brings
  an app's next package brings its documents to the new keepers. `grain publish` does — it reads what stands before
  it sets the next package, holds it until it stands at the new one (`.grain/documents.json`, public bytes), and a
  run cut short there is finished by the next.

### 5.1. The server keys and the access

Two kinds are read by every host of an app's program — its server, a wallet, a service that takes the server's
requests —, so each has one form and one reading, the chain's client's own:

```text
kind 1  ServerKeys { servers: Vec<ServerKey>, category: u8 }     at most 4 keys, none twice
        ServerKey  { key: [u8; 32], proof: [u8; 64] }
                     proof: Ed25519 by `key` over H("Salarium app server v1", genesis id ‖ name ‖ app_key)
kind 2  Access     { public: bool, members: Vec<Member> }        at most 64 members, in their accounts' order
        Member     { account: [u8; 20], roles: u8 }               roles: user 1, developer 2, viewer 4
```

- **A server key agrees to be named.** Its proof is its own word for this network, this name and the key that signs
  the app's documents: no app names a key whose holder did not give it to that app. The word is public; the key's
  secret stays where the server runs. `grain configure --server server.key` signs the word here; a server elsewhere
  gives it as `<key>:<proof>`.
- **The owner is the name's.** A document names members and never the owner: whoever holds the name owns the app, at
  the header its reader proved. The owner and the members who develop or view the app are its team.
- **An app that said nothing of its access is open to all, and its team is its owner.** One whose document says
  nothing now — its time is past, or its body does not read — is its owner's alone: an app is never opened by a word
  nobody can read.
- **An app with no server keys' document, or one that says nothing, has no server key**: nothing speaks for it but
  its package.
- **A member proves itself** by the member proof of [app-studio §2a](app-studio.md#2a-access-private-or-public-and-members), whose
  `slug` is the app's name: signed by a key that speaks for the account — its own, or a phone of its record —, or,
  by an account whose key a signing device holds, by that key itself as typed data (`SalariumAppMember(address
  account,string app,bytes32 key,uint64 until)` under the network's domain). Such a proof names no key: where a
  device's key stood, its form holds one byte, 2.

The SDK asks the chain's client for all of it and reads no document itself: `NamedView` is an app's record as its
server reads one — its owner, its server keys, who may use it —, `Members` whom a sign-in's member proof shows
(`new SignIns({ …, members: (proof, key) => members.member(proof, key) })`), and `standingOf`, `serverWord` and
`putDocument` (`documents.ts`) where a tool makes and brings a document; `grain configure` and `grain access` are
those, from the command line.

## 6. What is not built yet

Built on the network today: the manifest, the icon and the bundle of an app, kept at its keepers and opened by the
chain's client; its server keys' and its access's documents; a server paired by a scan; and a version of an app
made in its owner's Saltix, proposed from a computer and set by the owner's phone
([grains §10](grains.md#10-for-developers)). Specified and being built: files of any size beside the
bundle (the content: segments of 16 MiB coded into 30 fragments, any 10 of which remake one, kept at 30 nodes); the
Connect profile, the account and the anchors as documents the SDK's commands make; an app's chat on the chain's
relays; and an offer the relays carry, for an app that says more of itself than a QR code holds.

# Changelog

## [Unreleased]

- grain, cli, simulator: **an app on Ethereum, Arbitrum, Base and other EVM networks** (bridge version 6; Saltix
  70-evm-for-apps; [docs/evm.md](docs/evm.md)). Saltix gives the person's address there and signs, each signature on its own
  sheet, with the phone's key or a Keystone; your page reads and sends by nodes of its own. `grain.evm.account`,
  `signTransaction`, `signTypedData`, `signMessage`, `watch`, and `grain.evm.provider({ rpc })`: EIP-1193 for viem, ethers
  and wagmi, announced by EIP-6963 as Saltix. Name the networks in `public/evm.json` (`{"v": 1, "chains": [42161]}`) and
  your nodes in `entry.sealed.connect`. `ErrorCode.UnknownNetwork` (4902), `EvmNodeError`; a refusal's reason is
  `data.why`. `grain dev` signs by a test phrase everybody knows, by Saltix's own rules, and plays every state of an
  account; `grain lint` refuses an `evm.json` out of form and warns of a network with no node, of one Saltix does not
  know and of `eth_sign`. A Saltix before bridge 6 answers 4200.
- grain, connect: **the same app in Saltix's web version** (Saltix 70-evm-for-apps §11). The page changes nothing: each
  request is a code the person scans with Saltix on their phone, which shows it and signs; closing the code is 4001. Two
  refusals are of the web version alone, both 4100: `not_linked` (the browser is not on the person's account any more) and
  `no_app` (the network has no such app any more, or it is closed to them). `EvmDoor`'s wallet
  may refuse by a `GrainError`, told as it is, and its `agree` answers the networks agreed to now, null for a no;
  `connectEvm` takes a `signal` that ends the wallet.
- docs, connect: **the test network is of the `testnet` kind, and every page says so.** The pages for websites and app
  programs told to write `network: "devnet"`, the kind of the network before; its relays say `testnet` and its addresses
  begin `tsalt1`, so a site that copied them was refused with the reason `network` at its first code. **If your
  `createConnect`, `createServerConnect`, `connectEvm` or `RelayClient` names `devnet`, write `testnet`.** The example
  site's default (`SALTIX_NETWORK`) is `testnet` too, and a test holds each page to the kind the release's pins name.
- connect: **a website on Ethereum, Arbitrum, Base and other EVM networks signs with its visitors' Saltix** (Saltix
  70-evm-for-apps §10; [docs/evm.md](docs/evm.md#on-a-website)). `connectEvm({ network, relays, chains })` gives the
  address and signatures by a code for each request — a QR code on a computer, a link on the phone itself —, and
  `provider({ rpc })` is the EIP-1193 provider a mini-app has, announced by EIP-6963. The visitor connects this browser: the
  page keeps a key for its origin and signs its requests with it. The package's dialog shows them, or a look of your own
  (`show`); `disconnect()` forgets the address and the key. The connection to a relay's slot is one module for this and for
  *Sign in with Saltix* (`slot.ts`), whose behaviour is as it was.
- server: **whoever writes to an account a Keystone holds reads whether it is protected** (`person-keys.ts`, `enrolls`;
  Saltix 68-protected-key-accounts §7): the enrollment such a device signed is the account's word only while the
  account's protection is off, so its record is now held to who the chain says signs for it, as a person's is, and
  refused `protected` where the protection is on — whoever holds the device alone could have made it. A record a block
  ahead of the header read is judged once more under the next. A program that seals to nobody but its app's users is
  not concerned.
- server: **a member's proof the account's own key signed is asked about at the chain like any other**
  (24-app-studio §2a; 2026-12-29). `NamedView.speaks` took it on its signature alone. An account whose key a signing
  device holds can be given a second key (Saltix's *second protection*, on no network yet), and then the first alone
  speaks for nothing: whoever stole the device would have been let into a private app. Nothing changes for your server
  but one read of the chain where such an account comes. The SDK carries the chain's client of that rule
  (`vendor/salarium-client`): `memberProof` always says whom to judge, `signer` takes `"ethereum"` and may answer
  `protected`.
- connect: **a request the person cancelled in Saltix ends its code at once** (Saltix 19-connect §4 step 3, §14.1;
  2026-12-28). Saltix now tells the page (`ConnectDecline`, first byte 7): the client ends the code the wallet read —
  the slot closed, nothing kept — and shows a fresh one, where it used to say "continue in Saltix" for three minutes.
  Your page hears it as the `refused` event with the reason `declined`, followed by an `offer`; the standard dialog
  says "The sign-in was cancelled in Saltix. To sign in, start again with the new code." Taken only for the code on
  the screen, read, before the wallet's reply: anywhere else it is ignored, so nobody who merely saw the code can
  take a login that is on its way. In the server-held mode `take` answers `{outcome: "declined"}` and keeps the
  offer; a `Courier` of your own passes `{kind: "declined"}` on. `decodePayload` reads `{kind: "declined", at}`,
  `encodeDecline` writes one for a test. Telemetry: `connect_declined {ms}` (from the reading to the no),
  `connect_payload_ignored {reason: "declined"}`. A wallet of before it sends none, and the three minutes hold.
- connect: **the page's slot is its own by a word of the relay's, and a slot it ends is closed** (Saltix 19-connect
  §14.1, 09-relay §10.3 steps 6b–6c; 2026-12-28). A phone's browser behind the wallet loses its socket with no close;
  the relay counted that connection the slot's holder for a minute and a half, refused the page its own slot
  (`sid_taken`), and the wallet's reply and grant went into it. The client now asks for the slot's word with its first
  opening, keeps it with the kept slot and brings it with each later one: the slot is taken on a new connection at
  once, and the relay gives what the page has not — after the last payload it took, or everything the slot holds to a
  page loaded again. It asks the relay over the slot's connection every minute and the moment the page is in front
  (`wake()`), and lets go of one that says nothing for 3 seconds (`ALIVE_MS`). Every slot it ends is closed at the
  relay (`link_close`): a wallet that comes later hears `delivered: false`. Nothing changes against a relay of before
  the word. Telemetry: `connect_open {word}`, `connect_link_silent {word, hidden}`, `given` on `connect_reconnect`
  and `connect_resumed`, `connect_slot_lost`.
- connect: **a page loaded again in the middle of a sign-in keeps to it** (Saltix 19-connect §14.1; docs/agents/sdk.md,
  2026-12-27). `connect.offer()` resolves on a resumed read code — its session begins with `seen`, and the promise
  waited for an `offer` that never came. The 3 minutes a read code waits for its login count from the reading, not
  from each load, and begin anew once at the wallet's reply; a code past them is not replaced while what the relay
  handed over is with the server. A kept code the wallet holds stays the page's where its relay does not answer on
  the load (`reconnecting`, opened as a dropped slot is) instead of giving way to a fresh one at the first failure,
  and a server-held slot lives its offer's 5 minutes at the server, not the relay's 30. Telemetry:
  `connect_resumed {seen, link}`, `connect_seen_expired {ms}`.
- grain: **a write counts against the app's allowance from its opening** (`AppFolder`; Saltix 65-cloud §7.2). Several
  writes opened at once each passed as the only one, in Saltix on Android and in the folder `grain dev` plays; now the
  one that no longer fits is refused `4100` with `needs`, and `grain.files.usage()`'s `room` says what is left beside
  the writes under way. And a file of the folder read at its reserved path carries what the bundle's files do, the
  Content-Security-Policy with it: a page or a worker made of one reaches the manifest's origins alone.
- cli, grain: **a site is read by the reader Saltix opens it by** (Saltix 67-sites §3 to §5; docs/decisions.md,
  2026-12-25, *One reader of the network's sites*). `grain dev` and `grain lint` ask the chain's client what an address
  under `.salt`, a site's mark and a path are, and `grain dev` what every file of a sealed app is served as and with.
  The command had rules of its own, and they had parted from the reader's: fonts, sounds, films, `.webmanifest`, `.txt`
  and more were served with no type, which a browser told not to guess does not play or show; a site's pages lacked the
  words that keep them out of other pages' frames and their address from what they ask; and a path with a broken escape
  (`/%zz`) stopped `grain dev`, where a site answers it with its own page for what is missing — any app's `grain dev`
  answers it 404 now. A link with such an escape is told by `grain lint` as one that leads to no file. **Removed** from
  `@saltix/grain/rules`: `sealedCsp` — what a sealed app's files are served with is `siteHeaders(module, connect,
  null)` of `@salarium/client`. The protocol page of sites says what an author meets when the web version of Saltix
  shows a site in any browser (67-sites §9), and a new site's `AGENTS.md` and README give its link beside its address.
- vendor: the chain's client of Saltix `e2a2e7444` — it reads the network's sites: an address under `.salt`, the mark
  that makes an app a site, what a path of one is answered with, and what a file is served with and as (`siteAddress`,
  `siteUnder`, `siteMark`, `sitePages`, `siteTable`, `siteHeaders`, `siteType`, and `bundleEntries` to unpack a bundle
  by). The three operations of an account's recovery changed form with the keepers' receipts; the SDK calls none of
  them. `grain` still reads a site's mark by rules of its own: its move onto the client's reader is the change after
  this one.
- build: **each package's build starts from an empty `dist`** (`prebuild`; Saltix's docs/decisions.md, 2026-12-25).
  The compiler removes nothing, so a module whose source was gone stayed built — `discovery.js` after the change below
  — and went into every copy made of `dist`, while a test of a removed module could still pass where it had been built
  before. Nothing changes in what a build of a fresh checkout holds.
- server, cli: **the SDK's own finder of relays is retired** (Saltix 41-transport §18.7; docs/decisions.md and
  docs/agents/sdk.md, 2026-12-25). Relays are found by the chain's own client alone (`reachChain`, `found.ts`). The
  finder the SDK had for the network before read tickets of version 1, which no relay of the chain writes, towards
  relays nobody runs: every way into it ended in *has not moved yet* or in silence. **Removed** from
  `@saltix/grain-server`: `RelayFinder` and `FinderOptions`, `RelayReport`, `RelayTry`, `RelaySource`, `TicketDrop`,
  `NoRelayAnswered`, `releaseBehind`, `TICKET_ADVICE`, the caches (`RelayCache`, `memoryRelayCache`, `fileRelayCache`,
  `projectRelayCache`: a project's `.grain/relays.json` is read and written no more, and may be deleted),
  `publicGateways` and `PublicOptions`, `GatewayOptions` with `RelayGateways`' `ready`, `finds`, `refreshed`, `report`
  and `genesis` (its third argument is gone: it calls the relays given, and one added by `add`), `checkGivenRelay` and
  `GivenRelayRefused`, `endpointText`, `pinMismatch`, `entryPoints` and `releaseGenesis` with the entry points of the
  network before, `ticketsKey`, `sealTicketsAnswer`, `openTicketsAnswer` and `TICKETS_SEAL_DOMAIN`, the finder's
  constants, and `ChatServerOptions.relayCache`. `PROBE_TIMEOUT_MS` is `NAME_LOOKUP_MS`. **`grain`**: `--network` is
  gone; a command of the registry goes to `--node` — a development registry's — or says what has not moved, whatever
  relays are named (`--relay` is the chain's, and `--node` with it is refused); `grain doctor --node --json` gives no
  `relays`. The help says what `--relay` takes since the change before this one — a pinned line or an access code —,
  where it still said the chain's commands took the pinned form alone and that `grain doctor --json` printed tickets.
  **`ChatServer` on a registry** (`node`, `wallet`, `endpoints`): the registry's own word is its network's; `relays`
  given are read by nobody there and said once (`chat_relays_unread`, a warning: their number and what named the
  registry), where they were checked and then passed over; a developer key of another network with nothing that names
  a registry refuses the start at once (`chat_wrong_network`, 78), and a registry named with no way to it is
  `chat_no_relays`. What stays of the finder's file is `endpoints.ts` (`endpointOf`, `publicHost`, `vettedEndpoints`,
  `systemLookup`); `relaysFromEnvironment` and `updateAdvice` stand in `chain.ts`; tickets of version 1 are still read
  where a registry's own node names its relays by them (`relaysOfNode`). The protocol page of relays says who finds
  them now, and the Connect page where a site's proxy takes its relays from (`.grain/chain.json`).
- server, cli: **a relay's ticket taken from a person** (Saltix 41-transport §18.6, §18.7; docs/decisions.md,
  2026-12-25). A computer whose network blocks the release's entry points and that found no relay yet — a project
  cloned there, a server set up there — had no way to its first look. `--relay SALARIUM-RELAY:…`, `SALTIX_RELAYS` and
  `ReachOptions.relays` take an access code now, the text Saltix shows in its network settings: the chain's client
  reads it with nothing asked (`Light.relayTicket`), its relay is kept before the others found and the start begins
  by it (`FoundRelays.given`; `ChainEvent`'s `relays_given`, counts), and the look behind the first task proves its
  license or lets it go. A ticket names a relay found: beside it the lines given stand, and with it alone the
  release's entry points. One that is none to use stops the start by its place and why (`ChainRelayRefused.reason`:
  `form`, the client's `encoding`, `signature`, `network`, …, or `endpoint`, `pinned`, `private`; exit 78,
  `chat_relay_refused` with the reason), and no error, log or suggested command carries a ticket — `relayWords`
  leaves them out, a command keeping the relay in `.grain/chain.json` at once. `ChainRelayRefused`'s message for a
  text that is neither form names both.
- server, cli: **an old start behind a found relay has its witnesses** (Saltix 41-transport §18.5, *a blocked client's
  witnesses*; §18.7). Behind a network that blocks the release's entry points the SDK read the chain through a found
  relay, and a start older than the network's weak-subjectivity period — a project opened again after days away, an
  app's server that was down — was refused there (`witnesses`): a found relay is no witness, and the entry points,
  which are, could not be asked. They are asked through the found relay's pipe now (`pipe.ts`, `pipe`: `GET /_pipe` at
  the found relay under its pin, `transport_open` naming the entry point by its node's key; the TLS inside is the
  SDK's own with the entry point, under the entry point's pin, so the relay between reads nothing and answers nothing
  in its place) and, where the pipe gave no answer, by themselves — one relay is one witness whichever way it is asked
  (`pipedAsk`). The release's entry lines carry each relay's node key for it (`…#<pin>=<node key>`; `chain-pins.ts`,
  written by Saltix's set-chain-pins script), `ReachOptions.relays` takes the same form, and `reachChain` gives each
  found relay's place the entry points as that relay carries the computer to them (the client's `FoundPlace.pins`).
  `relayRequest` carries a request through another relay's pipe where its endpoint says so (`RelayEndpoint.through`):
  one connection to a piped relay under the node key its pipe was asked by, kept for the next question, the pin of
  each of the two checked before a byte of a request is written; a pipe that gave no connection is `PipeRefused`, with
  the relay's word for it. How an entry
  point stands through a found relay is told once until it changes (`ChainEvent`'s `pin_piped`, its `refusal` where
  the pipe gave no answer), and a command's log has it as `chain_pin_piped`. Nothing changes where an entry point
  answers. Not built: a ticket taken from a person.
- server: **a program with an account of its own is shown by a name of the network, or by an address under one** —
  `@helper.anna` in the place of a bare address (Saltix 09-relay §1.5, a profile's version 3;
  [docs/protocol/relays.md](docs/protocol/relays.md#what-an-address-is-called-profile_put)):
  `RelayClient.present({ firstName, shown: { name, label } })`. The first name may be empty there, since the address
  says who it is. `shownByOk` says whether a relay takes it, by its form alone: that the name is the account's, or that
  the address leads to it, each app proves for itself and shows nothing it could not. A profile that names none is
  byte for byte what it was.
- server: **no relay's word ends a program, and no relay's clock cuts it off from the others**. A relay's first words
  that were none (`hello` with a key or a nonce that is not base64), a frame that was no object (`null`), or a refusal
  dated by no number ended the program that heard them: an app's server, or an agent. And the first relay's clock dated
  the address's record, its aliases' and its profile for as long as the program ran, so that a relay whose clock was
  wrong, or that lied, left them dated where every other relay refuses them. Such a hello is no relay's now and the next
  one is taken, such a frame is passed over, and a date a relay gave counts only where the clock of the relay being
  registered at would take it: elsewhere the record is signed anew by that relay's own time.
- server: **a server gives addresses under a name** — `vanya.my_shop` to a customer, with no transaction and no fee
  (Saltix 59-zones; [docs/protocol/addresses.md](docs/protocol/addresses.md)). `giveAddress` signs an address by the
  secret of the name's zone, puts it at a relay and gives back the count to keep beside it; `null` in a target's place
  takes it back. `readAddress` asks two relays, believes the later record, and answers null, never "nothing", where
  nobody gave an answer that holds. The key is the server's own, the one it was paired by: the app's owner lets it give
  the addresses in Saltix, on the name's page, and nothing is copied. `zoneKey` is the public key a key file's account
  names (`set_zone`).
- connect: **a code the page replaced is still heard** (Saltix 19-connect §14.1, *A replaced code listens on*). The
  page learns that Saltix read its code from one notice. Where that was lost on its way, the code changed under a
  person who was already signing — with a signing device the signature alone takes longer than a page's minute —, the
  client closed and forgot the old slot, the relay kept it parked and told the wallet *delivered*, and the wallet
  waited for a page that could not answer. A code replaced unread now listens on for 3 minutes (`SEEN_WAIT_MS`; three
  codes at most, `RETIRED_MAX`; in the server-held mode within the offer's life at the server), and the wallet's word
  on it makes it the page's code again: a `seen` event with that code, then the login. A code read ends every other
  replaced one; a refusal, `renew()` and `stop()` close them all. Nothing to change in a page that draws what the
  events say; the dialog draws the code of its `seen` event, which it left as the last `offer` had it. Telemetry: `connect_seen {replaced, behind}`, `connect_offer_expired {listening}`,
  `connect_payload_ignored {replaced}`.
- server, cli: **`grain publish` buys the app's name with nobody told which before it is bought** (Saltix 55-issuers
  §5.6; from protocol version 16). Whoever heard of a free name — the relay asked whether it is free, or whoever read
  the purchase on its way — could buy it first. Whether a name is free is looked up here now, among the marks of the
  names that are not (`freeName`); its price is paid for a commitment that says no name, and the name is taken a minute
  and a half later. The purchase is kept in `.grain/purchases.json` until it ends, so a run cut short is finished by the
  next and pays nothing twice, and a name another account took meanwhile gives its price back. `grain show` and
  `grain doctor` say of a free name that it is free with no relay asked by it. Before the version names are bought as
  they were.
- server, cli: **an app's server connects where its chain's reads go** (Saltix 41-transport §18.5, *a pin
  comes first*; §18.7). The SDK read the chain through the relays found beyond the release's entry points, and its
  messenger's connection still dialed the entry points alone: behind a network that blocks them an app's server
  knew the chain and served nobody, and `grain publish`'s console gave up after its eight seconds and went on by a
  code. A reach says the order now (`Reached.round`): the entry points in an order drawn anew, then the found relays —
  and the found ones first, the one that reads at their head, while a found relay reads the chain: the entry points'
  silence is waited for once, by the chain's reads. `RelayClient` takes its first endpoints from a function asked
  before each round (`RelayOptions.preferred`), and an app's server of the chain (`ChatServer`) and the console dial
  by the reach's. Nothing changes where the entry points answer, or where relays were given: those alone are dialed.
  The agent's own connection takes this with its next copy of the SDK.
- server: **a gateway call goes to the address its relay's name was checked at** (Saltix 41-transport §18.5: a name
  found at a public address is dialed there, and looked up nowhere again). `RelayGateways.add` built each endpoint
  anew from its URL, its pin and its key, and left out `address` — what a look for relays checked the name at —, so
  every call of the wallet interface through a relay found by a ticket had the name looked up again and went
  wherever it then pointed. The address is kept, as `RelayClient` and the chain's reads keep it; an endpoint given
  with none is dialed by its name, as before.
- server, cli: **the chain is read through the relays found beyond the release's entry points** (Saltix 41-transport
  §18.5, *On the new chain*). A computer whose network blocks the entry points had no way to the chain:
  `grain publish`, an app's server and the agent asked them alone. `reachChain` now hosts the look of the chain's own
  client (`found.ts`, `FoundRelays`): beside a read that came, once a day, it asks the relay that reads for other
  members' relays, each proven by its license's record, and keeps them with what the client holds — inside what
  `Reached.save` gives, so `.grain/chain.json` and a server's kept chain carry them with no caller changed, and an SDK
  of before reads such a file as a client's state that does not read and starts from its checkpoint. They are read
  through only where no entry point answers, and never beside relays a person gave (`--relay`, `SALTIX_RELAYS`): those
  alone are asked. A relay is read at an endpoint that names a public address — a name looked up as the answer is
  taken, every address of it public, dialed where it was found (`vettedEndpoints`, the finder's rule in one function)
  —, its pin read as the chain's client writes one, `0x` first, and kept as the SDK's endpoints carry it, bare (a pin
  written any other way is no pin; the reading is held to the answer the client's own vector gives a look,
  `client-tasks-v1.json`, which the public repository now carries a copy of); an endpoint two relays name is one
  place; the relay last read through begins the next start, so the entry points' silence is waited for once; a look is
  made again an hour on while a found relay reads. `Reached.place()` is no number where a found relay reads,
  `Reached.found()` gives their endpoints, and `Reached.others()` is the reach `grain publish` opens an app back
  through — the other entry points, the found ones behind them (it built that reach itself, of the entry points
  alone). The app's relay passes a path's query, which a look's `/_tickets?key=` needs. Not built: witnesses by a
  found relay's pipes (a start older than the period behind such a network has no witness), a ticket taken from a
  person, and the messenger's connection, which dials the entry points as before.
- cli: **a call with a key file carries the nonce read before the registry.** It read the registry first and the account
  second, so a call of another command that landed between the two was sent under the new nonce with what the registry
  held before — a profile twice at one revision. The account is read first now (`accountNow`), in `sendSettled`,
  `publish` and `retire` alike: such a call is refused by the pool for its nonce and built again. `serial.test.mjs`
  holds the moment on purpose; it was met by chance, two `grain profile` at once on a busy machine. The registry's
  commands only (`--node`).
- cli, server, docs: **the words name the screens Saltix has.** Where a command says what to do in Saltix it says it as
  the app is today: an app is made by **Apps → Create → Mini-app** (it said "My apps → New app"), a computer's code is
  scanned on the app's page, **Servers → Scan** ("My apps → Pair a server"), and an app is deleted there, **Danger zone
  → Delete for good** ("My apps → the app → Retire"); members and who may use an app are the page's **People**. So say
  `grain pair`, `publish`, `status`, `retire`, the help, the `AGENTS.md` a new project gets, a server's refusals
  (`ChatKeyNotRegistered`'s remedy on the chain of names) and the guides; `first-app.md` shows what `grain pair` prints
  today. The guides of payments, chats and support (`docs/payments.md`, `docs/chats.md`, `docs/support.md`) open with
  *What is on the network today*, as `first-app.md` does: no payment yet; an app's chat and its console work, a key
  named in the app's own documents where a guide says "registered"; the Connect profile and its support contact being
  moved. No command, flag, field or code changed. The words of the registry's commands are as they were.
- grain, server, cli, docs: **an app is written by its address, an account by its name** (Saltix 67-sites §3, §3.1).
  One name is both: `@anna` is who, `anna.salt` is where. New in the page's module and in the server's package alike:
  `appAddress(name, start?)` — `my-shop.salt` for `my_shop` — and `appLink(name, start?)`, the link that carries the
  address where no Saltix may be, `https://saltix.io/open#my-shop.salt`: the app where Saltix is, and where it is not a
  page that shows the address and says where Saltix is had; the address stands after the `#`, so no server is told
  it. Every word the SDK prints says an app so (`appWritten`): `grain init`, `status`, `pair`, `publish`, `console`
  and a server's refusals — `published: my-shop.salt v3 …`, where it said `@my_shop` —, and `@name` stays where the
  sentence is of the name as a holding: whose it is, that it is free, that it carries no app. `grain publish` ends
  with the address and its link. A project's page gives `appLink(SLUG)` with the address as the link's text, where it
  gave `slugLink(SLUG)`. **Nothing a project calls is taken away**: `slugLink`, `chatLink` and every `salt:grain/…`
  form are read by every Saltix as before, and are what one program hands another. A script that read `@name` out of
  a command's words — a `detail` of `grain status --json` among them — reads the address there now; no field and no
  code changed. And a command reads what it shows: `--slug` and `--app` take `@my_shop` and `my-shop.salt` as the name
  `my_shop` (`typedName`). Rule 13 of a project's `AGENTS.md` and the brief Saltix copies for a coding agent say the rule. Saltix
  for Android writes an app by its address and takes the link from 0.4.92. The link is held to its own vectors,
  `address-links-v1.json`, by which Saltix and its site read it: a format the apps share, which this repository now
  carries a copy of beside the protocol's (`scripts/vectors.mjs`'s `APP_FORMATS`).
- vendor: the chain's client of Saltix `b0530fc43` — it finds relays beyond the ones a release pins and reads a relay's
  ticket (`Chain.relays`, `Light.relayTicket`), lists an account's names, each proven its own (`Chain.names`), and
  judges what is public over IPv6 as the nodes do. The operations of a protected account's data and of its recovery
  changed form; the SDK calls none of them. The SDK's own look for relays still reads the first tickets' form: its move
  onto the client's is the change after this one.
- server: **`publicHost` is the node's rule as it stands** (Saltix 41-transport §18.4), held to the hosts of
  `relay-tickets-v2.json` as the node's own writing of it is. Of IPv6 a host is public only where the registry gives
  its address out to be reached from anywhere — 2000::/3 without 2001::/23, 2001:db8::/32 and 3fff::/20: the rule had
  named what is not public, so a translator's local prefix (64:ff9b:1::/48), Teredo and all of IPv6 that has no
  meaning yet passed for public, and a ticket naming such an address would have been probed. A name with a `%` is no
  public host either, as the node has held since its endpoints' rule. The SDK had read the first tickets' list alone,
  written before both.
- server, cli: **a name's address is one function**, `saltHost(name)` — `my-shop.salt` for `my_shop` (Saltix 67-sites
  §3) —, for whatever tells people where an app or a site opens. `grain init` and `grain publish` say the address of an
  app as they said a site's: Saltix 0.4.90 and later opens either there.
- server: **a relay's endpoint is a base** (Saltix 41-transport §18.13): each request to a relay goes under its
  endpoint's own path. Every relay's endpoint has the path `/` today, so nothing changes with them; a relay's second
  entry, for networks that let out the web's ports alone, stands under a path only its record says and answers `404`
  past it. The path is a secret of whoever was given the record: no log line and no error carries it. The development
  relay keeps the same rule: its files stand under its endpoint, `/relay/_file/<id>`, where they stood at the root of
  its port. Whoever asks them by the endpoint `endpoint()` gives, as the SDK does, changes nothing.
- server: **a call of an app's is read back once** — `publishApp`, `fundApp` and `retireApp` read the record straight
  after their call applied, by the chain's client, which shows what it saw applied whichever relay reads then; the loop
  that asked the record again every second is gone. A record that does not show the call is refused as before,
  `call_failed`, its reason `the record does not show the call`.
- vendor: the chain's client of Saltix `6391075a7` — after a wait that ended `applied` no read and no list of an
  address's own shows the state before that block, on every relay `Turns` passes to and across what a client saved;
  a witness whose kept connection had lapsed is asked once more; the Recovery records of an answer are read together.
- cli: **a site at a name's own address** (Saltix 67-sites; [sites](docs/protocol/sites.md)): `grain init --site` makes
  one — three pages, one style and the mark `public/site.json`, by which Saltix's browser opens the app as pages at
  `my-shop.salt` —, `grain dev` serves it by the browser's rules (a path without `.html`, a folder's own address, the
  page for what is missing), `grain lint` follows every link of its pages and stylesheets and names what a site may not
  load — a script, a style or a font of any other host, a picture of one its manifest does not name, a frame — and a form
  that would be sent nowhere, and `grain publish` says its address. `grain dev --check` drives an app's
  page and says so of a site; a bundle takes one hidden name, a site's Connect profile, `.well-known/salarium-connect`,
  which `grain connect-profile --origin https://my-shop.salt` writes there, asking nobody.
- cli: `grain lint` refuses an origin under `.salt` among `entry.sealed.connect`, an app's and a site's: nothing answers
  there, and Saltix asks nobody for it.
- server: **bytes kept as they are by an account of the network** (Saltix 26-archive §5; docs/app/release.md, *From the
  nodes* — what the app's releases lie on the nodes by): `uploadKeptBytes` uploads and pins what is public, or sealed
  already by its caller, up to the relay's own bound, and answers its id and its pin; `uploadKeptFile` is it over a
  sealed file, unchanged to whoever calls it. A reference no reader would take is refused before a byte is sent.
- vendor: the chain's client of Saltix `082caf56d` — it takes no removal of a committee list's members on the release
  keys' word past a quorum of the list's weight, and keeps that weight across its starts (what a client saved before
  is read as it was). The module alone changed: nothing a program calls did.
- vendor: the chain's client of Saltix `a61f00682` — `Turns` tells its host each change of how the client's newest
  header is held to be the chain's newest (the event `head_held`: by the clock, by so many pins, or by none that
  answered), and a read says how its own header was held (`held`).
- server: a task on the chain that ended because the relays are behind what this computer has already seen says so
  (`chainFailure`), and no more that an answer did not pass its check.
- server: **what a kept file's pin names, counted again of its reference and its plaintext** (Saltix 48-agents §23.3 —
  an agent brought back from its backup as itself renews and lets go the pins it made before, with nothing sent
  again): `keptFileOf(ref, plaintext, module)` makes the sealed bytes again under the reference's own key and nonce
  (`sealUnder`, which `sealFile` now seals by under fresh ones) and answers their size and their data root as the chain's
  client counts it; a plaintext that is not the reference's, and a file sealed a piece at a time, are refused.
- server: **a file kept past its relay's days by its uploader's own account** (Saltix 26-archive §5, §18; 48-agents
  §23.1 — what an agent's backup is kept by): `uploadKeptFile` seals and uploads a file as `uploadFile` does, has the
  chain's client count its data root a piece at a time and make its pin for its days past the chain's day the client
  reads of a clock, signs it with the account's key here and hands it to the relay (`file_keep`), resolved with the day
  it counts to (`file_kept`); `pinAgain` renews a pin or lets it go (`pin_put`, `pin_stored`); `RelayClient.keepFile`
  and `putPin`, one at a time, refused by the relay's word (`KeepRefused`, `unsupported` from a relay of a release
  before it among them). Who keeps a file is one value, `KeepAs` (the account's key, its address, the chain's client
  and clock), and its days an argument of each call. **A file reference names whose pin keeps it**: `FileRef.owner`,
  the JSON form's `"owner"` (Saltix 09-relay §10.5.2), the uploader's address — `uploadKeptFile` sets it, `fileRefProblem`
  refuses one that is no address (`owner`) —, and a reference that names one is downloaded with `?account=<owner>`,
  by which any relay serves a kept file it does not hold from the network's archive. The development relay takes both
  as far as it can hold a pin: the file its connection uploaded, its blob, its size and its signature; and a file whose
  relay's days it is told are over (`daysOver`) it serves only to a reader that names its uploader while the pin
  stands. No pin's bytes, no data root and no day are made here: the chain's client's `filePiece`, `fileRoot`,
  `filePinMessage`, `filePinSigned` and `clockDay` are asked.
- grain, simulator, cli, docs: **each person's data in their own cloud — `grain.files` and `grain.db`** (bridge version
  5, Saltix 12-grains §5.3, 65-cloud §7; the owner's word of 2026-12-21 that an app's data of a person is kept in that
  person's cloud, never with the app's owner, as a lotto's tickets are each player's). `grain.files`: files up to 2 GiB
  in the app's own folder of the person's cloud — `put` in pieces of 1 MiB through `window.saltix.write` (binary
  messages), `url` and `read` at the page's own origin (`/.well-known/saltix-files/…`), `list`, `move`, `remove`,
  `pick`, `usage`, `allow` (the wallet's sheet: 1, 2 or 5 GiB past the 100 MiB an app has unasked), a path in NFC;
  `grain.cloud.pick` and its tokens. **`grain.db`**, a database of the person's own on those files: collections of JSON
  records (256 KiB, ids of 1–128 bytes), indexes, queries (equality, a range or a prefix, an order, a limit, a cursor),
  `batch` whole or not at all, `watch`; it answers from the page's own IndexedDB at once and keeps each device's log
  and the snapshots that fold them in the app's folder — of two writes of one field the higher stamp of a hybrid logical
  clock stands, a deletion stands against what is stamped below it, a log is never written again with other words, a
  device holds another's logs every one up to a number, a snapshot past 32 logs removes only what it read, and a
  deletion's mark is folded away after 90 days. `@saltix/grain/rules`: the bridge's version 5 (methods, taps, the
  `storage` permission, rates), a name and a path held to `vectors/cloud-names-v1.json` by the text rule's fixed list
  (`nameCharRefused`, held to the server's `refusedChar` for every code point), the allowance, a write's pieces,
  `AppFolder` and `DevFiles`. `GrainError.data` (`needs`, past the allowance); codes 4404 and 4507. `grain dev` and
  `npm run dev` play the person's cloud in memory; the simulator opens the pickers and the allowance's sheet. Rule 12 of
  every app (`appRules`), AGENTS.md's *Each person's data*, the guide, README, the protocol's page and how-it-works say
  it. 19 tests of the rules, 7 of the files, 16 of the database (three devices agreeing in any order of their logs).

- docs, cli, simulator: **the wallet's controls are `⌄ | ⋯` for an app of the network, which Saltix keeps running**
  (Saltix 12-grains §7, amended 2026-12-20): Minimize, then ⋯, whose sheet holds Close first; `⋯ | ✕` for a draft, in the
  same box, so `grain_info.controls` and the `--saltix-controls-*` variables are as they were and no page changes. The
  system's Back goes through the page's history first, then minimizes the app. **And an app keeps running until it is
  closed** (§7, 2026-12-19), which the SDK said nowhere: minimized or left, its page runs on, told `visibility {visible:
  false}`, drawn nowhere, its camera and microphone ended, what it asks of the person waiting, and comes back as it was,
  never loaded anew; at most four run at once; its sound is one of the phone's. AGENTS.md, every project's AGENTS.md
  (`fullScreenRules`), the guide, README, *Designing for Saltix* and the protocol's page say both; `grain lint` names
  what a tap under the controls does. The simulator plays it: ⌄ hides the page, untouchable, and tells it
  `visibility`, *Open it* brings it back; Close is the mock sheet's first row; Back past the page's history minimizes;
  its *Hide* and *Show*, which told the page it was hidden while it stayed drawn and touchable, are gone.

- server, docs: **files past 4 MiB, and files sealed a piece at a time** (Saltix 09-relay §10.5.2): `downloadFile`
  read every file's answer under the bound of a relay's answers of other kinds (4 MiB) and refused every file past it —
  an agent took no archive, PDF or photo larger than that from its owner. It now reads up to the ciphertext the
  reference names. `downloadFileTo(ref, own, path)` takes any file to the disk, never whole in memory: a file Saltix
  sealed a piece at a time (`piece`, 1 MiB; up to 2 GiB) a piece at a time, each opened by itself before a byte of it is
  written, the hash held to the reference's at the end; a stream cut short goes on with `Range`; a relay that gives what
  is not the file (`NotTheFile`: another length, a piece that does not open, a hash) is not asked again, nor for what the
  disk refused, thrown as it came (`ENOSPC` where there is no room); nothing is left at the path unless it is the file
  whole; a relay that keeps the file no more is `FileGone`. `FileRef.piece`, its JSON form, `openPiece`, `sealPiece`, `piecesOf`,
  `sealedBytesOf`, held to `vectors/file-pieces-v1.json`; the Borsh form and a grain's chat refuse a file sealed a piece
  at a time. The development relay answers `Range` and can cut a download short (`fileGetHook`). A test of a relay that
  always shows a later profile no longer counts on the clock standing still between a refusal and the signing.
- grain, simulator, docs: **the camera, the microphone and the location** (Saltix 12-grains §6.1; bridge version 4):
  a page asks as any page does — `getUserMedia`, `geolocation` — with the kind in `grain.json`'s `permissions`, and the
  wallet asks the person on its own sheet (*Allow*, *Only this time*, *Don't allow*), keeps the answer for the app and
  ends every capture as the app leaves the screen. `grain.permissions.state()` says where each kind stands (`granted`,
  `ask`, `denied`, `undeclared`) and the `permissions` event a change the person made in the app's Access;
  `ACCESS_BRIDGE` is 4. The simulator answers `grain_permissions` from the loaded manifest and speaks bridge 4.
- server, docs: **another app's chat used by a program with a key of its own** (Saltix 48-agents §21): `AppChatUser`
  opens an app of the chain by its name, issue and server keys — its key in the app a wallet's of the program's grain
  secret (`appChatKey`), registered as a grain alias with its app —, asks and takes the spec by the wallet's rules,
  sends a command, words or a card's button, each held to the spec first (`AppChatRefused`), and waits for the app's
  card past its `working` one; every message held to the app's document of server keys by `namedChatMessageProblem`.
  `RelayClient` speaks as grain aliases (`alias`, `unalias`, `send`'s `as`, a frame's `to`, the `alias` event), and the
  development relay holds them as a relay does. `namedApp` says the name's issue and whether the app is open to all.
  docs/chats.md says how. 21 of 21 mutants caught.
- server, cli, docs: **an app's chat answered by the agent that keeps its program** (Saltix 48-agents §20):
  `agentAnswer({ text, user, lang })` hands a person's words that no command fits to the agent, which answers them as
  the app where its owner lets it answer anyone, and resolves with the answer to send or why there is none
  (`owner_only`, `limited`, `late`, `no_agent`, `failed`) — never a throw for the agent's sake, at most 100 seconds.
  Tools and answers share one link over the program's standard input, whichever began it; the handshake always says
  `tools`. A program the agent keeps is told so by `SALTIX_AGENT_PROGRAM`, which the SDK takes out of the environment as
  it loads: one run in a terminal, by a service or under a test is told `no_agent` at once, and a program it starts is
  kept by none. A tool for guests is offered to the app's people too, its asker `{ kind: "app_user", program, user }`.
  A changed list is told only once the agent asked for the first. AGENTS.md, docs/agents/app.md (with the handler) and
  every project's AGENTS.md say so. 36 of 36 mutants of `agent.ts` caught.
- server, cli, docs: **an app's program tells the agent that keeps it, and serves it tools** (Saltix 48-agents §18, §19):
  `agentNews(text)` writes a line of news its owner reads as a card; `agentTools(tools, { name, version })` serves the
  app's tools by MCP over the program's standard input and output, each held to the agent's bounds as it is given, the
  owner's alone unless `guests: true`, each call handed who asks — the owner, or a guest by the address a relay proved —
  from the agent's word in `_meta`, never from the model's arguments. Every project's AGENTS.md says so (*An agent that
  keeps your program*), and so do AGENTS.md and docs/agents/app.md, with an example.
- server, cli: **an app's chat program starts on the Salarium chain by its paired key alone.** `ChatServer.start` with a
  key of the release's network reaches the chain by itself — the chain's own client, the release's entry points or the
  `relays` given —, reads the app's record there and serves its users and its team; it looked for the removed registry,
  so the program `grain init` writes, `examples/hello-grain` and `examples/support-agent` answered nobody on the
  network. What it goes on from at its next start it keeps in a directory (`state`: the project's `.grain/`, or a
  supervisor's `STATE_DIRECTORY`). A start that fails says what to do and names no relay by its address; a key of a
  network founded before this release, or a relay given that is none, is the setup's (78). A server whose key is not the
  first its app names says that Saltix 0.4.66 and earlier writes to the first alone (`chat_not_first_key`). On the chain
  `proposals` is left unread: `grain publish` proposes each version itself. The guides, every project's `AGENTS.md` and
  `grain doctor` no longer say that an app's chat with its users waits for its part of the network: it has been there
  since Saltix 0.4.22.
- cli: **a page's project gets a chat by one command**: `grain init . --chat` adds the program that answers the app's
  chat — `chat.json`, `chat.mjs`, `server.mjs`, its test, and what `package.json` needs to run it — beside the page and
  changes nothing of it; a file that is there already stops it before anything is written, and a script of the
  project's own stays. A project was either a page or a chat, and an app with both was put together by hand.
- cli: **`grain draft` makes an app to show before it is published** (Saltix 48-agents §17.1): the very package
  `grain publish` would bring, in files — its manifest, its sealed page, its icon —, checked as `grain lint` checks it,
  with no key, no name and no connection; `--json` says the name and the files for a program. An agent on its owner's
  computer shows it to them in Saltix.
- server: **a program with an address of its own says what it is called** (`RelayClient.present`, `account-profile.ts`;
  Saltix 09-relay §1.5): people's Saltix shows its chat by that name, where it showed a bare address. The name is signed
  by the address's key, put at each registration, signed again every week and past a later one a relay keeps, and asked
  no oftener than a relay takes one; `accountNameOk` is the network's rule of a name, held to its vectors, and
  `accountNameOf` the nearest name to any text. The development relay keeps them (`profiles`). An app's server needs
  none: its app's name is the chain's.
- server: **a program with an address of its own writes to people on the Salarium chain** (`person-keys.ts`, `RelayClient`'s
  `people`): a person's messaging key is taken from their record at the relays held to who the chain says signs for the
  account, with no key event log, which this chain's relays do not keep; an account's whose key a Keystone holds by the
  enrollment it signed. Before, such a program could seal nothing to a person's account here.
- server: **an account's calls have a module of their own** (`account-calls.ts`, `accountCalls`): an account's standing
  with its proof, a call's cost, and the call judged by the network's own rule, signed, sent and waited for — what
  publishing an app goes by, for any program whose key is held here; its outcome names the transaction.
- server: **a relay's hints reach a listener** (`RelayClient`'s events `account` and `shared`): each with the height of a
  header that proves what changed. A hint is a reason to read the chain, never its word.
- server: **the relay client's log names nobody**: `relay_key_refused`, `relay_unopened` and `relay_registered` carried
  an address — of whom a program writes to, of who wrote to it, its own —, which no log of the SDK may.

- vendor: **the chain's client of `bb158ceb0`, which runs protocol version 11** (49-kernel §6.9; 58-node-interface
  draft 77, §5.10): a network that moved to the version is read by this client, and by none before it. A person's
  account is read as the rules read it whichever rule set wrote its record — `Chain.account` answers `AccountRead`,
  the record with its `person` (`PersonView`, with `protected`: whether the account's second protection is on) —,
  the `accounts` module's call `set_protected` turns that protection on and off, and the key `signers` says who signs
  for an account off the chain (`SignersView`: the root that speaks — `first`, `current` or `silent` — and the
  devices that do; of a protected account its established devices alone, 09-relay §13.3). Nothing of the SDK's own
  changes.
- server, vendor: **a transaction is judged over every record the network's admission reads of its call** (the
  chain's client of `b58103418`: `Light.judgeReads`, `Judge.records`, written always): `appChain`'s `send` reads the
  account, the chain's clock and what the call reads beside them in one read made for the call, and `Standing` no
  longer carries a judgment nor reads the clock. Judged over the account alone, a token's leave by one device of a
  person's account was a transfer carried out at once, where the network only registered it.
- vendor: **the chain's client of `800ee8d5a`, whose state's view says what a call of a shared account's proposal
  does** (62-shared-accounts draft 14, §5.3; 58-node-interface draft 66, §5.10): the key `proposal_call`, handed a
  call for an account, answers `ProposalCallView` — the kernel's hash of the call, the ids of the account's proposals
  that hold it, and what it does. A reading of a node's word, for a host that proves nothing; a client that proves
  asks the task `shared`, as before. Nothing of the SDK's own changes.
- vendor: **the chain's client of `dbb07b318`, whose past of an address says what each proposal of a shared account
  did** (62-shared-accounts draft 11, §4.6, §5.3; 58-node-interface draft 65, §5.7): `past(address, { calls: true })`
  answers `AccountPast.calls` — the call of each proposal the proven rows' steps name (`PastCall`: its id, its
  account, where it goes, with what, and what it does), proven of the transaction that made it, a proposal that ended
  among them. Not asked for, `calls` is absent and a past reads as it did. Nothing of the SDK's own changes.
- vendor: **the chain's client of `b8dd02382`, whose proven rows of an address's past say a shared account's steps**
  (62-shared-accounts draft 8, §4.6; 58-node-interface draft 64): `ProvenPast.shared` — each step its receipt's logs
  tell, by the kernel's own reading (`SharedStep`: created, proposed, approved, rejected, ready, ended with why, set) —,
  and a row is an address's too where it is a shared account a step of which the logs tell. Nothing of the SDK's own
  changes.
- vendor: **the chain's client of `c864a9289`, whose funds say which are the network's accounts** (58-node-interface
  draft 55, §5.10; 60-bank §5.1): the reading `funds` gives each entry's `network_account` beside `takes_gifts` — the
  ordering account and the payouts account, which a list of the funds a person gives to leaves to the network's page.
  Nothing of the SDK's own changes.
- vendor: **the chain's client of `50b905cfd`, which reads the bank** (60-bank §3.5; 58-node-interface draft 54): the
  route a wallet trades by (`route`), a liquidity and a removal quoted by the exchange's own arithmetic (`join`,
  `pool_share` with `shares` and `tolerance`), the chain's own accounts (`own`), and the bank's pages read from a
  height the host names (`pools`, `positions` with `proven_from`). Nothing of the SDK's own changes.
- vendor: **the chain's client of `25b5d6045`, which knows protocol version 6** (the bank's): a program on the SDK
  reads a header of the version the test network moves to next, where the client it carried (`38cd9bf15`) refused one
  it did not know. With it the client's package form is of two kinds, an app whole and the
  next package of one with another face (`PackageWhole`, `PackageNext`): a sealed, hosted or chat app's package is made
  as a whole one, its `entry` typed by `PackageWhole`.
- cli, server: **another computer is put before the app's owner in the app's chat — nothing to scan** (Saltix
  22-grain-chats §4, `Pair`; 24-app-studio §3a, *In the app's chat*; the owner, 2026-12-05: "I have one device: I
  cannot scan a code from a picture on it. Updates come to us as messages in the chat"). `grain pair --deliver
  '<link>'`, in the project of a computer already paired with the app, sends the owner a card with the other
  computer's offer; Saltix 0.4.25 or later draws it as "A computer asks to be connected" with **Review and connect**,
  the pairing sheet a scan opens. Where it cannot — no key here, the owner's Saltix not introduced to this key yet,
  the day's messages spent — it says so and gives the link. `ChatServer.offerServerKey(link)` does the same from a
  program, holding the offer first to what the owner's wallet holds it to (form, network, clock, app, the name's
  holder, the word under the app's key); `Card.pair`, the `pair` action (tag 4) in the chat's formats, read on the
  Salarium chain alone (`pairOffersSlug`), `offerText` / `parseOfferText`, `KeyOffered`. `grain pair` now says the
  three ways an offer reaches its owner, the link on the phone first. `vectors/server-pairing-v3.json`: each offer's
  `text` and the `cards` that carry one; `vectors/grain-chats-v1.json`: the owner's panel of a `Pair`.
- cli: **the owner's step is said in words an agent passes on** (`ownerIntroduces`): where the owner's Saltix has not
  reached this computer's key in the app's chat — an account that signs with a PIN or a signing device introduces the
  phone only on its holder's tap —, `grain pair`, `grain publish` beside a code shown in the chat's place, and a
  version too large for a code say what the owner does: open the app's chat in Saltix and tap «Introduce this phone»
  («Представить телефон»). It said "once its owner's Saltix opens @app", and an owner's coding agent could only report
  that the app saw nobody of its team (2026-12-04).
- cli, server: **`grain retire` takes an app off the Salarium chain** (Saltix S1 §9.6; [how it works](docs/how-it-works.md)):
  the key file that owns the name sends `clear_app` — the record names no package from then, nobody opens the app and
  the nodes keep it no more, the name kept with what its record holds of the keeping for its next app —, or with
  `--release` gives the name up too (`release_name`: anyone may buy it once its cooldown is past). Judged by the
  network's own rule before it is signed, the account's fee counted first, the record read until it shows the call;
  what is not there to take off is said so, exit 0, and a name another account holds is refused with nothing sent.
  `retireApp` (`Retired`) in `@saltix/grain-server`. The registry's `retire` stays behind `--node`. Why: two apps
  published to test the SDK on 2026-12-02 stood in the test network's Marketplace beside the owner's own two days
  later, and nothing in the SDK could take them off — the guides now say that a test's app is taken off once the test
  is done.
- server, docs: **a user's chat with an app of the Salarium chain** (Saltix 22-grain-chats §11, *A user's chat*;
  [the chat's page](docs/protocol/grain-chats.md)). A server given a `spec` answers a user's `Ask` (ChatFrame 6,
  `ChatSpecAsk`, signed by the user's grain key) with the spec its key signs — anyone in a public app, a member by its
  proof in a private one, once an hour a key —, and answers users' requests by its handlers. `chatSpecAskProblem`,
  `signChatSpecAsk`, `namedChatSpecProblem` (a spec a wallet takes on the chain: signed by a named key, every command
  free, no key revoked, the app's name with `_` allowed); `vectors/grain-chats-v1.json`'s `named`.
- docs, server: **a card of an app whose name holds an underscore is taken, and the guides say what the owner
  taps** (Saltix 22-grain-chats §11; [the chat's page](docs/protocol/grain-chats.md)). The protocol's check of a
  message of an app of the chain held its slug to a registry's rule of a slug — no `_`, nothing under three
  letters —, so a wallet that kept the protocol to the letter would have refused every card of such an app; a
  name is held to what an offer holds its own app's to, and the vectors carry three cards more
  (`app-publish-v1.json`: 12 cards, pinned by `apps.test.mjs`). The SDK's own check of the cards it sends moves
  onto the chain's client's reading of a card with the next sync of that client. The brief Saltix copies for a
  coding agent, [first-app.md](docs/first-app.md), `AGENTS.md` and the agents' pages now say both ways a version
  reaches its owner — the app's chat first, a QR code where the chat got no card — and that an owner whose
  account signs with a PIN or a signing device taps **Introduce this phone** in the app's chat once, after which
  versions come there.

- server, cli: **a version reaches its owner in the app's chat** (Saltix 12-grains §10, *From the app's console, on
  the chain of names*; 22-grain-chats §11; 09-relay §13.4;
  [how it works](docs/how-it-works.md#publish-from-a-computer-confirm-in-saltix)). The owner's word: an app's chat
  comes with the app, and an update arrives there to be confirmed. Saltix shows the card from its release 0.4.19;
  with an earlier one, and until the owner's Saltix has said hello to the computer, a version goes by a QR code as
  before.
  - `grain publish`, for an app its owner made in Saltix, connects to a relay as the project's paired key for as
    long as it runs, asks to serve the app, takes the hello the owner's Saltix left for that key, and sends the
    version as a card — the paired key's signed offer, as text. **One way at a time**: where the owner's console got
    the card the command says that the update waits in the app's chat and shows no code; a code is shown only where
    it did not, or where the new `--code` asks for one. An app that says more of itself than a code carries (2 048
    characters) is proposed by its card alone, which carries the whole.
  - **One card a version**: a proposal made again — after its offer's 30 minutes, or with another package — takes
    the earlier card's place for each member of the team; a card it does not replace says that it is no longer the
    one to approve; and once the bytes are brought the card says that the version is published
    (`.grain/proposed.json` holds which cards were sent: an address in the app and an id each, no key).
  - `grain pair`, once the app names the key, **greets the network**: the key registers as its app's server once,
    so that the owner's Saltix can seal a hello to it, and the command says whether the app's chat reaches the
    computer already. Run again in a paired project it says "nothing to do" and greets all the same: **a project
    paired before this change runs `npx grain pair` once**, and its next versions can go by the app's chat.
  - `RelayClient` takes `app`: the connection asks its relay to serve the app as it registers (`app_serve`), is
    ready only once the relay says that it serves, asks again where the relay could not read or was asked past its
    rate, and leaves at once a relay that does not take the key or whose release knows no app's server. A frame
    refused while the relay reads the app's keys (`app_pending`) is sent again by its id, and a mailbox handed over
    twice hands each kept frame on once. Its events: `serving`, `appRefused`. Held to the protocol's
    `app-chat-gate-v1.json`, as the development relay is (`DevRelay.apps`).
  - **A request to a relay no longer begins a connection of its own** (`relayRequest`): the relay's pinned
    connection is kept 4 seconds for the next request, at most 4 to a relay; one its relay closed under a request
    is replaced and the request made again; a handshake is given up with its request; a kept connection holds no
    process open. Twelve requests in a row were twelve TLS handshakes, and a relay closes what an address begins
    past 32 in ten seconds — a command that reads the chain met that bound, the more so with a phone behind the
    same address; found by the rehearsal against real members. Every command that reaches the network is faster
    for it.
  - `ChatServer`: **what the app tells its team waits for the hellos being taken**, so that a member is welcomed
    before they are written to — a wallet drops an app's unasked message until its hello was welcomed.
  - `RelayClient` **holds a frame that comes before anybody listens** for the first listener of `frame`, in its
    order (at most 1 024 frames and 2 MiB; a kept one not acknowledged meanwhile under `ackKept: "by_handler"`). A
    mailbox handed over while a `ChatServer` given a connection of its own still read its app was emitted to
    nobody and lost for that connection — on the chain, the owner's hello, so that a version went by a code; found
    by the rehearsal against real members.
  - `ChatServer` starts on the Salarium chain (`reached`): the console's server under a paired key — the team read
    of the chain, hellos welcomed, `notifyTeam` and `report`, `proposeUpdate` with an offer's text (it returns the
    cards it sent; `replaces` puts a proposal in an earlier one's place) and `settleUpdate`. With no `spec` it
    serves the console alone and leaves a user's request in the mailbox. A user's chat with an app waits for the
    chat spec as a document of the app.
  - `proposedOffer` gives an offer's `text` with its `link`, the link null where the offer is wider than a code;
    the chat's bounds read a `Publish` payload by the reader they are handed (`chatMessageBoundsProblem`'s
    `proposed`): an offer's text by the chain's client, never by a codec of the SDK's.
  - The steps' log names what the console did (`console`: a relay serving or not, a hello welcomed or why it was
    dropped, a version proposed and settled) and how a version was proposed (`offer`: `carded`, `shown`); never an
    address, a key or what was said.
  - Lived against the chain's own members by Saltix's rehearsal of the SDK: the pairing's greeting, a phone's
    hello kept while nothing ran, the command's console taking it, the version proposed and proposed again in one
    card, approved from that card, and the card told that the version is published. 40 of 40 mutants of these rules
    are caught, in the built code: the serving handshake, a refused frame sent again, a mailbox handed over twice
    and before anybody listens, a relay's kept connection and its pin, the console's server, one way at a time and
    one card a version.

- server, cli: **a project paired with an app takes the app's own words where it has none** — the names, the
  descriptions and the icon its owner gave it in Saltix. `grain init` writes a project's manifest with the slug for
  its English name, no description and no icon, so the first version from a computer renamed an app made in Saltix
  to its slug and took away the icon chosen on the phone; its owner was told on the publishing sheet, and nobody had
  meant it (found by the first app made in Saltix 0.4.18 and built with a coding agent, 2026-12-03).
  - `grain pair`, once the app's documents name the key, writes the app's names and descriptions into `grain.json`
    and its icon into `icon.png` wherever the project still says what `grain init` wrote (`takeAppWords`), and says
    so. Words the developer wrote are left as they are, said too; an icon file the project has is never written
    over; a read that fails takes nothing and ends no pairing.
  - `grain doctor` has a line `words` where the next version would change what the app says of itself: a thing to
    fix where the name is still the slug, and otherwise what the version does, each word by its kind
    (`ownWordsChanged`).
  - A name's read gives what its app says of itself (`namedApp`'s `words`), and `carriedIcon` the icon's bytes, by
    a read that leaves the icon out of what the asker holds; both by the chain's own client.
  - The page of a version's QR code (`.grain/publish.html`) says where the code is scanned — the phone's camera, or
    **Scan a version's code** on the app's page — and no longer "confirm with the PIN": a signing device confirms
    on its own screen.
- docs: **the prompt Saltix copies for a coding agent takes an app made in Saltix the whole way**
  ([Building with a coding agent](docs/first-app.md#building-with-a-coding-agent); from Saltix 0.4.18): the app's
  own project — a page —, the pairing by a QR code, the page in the simulator, `grain publish` and the QR code its
  owner confirms. It says that nothing is paid from the computer, and promises no chat while an app's chat is being
  moved onto the network. `AGENTS.md`'s *Start here* follows it: a page first (`grain init` without `--chat`), a
  step of its own for publishing by the owner's confirmation, and the chat said as what waits. Saltix's
  repository holds this page's copy of the prompt to the one Saltix copies, word for word: the two had drifted
  apart.
- server, cli: **a version of an app made in Saltix is published from a computer, and confirmed by its owner in
  Saltix** (Saltix 12-grains §10, *Publishing from the wallet, on the chain of names*;
  [how it works](docs/how-it-works.md#publish-from-a-computer-confirm-in-saltix)). Saltix confirms from its release
  0.4.18.
  - `grain publish` reads whose the name is before it makes anything. **An app its owner made in Saltix** is that
    account's, and no key of it is on the computer: the project, paired with the app (`grain pair`), makes the
    package — carrying on the key that signs the app's documents, read of the chain and written into `grain.json`
    —, and shows a QR code of an offer its paired key signs (the terminal, `.grain/publish.html`, the link). The
    owner scans it, sees what the version changes and costs, and confirms; the command watches the name's record
    and, once it carries the package, brings the bytes and the app's documents and opens the app back. It waits
    with no end, a new code every 30 minutes; `--no-wait` shows the code and exits 75, and a later run goes on from
    the chain. Nothing is bought, sent or paid from the computer. **A key file** owns an app as before, where
    `--key` names it or its account holds the name.
  - No code is shown that the owner's Saltix would not sign for: the app not made yet, this computer not paired
    with it (or its key named no more), a `grain.json` that names another `app_key` than the app has, and an app
    that says more of itself than a QR code carries are each said with what to do.
  - `grain doctor` says which of the two ways a project is published by, and the next step, by the same rule
    (`signingOf`); it no longer tells the owner of an app made in Saltix to choose another slug.
  - `grain status` goes by that rule for a page alone: where its owner made the app in Saltix it says `unpaired`
    and names `grain pair` — the paired key is what proposes each version —, and `not_needed` only where a key file
    of this computer's own sets the versions or nobody holds the name yet. It said "nothing to pair" of every
    page, after which an agent built one it could not publish. The chain is asked for a page too.
  - **An offer is the chain's client's to make and to read** (`Light.publishOfferMessage`, `publishOfferSigned`,
    `publishOffered` of the carried client): the SDK signs what the client says the paired key signs, and has the
    client judge the offer as the owner's wallet will (`proposedOffer`). It holds no encoding of an offer and no
    order of what a name is asked. `vectors/app-publish-v1.json` holds the client to the links it refuses.
  - `apps.ts`: `publishApp` takes `propose` — the offer shown, the record watched — in the place of an account's
    own call; `appChain` takes the account that signs as one value (`AccountKey`), or none where the name's owner
    signs elsewhere, and then asks one record less of the chain. New reasons of `NotPublished`: `not_created`,
    `unpaired`, `other_key`, `offer_size`, `not_confirmed`, `keeping_ended`; a new step, `confirmed`.
    `documents.ts`: `NamedApp` says the package a name carries. The command line's reach of the chain
    (`reachFor`, `keepReached`, `relayWords`, `chainWords`) is a module of its own, `reach.ts`.
  - Lived against four real members by Saltix's rehearsal: the offer made by the paired key, the owner's phone
    played by the owner's key — the code read and judged by the client, one `setApp` —, the bytes and the documents
    brought, the app opened back with its server's key speaking for it still. 31 of 31 mutants of the new step are
    caught.
- server, cli: **pairing a server by a scan, on the Salarium chain** (Saltix 24-app-studio §3a, version 3;
  [protocol/app-studio.md §3a](docs/protocol/app-studio.md#3a-pairing-a-server-by-qr-code)). `grain pair` works on
  the release's network: Saltix pairs from its release 0.4.18.
  - `grain pair` reads the app's name and its documents by the chain's own client — who holds the name, whether it
    carries an app, the key that signs the app's documents, the server keys they name —, makes the server's key
    here, signs its word for the app and shows the offer; it watches the app's documents until they name the key,
    then writes `app.key` and `app.json`. **An app is paired once it exists**: for nobody's name, another account's
    or one with no app under it, it refuses before a key is made and says where an app comes from (Saltix's My apps →
    New app, or `grain publish`). The offer is made anew when it expires and when the app's key changes.
  - `grain status` says where a project's server stands by the app's documents (`paired`, `waiting`, `unpaired`,
    `revoked`, `replaced`, `unregistered`, `other_network`, `invalid`, `unknown`); the state `not_moved` is gone. What
    has not moved is an app's chat: `grain doctor` and every guide say so. `--node` reads a registry of one's own,
    where nothing is paired by a scan.
  - **A pairing offer is of version 3** (`vectors/server-pairing-v3.json`): version 2's fields in version 2's
    order, the app a name of the network, the owner an account's twenty bytes, the proof the server key's word for
    the app — what the app's document of server keys names a key by. `pairing.ts` signs nothing and holds no rule
    of the chain: `makeOffer` takes the word signed over the chain's client's message (`serverWord`), the wallet's
    first check is `offerProblem`, its word's `offerWordHolds`, the name's `judgeSlug` over a `NameRecord`
    (`no_app`, `own`, `paired_already`, `another_account`). `documents.ts`: `namedApp`, the one proven read a
    pairing asks. Gone with version 2: `offerProof` (now `offerServerKey`), `slugRecordOf`, the verdicts `free` and
    `retired`, `networkOfHrp` and `hrpOf` (`networkOf`, `prefixOf`). A registry's own server key proof
    (`signServerKeyProof`, `verifyServerKeyProof`) is `registry.ts`'s.
  - `grain pair` and `grain status` take `--relay` in its pinned form alone, as the chain's other commands do;
    `grain pair` no longer takes `--node` or `--network`, nor `grain status` `--network`.
- server: **a Borsh reader reads a Node `Buffer` as it reads any bytes** (`Reader`, bytes.ts). A `Buffer`'s `slice`
  shares its memory — a pool's, for a small one —, and the reader read each number through a slice's buffer: an
  offer, a manifest or a profile decoded from `Buffer.from(hex, "hex")` was refused as malformed, or read wrong.
  It reads through a plain view of its bytes now. Found by the rehearsal against real members.
- server: **a sealed app's origin for a name with `_`** — `sealedOrigin(name)` writes each `_` as `-`, as Saltix
  does when it serves the page (`https://space-game.grain.invalid` for `@space_game`: a host's name takes no `_`,
  and a name no `-`, so every name has its own; [protocol/apps.md §1](docs/protocol/apps.md#1-an-app-is-a-package-and-a-record)).
  Before it a sign-in of such an app's page named an origin its server did not expect, and was refused.
- cli: **a key kept in a keychain or a secrets manager needs no file** — every command that takes `--key` reads it
  through a descriptor too (`grain publish --key <(command)`, `--key /dev/fd/3`), once; nothing of it is written to a
  disk or named on a command's line. A key file is held to its mode as before (its owner's alone).
- server, cli: **an app's server keys and its access on the Salarium chain** (Saltix 54-apps §6, §6.1;
  [protocol/apps.md §5](docs/protocol/apps.md#5-documents)): what an app says of who serves it and who may use it is
  documents its key signs, kept by the nodes that keep it.
  - `grain configure` and `grain access` say one whole — the server keys with the category, or who may use the app
    with its members —, signed by the key the app's package names and brought through a relay to its keepers. They
    send no transaction; with nothing to change they sign nothing; a body the network would refuse is refused by the
    chain's own client before anything is signed. A server key is named with its own word that it serves the app: a
    key file here signs it, a server elsewhere gives it as `<key>:<proof>`. `--node URL` sends either command to a
    registry of one's own, as before.
  - `grain publish` names the key that signs an app's documents — the publishing key file's unless `grain.json`
    names another — and writes its public half into `grain.json` (`app_key`): commit it. An app published before
    this gets it with its next publish, which is then its next version.
  - **An app's documents go with it to its next version.** A node keeps them with a package and lets them go with
    it: `grain publish` reads what stands before it sets the next package, holds it in `.grain/documents.json`, and
    brings it to the new package's keepers (`publishApp`'s `documents` and `holding`, its step `documents`,
    `NotPublished` `documents` — exit 75, and the next run finishes it).
  - `documents.ts`: `standingOf`, `serverWord`, `putDocument`, `bringDocument`, `DocumentRefused`. Every read of a
    document is the chain's client's: the SDK reads none off a relay's answer.
- server: **an app's server reads its network through one seam** (`AppView`): a registry behind a node
  (`ChainView`), or the Salarium chain (`NamedView` over `reachChain`: the name's record proven, the server keys
  and the access as the app's documents say). `Members` checks a page's sign-ins with no chat started, `judgeMember`
  is the one check a chat's server makes too, `teamOf` an app's team. A member's proof has a third signer — an
  account whose key a signing device holds, by typed data —, read by the chain's client (`SignedMemberProof.key`
  `"account"`). `fileAppHolds` and `keptChain`/`keepChain` keep, between a server's runs, what its reads left and
  what its client held; `reachedNetwork` is the network a chain was reached on; `networkOf` and `prefixOf` are the
  one table of a network's addresses' prefix. A failure of the network is journaled and answered without a relay's
  address (`chainFailure`).
- docs: **Saltix opens a published app** (its 0.4.15: `@<slug>` in Apps' field, or a link by the slug), and
  [protocol/apps.md](docs/protocol/apps.md) follows Saltix 54-apps draft 15: what a phone keeps of a person's
  dealings with an app — their leave, what the app stored, its pages' storage, their key in it — it keeps by the
  name and the name's issue. A name issued again begins with none of it; a name sold with its app keeps its users,
  who are asked again.
- server: **the SDK's publishing is rehearsed against members of the chain's own program** (Saltix's
  `rehearse-grain-publish` script, at the project's root: it is not in this repository, which holds no chain):
  `publishApp` and `fundApp` on a development network of four members — an app published, published again with
  nothing sent, changed, its keeping paid by another account for exactly the days asked, each refusal by its name.
  `reachChain` takes a development network for it (`network`: its genesis file's bytes and a checkpoint, reached
  through the relays given); no command does — a tool is of its release's network. And the chain's layer has its
  own tests (`chain.test.mjs`): a person's relays in their order and each with its pin, the release's entry points
  all tried in an order drawn anew, nothing asked before a task, a failure said with no address (5 of 5 mutants).

- cli, server, docs: **a mini-app is published into the Salarium network with no server of its developer's, and
  nobody can switch it off** ([docs/protocol/apps.md](docs/protocol/apps.md), [how it works](docs/how-it-works.md#the-network-today)).
  The network runs on the Salarium chain, which holds no registry: an app there is a package on the network's nodes
  and a record on the chain — the record of the app's name says which bytes are the app and to which day their keeping
  is paid. First lived on the test network on 2026-12-02: a page published in 19 seconds, its next version in 16, a
  run with nothing changed in 2.
  - **`grain publish`** (replaced, not added to): it seals `public/`, has the chain's own code make the package and
    check it as every node will, buys the app's name where it is free (the slug: people open the app as `@slug`; 10
    SALT for 8 characters or more), sets the name's record to the package with its keeping paid (30 days; `--days N`),
    brings the manifest, the icon and the bundle through a relay to the nodes that keep them, waits until all hold
    them and opens the app back through another relay as a phone opens it. The whole cost is counted against the
    account before the name is bought, and each transaction is judged by the network's own rule before it is signed:
    nothing is paid for what would fail. Each run reads where the chain stands and goes on from there — no journal
    of what was sent: a transaction takes the nonce a proven read gave —, so a run cut short is finished by the next,
    and with nothing changed it says "nothing to publish". `grain.json` is written to say what was published: the
    version the chain counts and a sealed page's bundle by its hash and size. Exit 0 published, 1 something to do,
    75 only the network is waited for. `--no-buy`, `--timeout`; `--hosted`, `--qr` and `--no-wait` are gone with the
    registry's flow.
  - **`grain fund`** (new): the keeping of an app — the project's, or `--slug S` — paid for 30 days more, or `--days
    N`, by the key file's account. **Anyone may pay for any app's keeping**, which is why nobody switches a
    published app off; the app, its owner and its version stay as they are, and the days asked are the days bought
    (asked of the chain's client as days more than the app has: counted here and asked as days from the call's own
    day, the first live run bought a day nobody asked for). `--slug` or `--days` left without its value is a misuse,
    never the project's own app or thirty days in its place.
  - **Another account's name is refused before anything is said of who signs**: a publish under a name its key
    file's account does not hold used to print "will own" and "is this account's" before it refused (nothing was
    sent; the words were false) — found by trying it on the test network.
  - **`grain show`**: what the chain holds of a name, each fact proven by the chain's client — its owner, its app's
    version and package, the day its keeping is paid through and what 30 days more cost, how many of its keepers
    hold its bytes; of a free name, what buying it takes.
  - **`grain doctor`**: where the project stands on the network and the exact next step — the package as the chain's
    code makes and checks it, the key file's account, then the name: free (its price, the keeping, what the account
    holds), another account's, this account's with no app or an earlier package, its paid days, its keepers. An
    app is "published" only where it is paid for and every keeper holds it; within a week of its last paid day
    `keeping` says how many days are left (exit 1, `grain fund`), so that a doctor run on a schedule tells its owner
    while there is time. With `--node`, of a network of one's own, it is the registry's doctor as before.
  - **`grain lint` takes the network's own word**, with nothing of the network asked: once nothing else stops a
    project, the chain's code makes its package and checks it (`error: package: the network would not keep this
    app: …`) — an icon of 256 × 256, which wallets took with a warning, is one the network keeps none of. Its last
    line reads the new publish: `@name: no errors; v1 was published from here on the test network …; left: public/ or
    grain.json changed since v1: grain publish sets v2`.
  - **`grain faucet`** asks the test network's faucet (100 SALT an address in an hour), found by asking each relay
    whether its node keeps the purse.
  - **A slug is a name of the network**: 1 to 32 of `a-z`, `0-9` and `_`, a letter first — one rule for every part
    of the SDK (`slugOk`: the registry's form or the network's; twelve copies of the old expression are gone).
    `grain init` makes such a slug of a directory's name, and says when a name is too short to be bought at once.
  - **The chain is read by its own client** (`vendor/salarium-client`: the chain's client built to WebAssembly with
    its TypeScript package, carried whole with the commit it came from and each file's SHA-256 in `SOURCE`, which
    `scripts/check-chain-client.mjs` holds it to in `npm test`): every answer is held to its proof, so no relay's
    word is taken; the SDK encodes no manifest, prices nothing and checks no proof itself. `chain.ts` reaches the
    chain through the release's entry points — obfuscated in `chain-pins.ts`, written and checked by Saltix's
    set-chain-pins script, never a relay's address in the clear —, in an order drawn anew each run, the first
    reading and the others witnessing (the client package's `Turns`); `apps.ts` holds the order of publishing and
    nothing of the rules, over a seam (`AppChain`) its tests play a chain through.
  - **The registry's commands say at once what has not moved**: `profile`, `bind`, `rate`, `retire`, `sponsor`,
    `app-key` ask a part of the network that is being moved onto the chain — profiles, usernames, ratings. On the
    release's network each says so before it reads, makes or signs anything. With `--node`, of a network of one's
    own, they work as before.
  - The pages a developer and a coding agent start from say what is on the network today and what is being moved:
    `docs/how-it-works.md` (*The network today*, *Publish a page*, *Where the bundle goes*, *No phone, test
    network*), `AGENTS.md`'s quick path, `README.md`, `docs/first-app.md`, `docs/agents/app.md`, the new
    `docs/protocol/apps.md`, and every new project's own `AGENTS.md` and `README.md` (`template.ts`).
  - Tests: the order of publishing and of paying for keeping over a played chain (`apps.test.mjs`, 16 tests), the
    command line (`app-publish.test.mjs`, `gateway.test.mjs`), and the entry points never in the clear
    (`no-relay-list.test.mjs`).

- connect: **the link to Saltix on the same phone is Saltix's own** (Saltix 19-connect §17.4; [docs/protocol/connect.md](docs/protocol/connect.md)):
  `LINK_PREFIX` is `https://saltix.io/connect#` — Saltix's App Link, whose page hands the offer to the app or offers
  it —, where it named the network's site, which serves no such page; the offer's text stays the network's
  (`salarium-connect:1:`). The network's vectors no longer carry a link (`offer.link`, `link_prefix`): the tests build it
  of the SDK's own prefix.

- cli, server, docs: **what a developer's coding agent is told when the network is out of reach, and a new app's first
  steps** (the same agent's remarks of 2026-11-11, after the SDK itself was brought up to the network):
  - **A release behind the network says so.** A relay that answers with another certificate than its pin is no longer
    "the network did not answer": the failure names it (`RelayTry.cause`), and when every entry point of the release
    does, `grain status`, `grain doctor` and every command's error say that this release of the SDK is behind the
    network and how to update it (`releaseBehind`, `updateAdvice`: `git pull && npm install && npm run build` in the
    checkout, named by its path). The release also carries the genesis hash of the network its entry points serve
    (`releaseGenesis`, written and checked with the pins by the protocol repository's `scripts/set-network.py`), and
    `grain pair` holds the command's `--genesis` to it before a relay is asked: when they differ it says so first and
    goes on, since the network that answers decides (`releaseNote`; relays of one's own and `--node` are their owner's
    network and are not held to it).
  - **Where a relay ticket comes from.** The advice names it: a computer whose SDK reaches the network prints the
    answering relays' tickets (`npx grain doctor --json`, `relays.answered`), passed as `--relay SALARIUM-RELAY:…`; no
    text or page spells the retired prefix (a test holds them).
  - **`grain init`'s next steps agree with the pages.** The no-phone line names `grain publish --key owner.key` and says
    whose the app then is, and that `grain app-key make` writes `app.key` for `server.key`; the pages say which
    developer key is retired (the one a person copied out of Saltix) and give the no-phone path its step for an app with
    a program. The faucet's terms are the network's (`node_status.faucet`), read when the command runs: the pages no
    longer name a grant's size.
  - **An app's names by language.** `grain init --name` is the English name and `--name-ru` the Russian one; a `--name`
    in Cyrillic alone is taken as the Russian name — the English one is then the slug, and the command says so —, and a
    new chat's `chat.json` and a new app's `connect.json` are written in both languages. A name out of the manifest's
    bounds is refused before anything is made.
  - The simulator derives a user's grain key and messaging key under the network's contexts (`"Salarium grain key v1"`,
    `"Salarium grain messaging key v1"`), as its comment said; the protocol page names the versions the test network
    runs (11).

- scripts, tests: **the golden vectors are found by one resolver, and the public repository is the SDK of one protocol
  commit, file for file** — every test reads a vector as `goldenVectors("<name>.json")` (`scripts/vectors.mjs`): in the
  public repository the copies in `vectors/`, bound to their commit by `vectors/SOURCE`; in the protocol's repository
  its own files, with no copy beside them. `scripts/sync-vectors.mjs` (a shell script before) copies exactly the files
  the tests read, from the commit and never from a working tree, and removes a copy no test reads;
  `scripts/check-vectors.mjs` holds each to its bytes. Publishing rewrites nothing, CI and `.gitignore` included, so
  what the protocol's repository tests is what stands here. Found on 2026-11-11 by a developer's coding agent: the
  public repository stood at the SDK of 2026-11-05 — a retired network's relay pins, `SALTIX-RELAY:` tickets and
  signing contexts — and no app made with it reached the network. A clone comes up to date by
  `git pull && npm install && npm run build`. The link test refuses a link that leaves the SDK: in the protocol's
  repository it reaches a file, in the public one nothing (one stood in this page, found by the first trial publish).
- simulator: **the Connect sheet names the app's owner by a short address again** — it read the manifest's account as a
  key's 32 bytes where an account is 20, and showed the owner's hex in its place (`dice · by 11f780e0…` for
  `dice · by dsalt1q…`). The real-browser test sees it wherever a browser stands; `packages/cli/test/simulator.test.mjs`
  now holds the sheet's words on a computer without one. A manifest loaded by hand with something else in the owner's
  place is still shown as written.
- cli: **`grain dev --check --tap` compares two looks of the page as a person sees them** — no pixel differs by more
  than 16 of 255 in a channel, and at most one in a thousand differs at all (`sameLook`). The comparison was exact, and
  a browser on a busy machine draws a resting page's rounded corners a few levels apart from frame to frame (57 pixels
  of 280 800, by at most 5): a button that does nothing was taken for one that works and its warning was lost, which
  failed the real-browser test once in a run of the whole workspace. A page of wide gradients may still be drawn apart
  over thousands of pixels; there a dead button gets no warning, as before.
- connect, cli: **Saltix Connect and the grain CLI speak Salarium**, as the wallet and the server SDK do — a login is
  `{network, account [20], origin, sid, page, at}` under `"Salarium connect login v1"`, payloads seal under `"Salarium link
  payload v1"`, an offer is `salarium-connect:1:…` and its link `https://salarium.io/connect#…`, a page keeps 20-byte
  accounts, and an address names no kind (`checkAccount` returns the log alone). The CLI reads 20-byte owners and
  members, writes a site's profile for `/.well-known/salarium-connect`, ranks a bundle's relays under `"Salarium bundle
  placement v1"` as the network's nodes do, and takes any address as support, a contract's included. Their tests read
  `salarium/vectors/`; the docs name Salarium's contexts, `salarium-app:1:` keys and 20-byte ids. Found by CI: the SDK
  had moved and these two packages had not built since.
- server: **the app learns the moment its team can be reached** — `onTeamReachable`, a `ChatServer` option, is called
  with the member as `team()` names it whenever the server keeps an address it did not have (a hello, a request, a
  sign-in; once for two copies of one hello at once), so what waited for the owner — an update the console did not get —
  goes then, not on a timer. A callback that throws costs a line in the log (`chat_team_reachable_failed`).
- server: **a server beside its own node** — `RelayClient`'s `preferred` endpoints are tried first in each round (the
  computer's own relay), `typing` and `read` say typing and a message read (09-relay §3), and the `activation` and
  `account` events pass on what the relay pushes about the address (44-messenger-activation §5, 09-relay §3); for the
  agent on the node (Saltix 48-agents).
- server: **managed accounts' messaging keys** (09-relay §1.4) — `RelayClient` takes a managed account's key (a new
  wallet's account is one) from its `ManagedRecord` checked against its key event log, as the node's relay checks it:
  the binding and the record signed by signers current in the log (a device not a guardian, or a root of the current
  phrase), the log at least at the binding's `seq`, nothing dated ahead, an empty log only a new address's own first
  root's — for sealing to it and opening from it, under the network's rules its new `accounts` option gives or its
  `node`'s `node_status` tells (`managed.ts`: `managedMessagingKeyOf`, `managedRecordProblem`, `managedLogOf`,
  `logRulesOf`, `signManagedBinding`, `signManagedRecord`; vectors/relay-v1.json byte for byte). The key event log check
  keeps the current phrase's roots as the node does (`phraseRoots`, `isPhraseRoot`, `provesPhrase`), reads a proven new
  phrase (`ReplaceRoot`, account action tag 7, protocol version 10; a log that carried one did not check before, and the
  bare digest's action is now `replace_root_v1`), checks a log from a given origin (`checkLogFrom`) and splits the log as
  relays carry it (`splitLog`).
- cli: **one way at a time** — `grain publish` shows no QR code when the owner's console got the proposal (the card is
  the way; `--qr` shows the code instead), and says why when the code is the way (the owner, 2026-11-05: a card one
  time, a code the next); the code's words say it is good once.
- cli: **the faucet's new terms** (3 SALT, once an hour an address; 08-node §6, 2026-11-05): `grain faucet --wait`
  makes one grant a run and says the clock time to run it again (a shell never sleeps an hour), a refusal says the
  wait in words, the doctor counts four grants for a deposit of 10 SALT.

### Added

- cli, server: **an update reaches the owner in the app, no QR code** (the owner, 2026-11-05: "the developer and the
  owner are different people; how does the developer scan a code on the owner's phone?") — with `app.key` paired,
  `grain publish` leaves `.grain/proposal.json` (`PROPOSAL_FILE`) for the app's server running from the project;
  `ChatServer` started with `proposals` (the template's server passes it) proposes it to the team in the app's console
  when it starts and whenever the file changes, raises its version to the registry's + 1 where the registry moved on,
  tries again every minute while the owner's console has not got it, and writes back what became of it; `grain publish`
  says what the server answered (proposed to the owner; the owner's console not reached yet; no server here) and shows
  the QR code beside it. The owner approves it in Saltix under **Awaiting you**.

### Fixed

- cli: **what the owner set in Saltix stays** (the owner, 2026-11-05: "the logo keeps flying off" — every `grain
  publish` sent grain.json's icon over the one set on the phone; v4 of his app replaced the icon he had set at v3) —
  the icon, the name and the description the registry holds are kept where the project did not change them since its
  last publish from here (`signed.json`), written into grain.json and said; without that record an icon the registry
  holds is kept. A field the project changed wins, and where the owner changed it too the output says whose it replaces
  (`ownersFieldsKept`). Mutation-checked: keeping removed fails the test.
- cli: **`grain dev --check --tap` waits for the page to rest with more patience** (about 1.6 s of looks, spaced wider
  each time, instead of 0.4 s): on a busy machine a browser draws a transition in fits, and a button that changed
  nothing read as one that did.
- cli: **a publish is landed by its content, not its number** (the owner, 2026-11-05: approved by QR code, "the registry
  still shows the old version") — the registry had moved on between `grain publish` making its link (v3) and the owner
  scanning it: the owner's own icon change in Saltix made v3 meanwhile, the stale link was refused ("another manifest
  with this version") and the command waited for a v3 that could not come. Now the link proposes the content and the
  wallet sets the number (12-grains §10): `grain publish` waits for the registry to hold its content at its version or
  above, says the number the registry gave it and writes it into grain.json. `sameContent` moved into the SDK.
- cli: **`grain faucet --wait` grants until the key file's account can pay the first publish** (the owner's run of
  2026-11-05 on the test network: one grant of 10 SALT left the account 5 640 base units short of a deposit of 10 SALT
  and the fees, `grain publish --key` refused, and the next grant was refused for five minutes — the path the doctor
  itself gave). In a project whose slug is free it reads the faucet's terms from `node_status.faucet`, says the grants
  the deposit and the fees take (`2 grants of 10 SALT, 5 minutes apart`), waits the faucet's interval between them (a
  grant too soon by the faucet's clock is waited out once), and ends with the next step; an account that holds enough is
  granted nothing; a deposit of 100 SALT, eleven grants and an hour, is said up front with the way out (a longer slug, or
  the owner's Saltix pays). `grain doctor` says the grants before they are asked for, `grain publish --key`'s refusal
  says what the faucet does now. Mutation-checked: the grants' count forced to one fails the test.
- server, cli: **the third review of relay tickets** (2026-11-04) — a ticket naming an endpoint that is no URL stopped
  every look with a bare "Invalid URL" (a server restarted in a loop, `--relay` gave 1 for 78): such a ticket is refused
  (`endpoint`) given, cached or handed out, and no relay's text throws past the reader; a relay's name is looked up
  within a probe's deadline; one ticket alone never starts a chat server (it signs only under the genesis two relays
  agree on) — its error and `grain doctor` say so, and the template, AGENTS.md, README and guides ask for two tickets of
  two relays or `NODE_RPC`; a relay given and left out is said on stderr by every command; the log ends
  `network_unreachable` when no relay answered at all, and its new steps are documented.

### Changed

- **Relays found when the SDK runs, never from a list it carries** (`@saltix/grain-server`, the `grain` command line;
  Saltix 41-transport §18, the owner's rule of 2026-11-04): a developer whose SDK named the previous network's relays met
  `timeout` for every one, a minute each. Now the chat server and every command start from what was given (`--relay`,
  `SALTIX_RELAYS`, `relays`), the project's cache of relays that answered (`.grain/relays.json`, fastest first), then the
  release's entry points (obfuscated in `entry.ts`, written by Saltix's `scripts/set-network.py`, always tried), probe
  them 16 at a time within 5 s, go on once three answered, ask the two fastest for relay tickets (`relay_tickets`: five
  relays' own signed records and the relay's own, sealed to a one-time key, each checked here: `readTicket`,
  `ticketProblem`, `openTicketsAnswer`), keep those naming a public address (`publicHost`), use a ticket only once a
  relay other than the one that handed it out confirms its license (`license_list {node_key}`), and find them again when
  every relay stops answering and every hour (the chat server's timer). Relays are told apart by URL and pin (`relayId`),
  so no ticket replaces a given relay's or an entry point's pin. Nothing to configure. When none answers, the error
  (`NoRelayAnswered`) names every relay tried and why — by its key's or its certificate's fingerprint (`relayName`),
  never by address — and the way out. `grain doctor` says where the relays came from, which answered and how fast
  (`--json`: `relays`). `--relay` and `SALTIX_RELAYS` take a ticket (`SALTIX-RELAY:…`) as well as `wss://host:port/#<pin>`
  or a name behind a CA's certificate; one that cannot be a relay is refused at once (`GivenRelayRefused`: exit 78, the
  chat server's `chat_relay_refused`), one past its life left out with a warning. A call gives a relay 8 s
  (`CALL_TIMEOUT_MS`) over the relays as they were when it began; `relayRequest` takes a timeout. A server's own node
  names relays by its `relay_tickets` (`relaysOfNode`). Golden vectors: `vectors/relay-tickets-v1.json`, the reader's
  text as Rust's (ASCII's case, Rust's whitespace: `ſ`, `ı`, U+FEFF refused). Mutation-checked: a reader that skips the
  signature, the record's domain, the network, the life or the endpoint check each fails the tests (5 of 5 killed); the
  review's pins, license confirmation, bounds, given relays, hourly look and addresses (19 of 19).

- **Relays, the second review** (`@saltix/grain-server`, the `grain` command line; Saltix 41-transport §18.5): a relay
  counts once whatever its names — its ticket's node key, else its host and port — among the first that answered, the
  genesis's voters, the relays asked for tickets and the confirmers, a relay already known takes a ticket's form only
  from its own ticket or a newer one of its key (never another key's naming its URL and pin), and a ticket naming one
  host and port twice is refused (`repeated`); only anchors (relays given, entry points) confirm a license, so with none answering nothing
  handed out is used; the genesis is adopted only where two relays agree, one an anchor (`RelayFinder.genesis`,
  `RelayGateways.genesis`), and the chat server signs under it and does not start without it; `relayRequest` takes a
  `signal` that destroys the request and arms its idle timer on the pinned socket too, probes and checks give up at 5 s,
  a call at 8 s of silence or 30 s in all (`CALL_DEADLINE_MS`), abandoned probes are given up and none starts after a
  look; a look that found nothing is not repeated within the minute; a ticket's names are found before they are dialed
  (`FinderOptions.lookup`, `RelayEndpoint.address`) and cached tickets the person did not give are held to the public
  rule; the chat server's connection is fed by the finder's latest look (and by a wallet of relays' gateways), never the
  first look's relays kept; `--relay` with a ticket keeps the cache and the entry points; `RelayReport.answered` (doctor's
  `--json`) gives the tickets of the relays that answered, `kept` how many were cached; the Connect example reads
  `SITE_RELAY_PATHS`. `MAX_TICKET_BYTES` is 1 152; `publicHost` reads the vectors' `public_hosts` as the node does.

### Removed

- **`PUBLIC_RELAYS`** (BREAKING): the SDK carries no list of relays; `entryPoints(network)` gives the release's last
  resort, and `publicGateways(network)` finds the rest when its first call is made. A test (`no-relay-list.test.mjs`)
  fails on any public address in the SDK's code, docs, templates, examples or tests, and every project's `AGENTS.md` says
  never to write one into an app.
- **`relay_list` in the SDK** (BREAKING): `relaysOf`, `GatewayOptions.discover`, `RelayGateways.add`'s re-pinning and the
  fallback for relays of an older release are gone; `RelayClient`'s `node` takes the relays its `relay_tickets` names;
  the development registry answers `relay_tickets` (`DevRelayEntry.secret` signs a relay's ticket). `RelayTry` names a
  relay (`relay`) instead of its URL; `RelayReport.discovery` is `tickets` or `none`, with `warnings`. The relay client's
  log events name a relay (`relay`), never its `url`.

### Added

- connect: **a refused grant is told to the wallet and ends its code** (Saltix 19-connect §14.1–§14.2, 2026-11-04) —
  `ConnectRefusal` (`encodeRefusal`, `decodeAnswer`, `checkAnswer`, `refusalFor`, `RefusalReason`): the session delivers
  the page's refusal (its own, or the one the server sealed: `confirm` beside `refused`/`unchecked`) on the refused
  code's connection, forgets the slot it kept for a reload and shows a fresh code at once; the dialog keeps the reason
  under every code until a wallet reads one; `@saltix/connect/server` seals refusals for its `admit` reasons. Vectors
  `refusals` and `refused_refusals`.

- **The dialog's code changes by itself, with a countdown and no *New code*** (`@saltix/connect`; the owner's rule of
  2026-10-29 for every place Connect shows a code): `openConnectDialog` shows under the code "The code changes in 1:48"
  («Код обновится через 1:48»; `WORDS.changesIn`, `codeCountdown`, the class `saltix-connect-dialog__countdown`),
  ticking each second, hidden from screen readers, gone once the wallet read the code; the session's next code comes by
  itself. The *New code* button and `WORDS.newCode` are gone; *Try again* shows only after a failure. A refusal's
  reason now stays under its code (the session's next `offer` event for the same code wiped it at once) and goes with
  it; a dialog closed before the session answered draws nothing and leaves no ticker running (`clock`, a test's).
  `connect.renew()` stays, documented as rarely needed. A code the wallet read now waits 3 minutes for its login
  (`SEEN_WAIT_MS`), then a new one comes by itself — in front, its slot connected, never under a check, afresh after a
  refused grant — where it waited the slot's 30 minutes, even across a reload: without a button that was a dead end
  for a person who cancelled in Saltix. The guide (§2, §6, *Numbers*) says so. Tests: the countdown's text and ticks,
  one ticker for any number of codes and none after the dialog, Try again only after a failure, a refusal kept through
  the same code and gone with a new one, end to end through the server-held mode; a read code renewed at its three
  minutes and not before, never under a check, afresh after a refusal, waiting while hidden or reconnecting so a parked
  login is taken first, and kept across a reload. Mutation-tested: 19 mutants of the countdown, Try again, the
  refusal's keeping and the read code's wait, all killed.
- **The code changes by itself, at the page's pace** (Saltix 19-connect §15.4 and §10 as amended on 2026-10-29 by
  corvise/saltix #498, the owner's decision: a code shown for a minute, then a new one on its own, with nothing to
  press; `@saltix/connect` 0.2.0, no format change): `createConnect({…, qrLifeMs})` sets how long a code nobody scanned
  is shown before a new slot and new keys replace it — 2 minutes by default, 30 seconds to 10 minutes, at most 3 in the
  server-held mode, and anything else refused when the client is made (`qrLifeOf`, `QR_LIFE_MIN_MS`, `QR_LIFE_MAX_MS`,
  `SERVER_QR_LIFE_MAX_MS`); never once the wallet read the code or the visitor took it to Saltix, and only while the
  page is in front, with `wake()` now replacing at once a code that ran out while the page was hidden.
  `@saltix/connect/server` keeps an offer 5 minutes (`OFFER_LIFE_MS`, `SERVER_OFFER_LIFE_MS`; first the slot's 30), so a
  code relayed or photographed off a screen dies sooner, and the server-held page's 3 leave 2 for the sheet and the PIN.
  saltix.io's own sign-in page shows each code for a minute. The guide ([docs/connect.md](docs/connect.md) §2, §4, §5,
  *Numbers*), [docs/protocol/connect.md](docs/protocol/connect.md) (§10, §15.4) and the example's README say so. Tests:
  a code replaced at its life and not a millisecond before, at both bounds; never once read or handed off; waiting while
  hidden and replaced at once on `wake()`, a handed-off one's dropped slot opened again instead; every value out of
  bounds refused, the server-held mode's bound apart; a server-held code a fresh offer from the server at each change;
  an offer live a millisecond before its 5 minutes and gone at them. Mutation-tested: 12 mutants of the bounds, the
  server's life and its boundary, the client's and the session's use of the life and `wake()`, all killed.
- **Sign in with Saltix, the session at the server** (Saltix 19-connect §15, the server-held mode; `@saltix/connect`
  0.2.0; [docs/connect.md §5](docs/connect.md#5-the-two-modes-the-pages-own-and-the-server-held)): no format changes,
  the vectors hold, every Saltix released signs into it.
  - **`@saltix/connect/server`** for Node 20 and later: `createServerConnect({ node, network, genesis, origin, name })`
    makes and keeps the keys of every offer (5 minutes, bounded, the oldest dropped first) and hands the page only the
    public parts (`offer()`); `take({sid, payload}, admit)` opens each payload the page forwarded with `Q`'s secret and
    answers the server's word — `ignored`, `seen`, `reply` (kept), `refused` with its reason (`offer`, `spent`, a
    grant's, or the site's own from `admit`), `unchecked`, or `connected` with the account's public facts (never the
    grant's bytes) and the confirmation sealed for the page — in §15.2's order, reusing the page's own `verifyGrant`,
    the offer spent in the same step that takes the grant, a refusal spending nothing; `confirm(sid)`, `drop(sid)`,
    `size`. Telemetry of outcomes, reasons and timings only.
  - **The client's server-held mode**: `createConnect({ server: { offer, login } })` (or a `Courier` of the site's own)
    takes the offer from the server, opens the slot and shows the code as before, forwards every payload sealed as it
    came and in order, says it is checking once the wallet's reply was taken, renders `connected` with what the server
    answered (`Connection.answer`; `grant` absent — the page never sees the login's bytes), keeps nothing
    (`connection` is null: the session is the server's), delivers the confirmation the server sealed, and keeps the
    slot across a reload with no secret in it; `failed {reason: "server"}` when the server gives no offer, or one for
    another origin or name. `courier.ts` is the JSON both sides speak (`ServerOffer`, `Forwarded`, `Taken`,
    `Confirmation`) and `httpCourier`.
  - **The example site** (`packages/connect/example`, `npm run example:connect`): a whole site on Node's `http` module
    to copy — the two routes behind an `Origin` check and the limits (16 KiB a body, 10 offers a minute a client), a
    session cookie minted after the checks (HttpOnly, SameSite=Lax, Secure on https), `/me`, sign-out, an allow-list,
    a journal that names no address — with its page, the courier.
  - **The guide's §5 rewritten around the two modes** (the page's own, for display; the server-held, a server's
    login), the rule *never a hosted check as the only way*, and what a site must never do;
    [docs/protocol/connect.md](docs/protocol/connect.md) carries §15; `AGENTS.md`, the README and
    [docs/agents/sdk.md](docs/agents/sdk.md) name the mode. `Connection.grant` is optional now (absent in the
    server-held mode) and `Connection.answer` carries the server's own fields.
  - Tests: the server library (the login taken once, the second `take` refused as `spent`, a login for another slot,
    a stale `at`, a wrong signature, another origin or network refused and the offer kept, the node unreachable, the
    site's rule, the bound and the life of offers, two grants in flight, the vectors' grants, refusals, reply and
    confirmation through the server's path byte for byte), the client's mode end to end over a relay and a fetch the
    test plays (the state machine, the kept slot, the wire, the dialog), and the example's routes.
  - **The guide's third way, with worked examples and a test plan**: [docs/connect.md](docs/connect.md) opens with the
    three ways that share one sheet (a mini-app's, a page's, a server's), and §5 gains §5.1, a DApp's back end on Node
    (the two routes, a session cookie minted after the checks, the back end's own data by account, the swaps still
    signed in Saltix), §5.2, a plain website whose members' pages stay files (a sidecar with `/session/check`, nginx's
    `auth_request`, the members' list as `admit`, `next` a path of the site), and §5.3, the test plan a site runs
    against its own routes before it goes live (a login from a key the test holds and a node it plays: the login taken
    once, a replay refused as `spent`, a stale `at` as `time`, a wrong signature, another origin, slot, key or network,
    an unknown offer, junk ignored, the node down as `unchecked`, the site's rule, the `Origin` check, the session's
    end, a journal without addresses). [docs/protocol/connect.md](docs/protocol/connect.md) §15 is held to the
    amendment as merged (corvise/saltix `78618ec4`): the keys' kinds, the signer's rules of rule 5, the relay's side of
    `link_deliver`; the protocol index, `AGENTS.md` (what a site needs, in order) and the README name the third way.

- **Support for your app** (Saltix 19-connect §11.1, corvise/saltix #474, protocol version 9; [docs/support.md](docs/support.md)):
  an app's Connect profile names who answers its users, and the SDK holds every form to the network's rules.
  - **The profile's format 2**: `support` may be a Saltix address too, the owner's own or one whose holder signed its
    consent (`support_consent`, `SupportConsent`: the address's key over `"Saltix support consent v1"`, the network's
    genesis hash, the app's slug and its owner). `profileProblem`, `verifyProfile`, `checkGrainProfile` and
    `checkSiteProfile` read by a `ProfileReading` (the block's protocol version, the network, its genesis hash), with
    the refusals `consent_missing`, `consent_unneeded`, `consent_key`, `consent_slug`, `consent_owner`,
    `consent_signature`, and `version` for format 2 before version 9; `supportAddress`, `supportKind`,
    `supportProblem`, `supportAccount`, `signSupportConsent`, `verifySupportConsent`, `encodeSupportConsent`,
    `supportConsentFromJson`, `offlineOwner`, `grainOwnerPayload` (also a server key's proof's payload), and
    `supportConsentFromEnvironment`, which signs with the key in `SALTIX_SUPPORT_KEY`, never a file. A profile call of
    format 2 is protocol version 9's (`callVersions`), and `signGrainTx` checks its consent on the network it signs
    for. Held to `vectors/connect-profiles-v1.json`'s `support_address`, every case as a block of version 8 and one of
    version 9 read it.
  - **`grain support <contact>`** writes `connect.json`'s support contact in its canonical form and checks it as the
    network will: a link or an e-mail address; a username, refused when nobody holds it (whoever minted it would get
    the app's users' questions), said to open the app's chat when bound to it; an address of this network from
    protocol version 9, the owner's own or with its holder's consent (`--consent F`, or signed here from
    `SALTIX_SUPPORT_KEY`). `grain support consent` is the holder's side. `grain lint` takes format 2 and checks a
    consent's key and app; `grain profile` holds the profile to the network's reading (format 2 refused before version 9,
    saying when it comes; a consent of another network refused before anything is signed); `grain show` prints the
    support contact; the simulator's Connect sheet shows a username or an address as a chat. `readSiteProfile`
    (`@saltix/connect`) takes the network to hold a site's support address to.
  - **The support agent** (`examples/support-agent`, `npm run support-agent`): an app's support answered by its own
    program in the app's chat, which every user reaches: the app's notes (`faq.json`) first, a language model next when
    `ANTHROPIC_API_KEY` is set (Anthropic's SDK, loaded only then; a daily share per user; `chat.json` says `"ai": true`
    or it does not start), and a person's `@name` takes over when neither can answer or the user asks. It logs names
    and numbers, never what users wrote. An agent with an address of its own is not built:
    [docs/support-agent-address.md](docs/support-agent-address.md) says what it still needs.
  - Every project's `AGENTS.md` (and the SDK's `AGENTS.md`, `CLAUDE.md`, `docs/agents/app.md`) has *Support for your
    app*: the four forms, setting it, the consent, the agent, what a user sees.

### Changed

- **Pairing a server, version 2** (Saltix 24-app-studio §3a, corvise/saltix #488; the owner's rule of 2026-10-28: a
  developer copies one command from the app's page in Saltix, public data only, runs it and shows the QR code; the owner
  scans, compares the code and confirms with the PIN; no key, token or secret is ever shown, pasted or carried, and a
  coding agent never asks a person for a key, a token or an address they did not give it):
  - **`grain pair [--app <slug>] [--owner <address>] [--genesis <16 hex>] [--name <server name>] [--new] [--no-wait]
    [--timeout S]`** takes the command's three fields from the command line, else from the project (`app.json`,
    `.grain/pair.json`, `grain.json`'s slug), else, for an app the registry holds, the owner from its record
    (`grain_get`) and the genesis from the network; a new app needs `--app` and `--owner`, and it says so plainly. It
    reads the registry's record first (another account's, or retired: refused before anything is shown; naming the key
    already: finished), makes or keeps the pending key, signs the key's proof for the app and its owner (the very proof
    a `ConfigureGrain` of tag 39 carries), prints the app, the owner, the server's name (`--name`, the host name unless
    told), the code and the QR code (the terminal, the link, `.grain/pair.html`), renews the offer when it expires with
    nobody having scanned it, and **watches the registry** (the record's server keys, polled with a short backoff; no
    relay session, no mailbox, no message from the phone) until the key is named, then writes `app.key`, `app.json`
    (now with `owner`) and `.gitignore`. A key the registry names for another live app (`ServerKeyTaken` at the phone)
    is told `grain pair --new`. It waits until the key is named unless `--timeout S` bounds it; `--no-wait` shows the
    offer and returns.
  - **`@saltix/grain-server`'s `pairing.ts`** is version 2's: `PairingOffer` with `owner` and `proof` (fields and
    order as §3a), `PairTarget` with `pairCommand`/`parsePairCommand` and `pairTarget`, `makeOffer` signing the proof
    with `signServerKeyProof` (the one definition, `ConfigureGrain`'s), `offerProblem` checking the form, the version
    (an offer of version 1: "this offer is from an older SDK: update it and run `grain pair` again"; above 2: "update
    Saltix"), the network, the clock, the expiry, the owner and the proof in the specification's order, `judgeSlug`
    (`free`, `own`, `paired_already`, `another_account`, `retired`) over `slugRecordOf(grain_get's record)`,
    `offerProof` for the phone's call, `versionMessage`. Held to `vectors/server-pairing-v2.json` (synced at
    corvise/saltix `5c045a9f`): the command, the offers in English, Russian and unnamed, the proof's message and
    signature, the slug's verdicts, the owner's signed `ConfigureGrain`, and all 42 refusals.
  - **`grain status`** says `waiting` (an offer shown, the registry not naming the key yet) in place of `pairing`, with
    the app and the owner the offer is for, and names the whole command when it knows no fields; `grain doctor`'s key
    finding and next step follow. **A developer key made in Saltix** (`app.key` without an `app.json` naming it, or
    `SALTIX_APP_KEY`) still works, with a warning at the server's start (`appKeyFromEnvironment`'s `warn`, the console
    unless told: `DEVELOPER_KEY_WARNING`, `keyPairedHere`) and in `grain status` and `grain doctor` to pair a server in
    its place; Saltix makes no new ones (§3, retired).
  - The pages that describe pairing or developer keys say so: `docs/first-app.md` (the command from the app's page,
    the brief with the owner's address and the three facts as placeholders), `docs/agents/app.md` and `AGENTS.md`
    (run `grain pair` with the fields from the app's page, show the QR code, wait for the registry; the never-ask rule
    in bold), `docs/agents/README.md`, `docs/protocol/app-studio.md` (§3 and §3a from the specification),
    `docs/how-it-works.md`, `docs/chats.md`, `docs/devex.md` (the steps' log: `fields`, `record`, `offer_renewed`,
    `registry`'s reasons), `docs/payments.md`, the templates' `AGENTS.md` and README, the README and the example.

- **The docs say what an app meets on the network now** (corvise/saltix `fbbc06c3`): Saltix's test network runs
  Consensus 2 since its v15 of 26 October 2026, so a block the node shows is final at its committee's certificate and one
  confirmation is enough to deliver on (`docs/payments.md`, the wallet interface's *Confirmations*); an epoch is 1 600
  certified beacon heights, reckoned by `node_status.pace` and `epochs_ahead`, never `genesis_time + epoch ·
  epoch_slots` (the wallet interface's new *Epochs and their times*, with `node_status`'s `epoch_heights`, `pace`,
  `epochs_ahead` and `committee`); the test network runs protocol version 6 and takes 7, 8 and 9 at epochs 60, 96 and
  132 (`docs/protocol/basics.md`, where version 1 was "what every network runs"); ask for SALT in an invoice from
  version 4, since WORK lives in the pools' books; donations are the owner's switch in Saltix, which the SDK reads and
  never sends (`AGENTS.md`'s *Donations to your app*, the README); the node installs on macOS and Windows too.
- **The vectors are synced at corvise/saltix `6671fabb`** (#474's head), and the SDK follows what the sync brought:
  **usernames alone** (the numbers left with the v15 genesis, 2026-10-25): `Handle` is `{ name }`, a number's text
  (`+0 777 1234`) reads as no handle, and `grain bind` says so; `grain_get`'s `donations` (`RegisteredGrain`), whose
  call `SetGrainDonations` (tag 76) the SDK does not send, said in the test that skips it.
- **The pool vocabulary** (corvise/saltix #337, the owner's decision of 2026-10-22; a breaking change of the wallet
  interface's words, with no aliases): the mining layer speaks the words of mining, here as in the protocol. A city is a
  **pool**, its governor the **operator**, its node's signing key the **pool key**, a citizen a **miner** with a
  **mining license**, the labor exchange **earnings**, the labor fund the **work fund**, subsidies **payouts**. What the
  SDK reads changed with it: `exchange_list`'s rows carry `pool` and `pool_key` (once `city` and `operator`; the CLI's
  `Exchange`, `grain sponsor open --exchange <pool>`), a grain's `ratings` are `{count, sum, miners_count, miners_sum}`
  (once `citizens_*`; `GrainRatings`), `grain_list` sorts by `miners` and `grain_ratings`' rows say `miner`. The golden
  vectors are synced at corvise/saltix `e6448704`, main's merge commit of #337: `access-v1.json` (`pool_key_*_hex`,
  `pool_hex`, its rules) and `handles-v1.json` (the reserved names `pool` and `operator`) changed in words only, no byte
  of any Borsh form or signature. The protocol pages, `AGENTS.md` and the guides use the new words; the old ones
  survive only in this changelog's history.

### Removed

- **Version 1's exchange through the relays**: the `SGP1` frames (`PairRequest`, `PairAnswer`, `PairFrame`,
  `encodePairFrame`/`decodePairFrame`), `judgePair`, `answerPair`, `checkPairAnswer`, `PAIR_ANSWER_WAIT_MS`,
  `grain pair --accept`, `--slug` (now `--app`) and `acceptHint`; `vectors/server-pairing-v1.json`. On protocol version
  6 the messenger's gate held both frames, so version 1 could not pair, and nothing in use was paired by it.

### Fixed

- **The simulator's node answers Consensus 2's clocks, as a node of 0.2.5 does** (Saltix 43-consensus-2 §8;
  [the wallet interface](docs/protocol/wallet-interface.md#epochs-and-their-times)). `createDevRegistry`'s
  `node_status` modelled the longest chain only, a block a slot, so an app tested against it never met the test
  network's two clocks. It now gives `epoch`, `epoch_slots`, `epoch_heights`, the registry's `position` (the next beacon
  block's, `⌊(height + 1) · E / E_H⌋`) and `pace` (the ms a height takes), consistent with its own heights: the slot clock
  reads the heights at their pace and runs ahead of the position, as on the test network, and a record's `registered`,
  `updated` and `retired` are positions. `clock` (`DevClock`) chooses: Consensus 2 by default (1 600 heights of 2 400
  positions an epoch, `DEV_PACE_MS` 2 000 ms a height), its pace not measured yet (`measured: false`, `pace: null`), or
  the longest chain (`kind: "longest"`, the old answers).
- **`chat.paymentOf` finds a WORK invoice paid on chain** ([docs/payments.md](docs/payments.md)). On a network of
  protocol version 4 or later — the test network is one — no account holds WORK on chain, so a WORK invoice is paid
  from the payer's book or in SALT of the same integer on chain (Saltix 35-work-on-layer-2 §3.4), and `paymentOf`
  counted only a payment in the invoice's own asset: one paid in SALT was never found. It now counts SALT of the same
  integer for a WORK invoice (`paysAsset`, exported for `findPayment`'s callers); a SALT invoice is still paid in SALT
  only, and a payment from a book is not on chain.

### Security

- **`grain pair` pairs only the app the developer named or confirmed** (Saltix 24-app-studio §3a). Before, an offer that
  named no app (no `grain.json`, no `--slug`) took itself as paired with whatever app the registry first named the key
  for: whoever saw the offer (a shared screen, a pasted log) could ask for an app of their own, name the key for it with
  the proof they got, and this computer wrote `app.key` for that app and served it. Now such an offer answers whoever
  asks, prints "Saltix asked to pair this server with S, owner …" and writes nothing: `grain pair --accept S` confirms
  the app once the user says it is the one they meant, `grain pair --new` makes a new key and offer otherwise; `grain
  status` says "asked to pair it with S, not confirmed" and names the same command. An earlier offer's answer counts for
  nothing once a new offer is shown. The offer's `--name` is kept with it, so `--accept` need not repeat it.
- **A key file signs on test networks only** (12-grains §10): `grain publish --key`, `retire`, `rate`, `access`,
  `profile`, `bind`, `configure` and `app-key make` are refused when the network is `mainnet`, before anything is
  uploaded or sent; the owner's Saltix signs there from the QR code. `grain sign` (offline) is unchanged.
- **A key file, a chat's store or `app.json` under `public/` goes into no bundle**: `grain bundle` and `grain publish`
  refuse it by name (a bundle is uploaded before the owner signs and served by the network to anyone by its hash),
  `grain lint` reports it as an error first, and `grain dev` never serves such a file.
- **`grain dev` listens on `127.0.0.1` by default** (`--host 0.0.0.0` for a phone on the same network; the Android
  emulator reaches the host's loopback at `10.0.2.2`): it signs with `owner.key` and takes writes to its development
  registry, which were open to the whole network before.
- **A trust anchor's certificate pin is never replaced by a `relay_list`**: the relays a gateway starts from
  (`PUBLIC_RELAYS`, `--relay`) keep their pins; one relay's list re-pins only relays it discovered.
- **An answer from a node or a relay is read up to 4 MiB** (`MAX_ANSWER_BYTES`): `rpc`, the gateways and
  `relayRequest` refuse a longer one instead of buffering it.
- **CI pins its actions by commit and runs `npm ci --ignore-scripts`**; the docs say the same.
- **The support agent's model answers at most 500 questions a day for all users together** (`perDayTotal`,
  `MODEL_QUESTIONS_PER_DAY_TOTAL`, `SUPPORT_MODEL_DAILY` in `examples/support-agent/server.mjs`), then a person takes
  over until the day turns. A user's daily share (20) is per key in the app, and keys cost nothing to make: a flood of
  new accounts could have run up the app's bill without end (the threat audit of 2026-10-28). The hand-over card says
  why, the log counts `why: "total"`, and the per-user map holds at most the day's total users.
- **`PUBLIC_RELAYS` pins the test network's current certificates**: a relay makes a new certificate when its network
  starts over, and the pins were the previous network's since 2026-10-26, so every call through the public relays
  failed on them (and a developer was pushed to pass unpinned endpoints). The comment no longer claims the
  certificates outlive a reset.

### Changed

- **The golden vectors are the protocol's at `a40da88d`** (`vectors/SOURCE`): `accounts-v1.json` with `device_key_forms`
  (a P-256 key in SEC1's compact form `05 ‖ x`, which protocol versions 1 and 2 take as a device key and version 3
  refuses), `images-v1.json` with the fourth blob kind (`token_logo`, tag 2), `handles-v1.json` with numbers of
  protocol version 3's form and `relay-v1.json`. `deviceKeyValid`, `sameDeviceKey` and `verifyByDeviceKey` take the
  compact form as one key with its compressed form (`compressedP256`), so a device added that way in version 1 or 2
  keeps signing in a key event log, a member proof and a Connect grant; `NAMED_KINDS` has `token_logo`; `displayHandle`
  writes a ten-digit number that starts with a code of three equal digits as `+0 777 123 4567`. Numbers of version
  3's fixed form (a leading zero) are not read yet: the test says so where it skips them. docs/agents/sdk.md: the
  vectors are synced with every change of the protocol's.

### Added

- **`@saltix/connect`: the link to Saltix keeps the page, and a page unloaded on the way comes back to its slot**
  (Saltix 19-connect §14.1; the owner, 2026-10-21: on Android Chrome the https link opened in the same tab navigated the
  tab, the page unloaded and its slot died, and the wallet spun against nothing). `offer.app` is what Open Saltix
  points at: on Android an intent link (`intent:1:…#Intent;scheme=saltix-connect;package=io.saltix.app;
  S.browser_fallback_url=<the https link>;end`, `offerIntentLink`, `offerAppLink`, `isAndroid`), which the browser
  hands to the installed app without navigating; the https link elsewhere. The session keeps its slot in
  `sessionStorage` (`keep`, `KEPT_SLOT_KEY`: the slot id, `Q`'s secret, `P`'s public key, whether seen or held; never a
  private key) and `start()` opens the same slot again on a reload within its life (`connect_resumed`,
  `connect_resume_failed`); `start({fresh: true})` and `connect.renew()` make a new one; forgotten once connected.
  A payload the relay held for a parked slot (09-relay §10.3 step 6a), sent right after `link_opened`, is taken on
  resume and on a reconnect. While the page is hidden the session dials nothing after a dropped connection (a phone's
  browser behind Saltix has no network) and opens the slot on `wake()`. `Phase` and `OfferView` carry `app`;
  docs/connect.md §6 items 3–4.

- **`@saltix/connect`: connection feedback** (Saltix 19-connect §14, the owner's reference standard, 2026-10-21). The
  session keeps the wallet's `ConnectReply` (a payload of first byte 2: the wallet's reply slot, its key and the login
  it goes with) and, when a grant checks, raises `connected` at once and then confirms the login to that slot
  (`ConnectConfirm` sealed to the reply's key with `aad = reply sid ‖ P`, `link_deliver` on the page's own slot
  connection, `link_delivered` waited for 5 s) before the slot closes; telemetry `connect_reply` and `connect_confirm
  {outcome}`. `encodeReply`, `encodeConfirm`, `decodeConfirm`, `checkConfirm`, `CONNECT_DELIVERY_MS`,
  `CONNECT_CONFIRM_MS`, `CONFIRM_DELIVERED_MS`. The dialog's Open Saltix link opens in the same tab (no
  `target="_blank"`): the page stays where the visitor returns to. docs/connect.md §6 is the page's checklist;
  docs/protocol/connect.md §14 the protocol; vectors synced to corvise/saltix `a6d0de6b` (`reply`, `confirm`,
  `refused_confirms`; a payload of first byte 2 is a reply, the refused grant of another version is `version-3`).

- **Ready for protocol version 2** (24-app-studio §2, 13-accounts §6.1, 23-upgrades §6a):
  - `grain configure` sends `ConfigureGrain` in the form of the version the network runs: bare keys (tag 34) in
    version 1, each key with its proof (tag 39) from version 2, signed here by its key file. A key given as bare hex is
    refused from version 2, and the owner's Saltix is pointed to `grain pair`.
  - Every signed call passes `windowFor` (`versions.ts`). A call the network's version does not take is refused. One
    of a form a scheduled version retires is valid at most until the slot before the switch, and is not sent in the last
    30 slots before it.
  - `callVersions` (`@saltix/grain-server`) gives each registry call's versions: `ConfigureGrain` 34 until 2, 39 from 2,
    and a sealed manifest without a source from 2.
  - `checkLog` and `keySpeaksFor` take a managed account's quorum in either form, all its signers in one. A quorum cut
    down to one signer is refused, as is one whose signers sign two forms. Held to `vectors/accounts-v1.json`
    (`quorums_v2`), now synced with the others.

- **`grain dev --check --tap` taps the buttons a tap brings up** ("Clear history" once there is a history): after each
  tap the simulator names the buttons shown that were never seen (`saltixSimulator.more()`), tapped in their turn within
  30 buttons and 40 s; those left are a warning ("N buttons appeared later and were not tapped").
- **`shortAddress`** in `@saltix/grain`: an address as Saltix shortens it (`dsalt1qabcd…uvwxyz`).
- **Wait lines say their limit**: `in the pool, waiting for a shard block (1:39 of up to 6:00)`.

- **`grain dev --check --tap`**: after the layout pass, each of the page's buttons tapped once (at most 30, never a link)
  by real pointer events, as a person taps: a tap after which the page throws, or asks Saltix for something it refuses,
  is an error; one that changes nothing on the page and asks for nothing, a button something covers, and a page that
  would leave for another origin are warnings; a screenshot after each tap in `.grain/check/`. Bounded and safe: 40 s
  for all taps, documents from elsewhere stopped before they load, no window opened, and payments declined (4001) by the
  simulator, which a tool now drives (`saltixSimulator.drive()`, `buttons()`, `aim()`, `calls()`).
- **`grain doctor`'s exit status**: 0 nothing left to do, 1 something to do (`next:` says what), 75 nothing but waiting
  for the network (sysexits' EX_TEMPFAIL); `wait` lines, `outcome` and `exit` in `--json`; the log says `waiting`, and
  `end` `waiting` `exit_75`. Documented in the README with a note for agents and scripts written for exit 1.
- **Doctor follows every transaction a key file here sent until it lands**: `grain access` and `grain profile` keep
  theirs in `.grain/publish.json` beside `grain publish`'s, and doctor says where each stands (in the pool, in a block,
  not seen yet), that it landed (`ok registry v1 registered (the transaction sent at … landed)`), or that it can land no
  more, with the command that sends it again.
- **Nothing to change, nothing sent, for every owner's call**: `grain access`, `configure`, `bind` and `profile` compare
  with the registry (a profile by its words) and say "nothing to change" (exit 0) instead of signing the same again;
  checked again when a call is built anew after the account's earlier one landed.
- **Where the bundle goes**, said once in docs/how-it-works.md for every protocol version (the network's keepers
  always; the manifest's `sources` none from version 2, addresses of the network's own copy at up to 3 relays before
  it) and linked from the README, AGENTS.md and first-app.md.

- **A key file's first publish makes the app private in the same breath**: `grain publish --key owner.key` sends
  `SetGrainAccess` private right behind `RegisterGrain`, with the next nonce, before the registration lands (the pool
  takes a nonce ahead; a shard's registry calls reach the registry in their order), so the app is never public in
  between and the publish takes one transaction's time, not two. What it sent is kept in `.grain/publish.json`
  (`sent`, `private_pending`): a run cut short, or `--no-wait` (now taken with a key file too), is finished by the next
  run, which waits for it rather than sending it again; a call that makes the app private and is lost is sent again
  until the registry says private. `grain doctor` says what is on its way, and **public, but should be private** with
  the fix; `grain access` in the project ends it.
- **Waits said as they go** (`wait.ts`): a registry call, an owner's Saltix, an earlier run's transaction — what it waits
  for, where it stands (in the pool, in a shard block on its way to the registry) and for how long; one line rewritten on
  a terminal, a line when the stage changes and every 15 seconds elsewhere. A transaction is waited for 6 minutes (was
  3). The docs state the times (about 1.5 to 2.5 minutes a registry call on the test network, up to about 6 for a first
  publish) and tell coding agents to run such commands in the background, with a timeout of 10 minutes or more, or with
  `--no-wait` and then `grain doctor`.
- **`connect-template`**: `grain lint` warns, and `grain profile` refuses before anything is signed, a `connect.json`
  whose tagline, about, privacy or highlights are still `grain init`'s words about its counter or hello chat.
- **Who opens the app**, said once `grain publish` is done: anyone; its owner and members in Saltix; or, for a private
  app a key file owns, nobody until a member is named, with the command that names one and the simulator to try it.
- **`grain show --json`**: the registry's record and nothing else; without it, a summary in words.
- `grain doctor` shows the fees of a first publish (the pool's floor for its two transactions) beside the deposit, and
  checks `connect.json` (as `grain lint` does, the template's words included) until the registry can hold the profile;
  it says whether the app is public or private.
- `grain.json`'s `permissions` explained in every project's README and AGENTS.md, and in docs/agents/app.md.


- **`grain dev --check`**: the simulator driven headless in the Chrome, Chromium, Edge or Brave of this computer
  (`CHROME_PATH`), over `--remote-debugging-pipe`, with a profile and a temporary directory it removes after: the
  Connect sheet, the page's load, then every screen it plays (a phone, one on its side, the Galaxy Z Fold's three sizes,
  an iPhone-like screen) in both themes, judged by pure functions (`judge`): an error for something tappable under the
  wallet's controls, a page that throws or does not load, a Connect profile a wallet refuses; a warning for a sideways
  scroll, something under a system bar, a request the wallet refused, one look for both themes. A screenshot of each
  screen and `report.json` in `.grain/check/`, exit 1 on an error; no browser downloaded, and without one it says so.
  The simulator shows the project's icon (`/_icon.png`, the one `grain.json` names) on its Connect sheet and splash, and
  answers a tool through `window.saltixSimulator`.
- **`grain icon --monogram L`**: an icon to the standard with no picture, one or two of A–Z and 0–9 drawn bold inside the
  keyline circle on `--background` or a tint the slug picks, the ink white or dark by contrast, from a stroke font of
  the SDK's own (the same bytes on any computer); checked, previewed and named in `grain.json` as any other.
- **`grain init --sign-in`**: the page for some people only, which checks first and renders after; `grain init` alone
  now makes a page that works on its own, with no gate.
- **A quick path for a page-only app** at the top of `AGENTS.md` and the README, and *No phone, test network* in
  `docs/how-it-works.md` and `docs/agents/app.md`: from an empty folder to a published page, every command and nothing
  about servers; a project's `AGENTS.md` for a page leads with a page's steps and rules, the server's after.
- **Decisions** in `docs/agents/sdk.md`: what the SDK decided, why, and what it rejected.

- **`grain publish` puts a page straight into the Saltix network** (Saltix 32-images §7.3, 12-grains §8, §10): no
  server, host, domain or certificate of the developer's. It seals `public/` (the bundle check every node runs, run here
  first), names the sources by the network's protocol (`node_status.protocol.version`: none from version 2; before it
  the network's own copies, `https://<relay>/_blob/grain_bundle/<hash>` at up to 3 relays of its relay list, those
  offering space first by the bundle's placement), and uploads the bundle in pieces of 256 KiB at a relay's gateway
  (`blob_put`): with `grain pair`'s `app.key` (or `--app-key`, `SALTIX_APP_KEY`) at once, on the server key's
  `SignedBundleUpload` statement, so the network holds it pending for a day and the owner signs whenever they like;
  without one, once the registry names it. Then the publishing QR code (and `.grain/publish.html`) or `owner.key`, the
  registry watched, and the icon uploaded unless the network holds it. Progress on a terminal or in quarters for an
  agent; `offset` resumed from `received` (from 0 after a failover), `busy` and `rate_limited` waited out, a network
  that does not answer tried again, every refusal said in words with what to do. Run again it finishes what a break left;
  a version not above the registry's is raised to the next; `--no-wait` returns once the QR code is shown. `--hosted`
  publishes a page at the developer's own origin; `grain init`'s placeholder origin is sealed; a chat-only app as it is.
  An `owner.key` of another account than the registry's owner (an app made in Saltix) asks the owner's Saltix instead.
  Every step goes to `.grain/log.jsonl` with stable reasons, and where the publish stands to `.grain/publish.json`.
- **`grain icon`** makes a 512 × 512 icon to Saltix's standard (32-images §3) from any PNG or JPEG: fitted (`--fit
  crop|contain|mark`, a logo's mark inside the keyline circle by default), flattened onto `--background` or the
  picture's own ground, converted to sRGB (ICC matrix-and-curves profiles, a PNG's gamma), turned by EXIF, resampled
  with a Lanczos filter, written with only the chunks the image check takes, in true colour or a palette when that is
  what fits 64 KiB; it prints the hash first, checks §3.4 (256 × 256 taken with a warning, the mark outside the keyline
  circle, a small mark, a pure white or black ground), writes a preview of the icon in the rounded-square mask at 24, 40,
  56 and 96 dp on dark and light with its zones, and names it in `grain.json`. `grain lint` holds the project's icon to
  the same checks. [docs/icons.md](docs/icons.md).
- **`grain doctor` knows where a page's publish stands**: `not_uploaded`, `pending`, `waiting_for_owner`,
  `pending_expired`, `published` (`--json`: `publish`), whether the network holds the bundle and the icon, and that a
  page alone needs no paired key.
- **`@saltix/grain-server`: named blobs** (`named.ts`, `bundle-upload.ts`, `blobs.ts`): the image check and the bundle
  check (`checkImage`, `checkBundle`, `namedProblem`, `namedHash`, `monogramColour`), the server key's statement
  (`signBundleUpload`, `encodeSignedBundleUpload`/`decodeSignedBundleUpload`, `bundleUploadProblem`), and putting blobs
  into the network (`putBundle`, `putIcon`, `getBlob`, `blobHeld`, `BlobRefused`), held byte for byte to
  `vectors/images-v1.json`, refusals included. `chat.proposeUpdate(next, { bundle })` puts a sealed update's bundle into
  the network before the owner is asked. `manifestProblem` takes the protocol version (`NETWORK_BUNDLES`: a sealed
  manifest may name no source from version 2). `@saltix/grain-server/dev`'s registry takes `blob_put` and `blob_get` as
  a node does, and names relays with their keys and space. Mutation-tested: 22 of 22 mutants killed (the statement's
  message, Borsh, domain, key, time and signature checks; the icon's byte bound, sides, squareness and alpha; `grain
  icon`'s 64 KiB, 512 and keyline; the upload's resume, waits and statement; the publish's statement and sources rule).
- `vectors/images-v1.json` synced (`scripts/sync-vectors.sh` copies it); `docs/protocol/images.md`, the protocol's
  32-images as an app needs it.

- **Pairing a server by QR code** (Saltix 24-app-studio §3a): no key is copied any more. `grain pair` makes the server's
  Ed25519 key on the computer that runs it (`.grain/pair.key`, owner-only, never printed or logged), shows its offer as
  a terminal QR code (colours set on a terminal; plain half blocks elsewhere, for an agent's output), a link
  `salt:grain-pair?o=…`, `.grain/pair.html` and a 6-digit code; answers the owner's Saltix through the relays (one app
  and one owner per offer, with the key's proof for them; `other_app`, `used`, `not_owner`… otherwise); watches the
  registry until it names the key (`--timeout`, resumed by running it again), then writes `app.key` (owner-only) and
  `app.json` and keeps `app.key`, `*.key` and `.grain/` out of git. `--new` pairs a new key (rotation); `--no-wait` shows
  the offer and returns, for an agent that must show it before it waits. `@saltix/grain-server`: the formats
  (`makeOffer`, `encodeOffer`/`decodeOffer`, `offerLink`/`parseOfferLink`, `offerProblem`, `offerCode`/`offerCodeText`,
  `offerAddress`, `keyFingerprint`, `encodePairFrame`/`decodePairFrame`, `judgePair`, `answerPair`, `checkPairAnswer`,
  `signServerKeyProof`/`verifyServerKeyProof`), held byte for byte to `vectors/server-pairing-v1.json`, refusals
  included.
- **`grain status`** (paired, pairing, unpaired, revoked, replaced, retired, unregistered, other_network, invalid,
  unknown, and the command to run next; `--json`; exit 0 only when paired) and **`grain doctor`** (`.gitignore`, the
  key, its file's mode, `chat.json`'s version, `npm install`, the bundle, what the registry holds, the Connect profile,
  then the exact next step).
- **The steps' log**: every command run in an app's project appends its steps to `.grain/log.jsonl` (the command, the
  step, its outcome, a stable reason code, the milliseconds, the network's kind; never a key, an address, a slug, a path
  or anything typed: codes only, enforced before writing). The codes: [docs/devex.md](docs/devex.md#the-steps-log).
  `SALTIX_GRAIN_LOG=off` turns it off.
- **A server refuses to start unpaired**: `appKeyFromEnvironment` (`SALTIX_APP_KEY`, `SALTIX_APP_KEY_FILE`, or `app.key`)
  throws `ChatSetupError` `chat_unpaired` (exit 78) saying to run `grain pair`, and `chat_key_exposed` for a key file
  others may read; the server `grain init --chat` makes and `examples/hello-grain` use it. The registry's refusals now
  say `grain pair --new` instead of "make a new developer key".
- **`ConfigureGrain` of protocol version 2** (tag 39, `configureProven`: each key with its proof), byte for byte to the
  vectors' `configure-v2`; no network runs version 2 yet.
- The agents' rules start from `grain status` → `grain pair` → show the QR code and wait, and never ask the user to paste
  a key (rule 1 of every project's `AGENTS.md`, its "Start here, every session", `docs/agents/app.md`, the README,
  `docs/first-app.md`); the developer key stays as the fallback for a host where no command runs.

- **How a mini-app works, on one page, read first** (`docs/how-it-works.md`): the pieces (Saltix, the registry the
  owner's phone signs, the page in a WebView with the bridge, the chat, the program that connects out to the relays with
  no domain, open port or certificate, its paired key, the relays) and what runs where; **Do I need a server?** (a page
  alone, or users together live, need none; a chat, payments, shared state, notifications and a page for some people
  only need a program); **the lifecycle as one checklist** (one app, one project, one key; set up and pair; build; the
  standards; try it; publish; run the program; updates and key rotation); publishing a page today (a sealed bundle at
  any HTTPS URL, `grain publish --wallet`) and what is coming (the network hosting the bundle); running the program on a
  computer or a small server. The README's first line tells whoever holds a `saltix-app:1:` key where to start (this
  page and `AGENTS.md`) and that the key belongs in `app.key`, never in a chat or a commit; `AGENTS.md`, `docs/agents/`
  and every project's *Start here, every session* send a reader there first.
- **`AGENTS.md` starts with what an agent given Saltix's brief or a developer key does**: how it works and its table,
  the key's public parts only, the app's own project beside the checkout, pairing (`grain status`, `grain pair`: show the
  QR code or `.grain/pair.html` and the 6-digit code and wait, `grain doctor`), never asking for a key, **one app, one
  key, one program** (never the example or a second program on an app's key, never another app's key or slug), git, a
  key pasted anyway, `npm start` and the first answer. `docs/first-app.md`'s *Building with a coding agent* carries the
  brief Saltix copies beside a developer key (**Copy brief for a coding agent**, word for word with placeholders, never a
  key), what the person and the agent each do, the first test and a leaked key; rule 1 of every project's `AGENTS.md`
  says one app, one key, one program. `docs.test.mjs` holds the README's line, the first steps, the brief and
  how-it-works' tables and checklist to their words; `agent-docs.test.mjs` holds every `grain` command that `AGENTS.md`,
  the README, how-it-works and the first app name, as well as `docs/agents/`, to the help.
- **The protocol, as an app needs it, in the SDK** (`docs/protocol/`): the repository is public and the protocol's own
  is not until the main network launches, so the app-facing parts of its specifications are written here under their
  names and section numbers, each page naming the protocol commit it was read at: [grains](docs/protocol/grains.md)
  (12-grains: the manifest, the registry's grain calls, the bridge and the page's frame, sign-in and the team's member
  proof, invoices, storage, relays and notifications, the container, bundles, publishing),
  [grain chats](docs/protocol/grain-chats.md) (22-grain-chats), [the app studio](docs/protocol/app-studio.md)
  (24-app-studio), [Saltix Connect](docs/protocol/connect.md) (19-connect), [relays](docs/protocol/relays.md) (the client
  protocol a server speaks, files, sponsors), the [wallet interface](docs/protocol/wallet-interface.md) and the
  [basics](docs/protocol/basics.md) (encodings, domains, keys, addresses, amounts, transactions, usernames, protocol
  versions). [vectors/README.md](vectors/README.md) says what each golden vector holds: the protocol's own bytes. Every
  link to the protocol's private repository (and to the wallet's) is gone from the README, `AGENTS.md`, `CLAUDE.md`,
  `docs/`, the packages' descriptions and comments and the projects `grain init` makes, which now link the SDK's pages
  (`PROTOCOL_DOCS`). `protocol-docs.test.mjs` follows every link and anchor of every page and refuses a link into the
  private repositories or a spec file a reader cannot open.
- **Check first, render after** (Saltix 12-grains §5.1a): a page signs in and learns what the account may do before it
  shows anything. `grain.signIn({ url })` (`@saltix/grain`) posts to the server's `challenge` and `session` routes and
  forwards Saltix's login with its `member` as it came (the account's member proof for the app's team and a private
  app's members, `null` for anyone else, absent from Saltix 0.1.53); `gateOf(signIn, TEAM)` says what to draw: `open`,
  `refused`, `update`, `declined`, `failed` or `outside`; `Rights`, `TEAM`. The server's side: `SignIns` (challenges
  spent once, the login, the proof) with `SignIns.of(chat)`, `ChatServer.member(proof, key)` (the proof checked as a
  request's against the registry and the account's keys; a public grain counts its team alone; a team member's proof
  says where their chat is; `ChatMemberUnchecked` when the node does not answer), `rightsOf` and `signInAnswer`.
  `grain lint` warns (`render-before-sign-in`) about a page that signs in and shows anything outside its splash
  (`data-grain-splash`) in its HTML, or marks no splash. `grain init`'s page shows a splash until its gate decides
  (`SIGN_IN`, `FOR`), then the app or a refusal page. The simulator's sign-ins carry the account's proof by the
  development registry, and play Saltix 0.1.53 (no `member`). `AGENTS.md`, every project's `AGENTS.md` (a tenth rule)
  and `docs/agents/app.md` say so.
- **Every app ships a Connect profile** (Saltix 19-connect §11–§12, 12-grains §10): `grain init` writes `connect.json`
  (every template, chat-only included: the JSON form's `profile` without `owner` and `revision`, in English and Russian,
  describing the app it makes). `grain lint` fails without it and checks every rule of the format with the field and
  its limit, the privacy summary (required when the manifest asks for `address` or `storage`), the subject's slug, the
  icon file (`icon.png` or `public/icon.png`: 256×256, the hash `grain.json` names), the Borsh size; it warns about an
  empty about, English alone, owner or revision given, a link too long for a QR code, and each permission nothing in
  the app's sources uses ("asks only for what it uses"). `grain profile` sets it: a QR code of `salt:grain-profile?p=…`
  for the owner's Saltix (waiting for the registry), or with `--key` signed at the registry's revision and one and sent
  as `SetGrainProfile`; `--clear` removes it. `grain show` prints the registry's profile and whether a wallet takes it.
  `grain connect-profile --origin --name --category --key [--owner] [--revision] [--out]` signs a website's profile for
  `/.well-known/saltix-connect`. `AGENTS.md`, every project's `AGENTS.md` (a ninth rule) and `docs/agents/app.md` (the
  Connect profile: how to write a good one) say so.
- **The simulator previews the Connect sheet** (Saltix 19-connect §12): before a grain opens, from `connect.json`
  (`grain dev` and `npm run dev` serve it at `/_connect.json`; `examples/hello-grain/connect.json`) and the manifest:
  "Saltix Connect", the identity, "In its own words", "To continue, sign in" with a row per permission (the address
  worded "It can follow your activity on the blockchain: balances, transfers, names", the address and notifications
  behind switches off by default), the privacy summary and links, Continue or Cancel (Back cancels), inside the page's
  frame below the controls' band. Continue records the sign-in and the switches; **Show it again** replays it.
- **`@saltix/connect`** (packages/connect, Saltix 19-connect §2–§5, §13): "Sign in with Saltix" for websites and
  DApps, the page's side of Saltix Connect ported from the explorer's tested `explorer/src/connect/`. `createConnect({
  network, relays, node, name, origin?, genesis? })` runs the session (keys, a link slot through relays the page reaches,
  the offer as text, link and QR code, `ConnectSeen`), checks the grant (rules 1–5, the account's key event log from the
  page's node) and keeps the connection 30 days in `localStorage`; events `offer`, `seen`, `checking`, `connected`,
  `refused`, `failed`, `reconnecting`, `disconnected`. `signInButton(el, { lang, theme, onClick })` and `connect.css`
  draw the button standard (Saltix's mark, navy or white, at least 44 px, radius a quarter of the height, classes only
  for a strict CSP); `openConnectDialog` shows the QR code titled "Saltix Connect" ("Scan with Saltix to sign in", on a
  phone "Open Saltix"); `readSiteProfile` reads a site's `/.well-known/saltix-connect` as a wallet does. Also one
  self-contained ES module, `dist/saltix-connect.js`, for a site without a bundler.
- **The Connect profile** (Saltix 19-connect §11, 12-grains §3 and §10; vectors `connect-v1.json` and
  `connect-profiles-v1.json` synced from the protocol's pull request 224): `@saltix/grain-server` reads, writes, signs and checks a
  service's own signed words about itself (`profile.ts`: `profileProblem` with the node's reasons, `encodeProfile`,
  `decodeSignedProfile` canonical only, `profileFromJson`/`signedProfileFromJson`/`profileToJson`, `signProfile`,
  `verifyProfile`, `checkGrainProfile`, `checkSiteProfile`, `checkProfileOwner`, `httpsLinkOk`, `supportOk`), the
  profile link `salt:grain-profile?p=` (`profileLink`, `readProfileLink`), the owner's `SetGrainProfile` call (tag 38:
  `GrainCall` `{profile: {slug, profile}}`, `RegisteredGrain.profile`), and key event logs checked offline
  (`keylog.ts`: `checkLog`, `keySpeaksFor`), a port of the explorer's. `@saltix/grain-server/web` exports what runs in a
  web page. Ed25519 signatures are now verified strictly, as the node does (`verifyEd25519`; a small-order key or a
  non-canonical encoding verifies nothing), and a Borsh string keeps a leading U+FEFF, as the node reads it.
- **The card design standard** (Saltix 22-grain-chats §4, §5a; vectors synced from the protocol's pull request 221): `card().code(text)`
  and `card().poll(question, command, options, {chosen, closed, tally})` (blocks 6 and 7, typed by the spec when sent:
  `Card.typedBlocks`), `ask.update(card)` to answer a tap in place of the card tapped (a poll's new counts), the
  standard's rules (`cardLayout`, `isDestructive`, `pollLook`, `shares`, `perRow`, `isToken`, `isImage`, `isWide`,
  reproducing the vectors' `cards`), and its lint (`lintCard`, `assertCardStandard`, `CARD_LIMITS`; `ChatServer` logs
  `card_standard` once per rule broken). The simulator draws cards by the standard: the action bar under the capsule,
  emphasis, choices, polls, code, collapsed text, file tiles, and a tap's spinner and check; a `run` whose arguments
  fill its form sends at once (a right click opens the form). Guides: [docs/cards.md](docs/cards.md) and
  [docs/agents/cards.md](docs/agents/cards.md), linked from `AGENTS.md`; every `grain init` project's `AGENTS.md` gains
  a seventh rule, cards by the standard (`CARDS_GUIDE`, `assertCardStandard` in its tests). Saltix 0.1.53 and older drop
  a message with a code or poll block.
- **Payments from a developer key** (Saltix 12-grains §5.2, vectors synced from Saltix #223): a registered server key
  signs invoices whose `to` is the grain's owner, which wallets check against the registry. `ChatServer.invoice`
  signs one to the owner the registry names and refuses any other payee, a retired grain or an unknown record, before
  anything is signed; a card's `invoice` block takes its result. `ChatServer.paymentOf` finds the payment through the
  server's relays or node (only the invoice's asset and at least its amount). `signInvoice` takes an `AppKey` (its own
  grain and network, no certificate). `invoiceProblem` takes the grain's record and says `retired` and `payee` as
  wallets do. `findPayment` takes any wallet interface, `unitsOf` reads `"2.5"` SALT. Docs: `docs/payments.md`.
  Saltix 0.1.53 and older refuse such an invoice. `AGENTS.md`, every project's `AGENTS.md` (`grain init`: a sixth rule,
  money moves only in the wallet and only to the owner) and `docs/agents/app.md` say so.

### Changed

- **A new page project starts sealed**: `grain init` names the bundle `public/` makes in `grain.json`, as `grain publish`
  will publish it, so `grain lint` has no placeholder host to warn of on every run and the simulator's Connect sheet
  never calls the code changeable. An older project's placeholder origin is still sealed by `grain publish`, and lint
  now says `grain bundle` seals it.
- **`grain dev --check` judges the navigation bar by what stays there**: the simulator measures each tappable element as
  the page opens and with everything scrolled to its end, and whether it is fixed or sticky to the bottom; such a pinned
  element is a warning when it is under the bar as the page opens, one that scrolls with the page only when it is still
  under the bar at the end. A button at a long page's fold is no longer a warning; a button fixed over the bar still is.
- **`grain icon`**: a mark on transparency goes on a light (`#dfe4ec`) or a dark (`#262d38`) ground, whichever leaves
  less of it faint, both apart from Saltix's white and its dark theme's `#121212` (were `#f2f4f7` and `#101820`, which
  vanished into one theme each), so a two-colour mark keeps both. The monogram is bolder (a stroke 0.24 of its height,
  was 0.17), with a tenth of it clear between two letters (they touched).
- The way without a phone is told once, in docs/how-it-works.md's *No phone, test network* (the steps, how long each
  takes, the access call and its window, who opens the app), and linked from the README, AGENTS.md,
  docs/agents/app.md and every project's AGENTS.md and README; one rule for who signs: a key file signs an owner's
  call by itself when its account owns the app, `--key` names one, `--wallet` asks Saltix.
- docs/protocol/basics.md: an account's transactions in nonce order, several at once, and the beacon chain's time for
  a registry call (08-node §2, 05-beacon §1, 06-licenses §4).


- **`grain publish` with nothing changed publishes nothing**: what the registry holds already is compared with what it
  would sign in the manifest's canonical form (the owner, the version and the relays' copies aside), never signed
  again, its missing uploads finished, and with none it says "nothing to publish" and exits 0; a version is raised only
  for a change of content (a node answers with its objects' keys sorted, so the JSON comparison raised the version and
  sent `UpdateGrain` every run). The development registry answers with sorted keys, as a node does.
- **A key file signs an owner's call only when `--key` names it**, or for an app the registry already names its account
  as the owner of (`publish`, `profile`, `access`, `configure`, `bind`); otherwise the owner's Saltix signs (a QR code),
  and `--wallet` always asks it. `grain init`'s `owner.key` no longer registers a free slug by itself. Every such call
  prints the account that will own what it makes before anything is signed; `--key` naming another owner's app is
  refused.
- **A registration by a key file is made private at once** (`SetGrainAccess`), as Saltix's New app makes an app; a
  first version a publishing link registers is public, and `grain publish` says so and how to make it private.
- **`grain status` says `not_needed` for a page alone** (exit 0, without asking the network) and names `grain doctor`;
  `grain doctor` ends with a page's words, and before a page's first publish names the slug's deposit, what `owner.key`'s
  account holds and, on the test network, `grain faucet --wait` and `grain publish --key owner.key`.
- `grain lint` says what the last `grain publish` left (published as it is, changed since, or ready to publish) instead
  of "ready to register"; it warns of `grain init`'s placeholder origin, and refuses (as `grain profile` does) a Connect
  profile's link to a host reserved for examples. `grain init`'s `connect.json` has no placeholder link, and its page
  links to the app by its slug outside Saltix (`slugLink`). `grain sign` refuses the placeholder origin.
- `grain show` for a free slug says the deposit and exits 0 (no `null`), and says the network, the version and the
  access of a registered one. Fees are said in SALT. `grain init` calls the key it prints the public one.
- esbuild 0.28 (0.24 had GHSA-67mh-4wv8-2f99 in its development server), its install script denied in `allowScripts`:
  `npm install` in the checkout warns of nothing.

- `grain bundle` needs no `--sources` (the network keeps the bundle); `--sources` only for hosts of the developer's own.
  `grain icon <png>` checks the icon as wallets do before it prints the hash, and refuses one they refuse.
- The icon standard is 512 × 512 (32-images §3): `grain lint`'s icon check is the image check, no longer "a 256 × 256
  PNG".
- The CLI depends on `pngjs` and `jpeg-js` (pure JavaScript) to read pictures.

- **Vectors synced** from the protocol's pairing change (`573525d`): `server-pairing-v1.json` is new; `grains-v1.json`
  gains `configure-v2`; `grain-chats-v1.json`'s member proof allows 5 minutes of clock skew in its own case.
- **The docs match the code and Saltix 0.1.54** (2026-10-17): `AGENTS.md`, `docs/agents/` and every project's
  `AGENTS.md` say what a page gets from Saltix (`grain_info`, four events, eight CSS variables, no design tokens; Saltix
  takes its band's colour from the page) and how to name apps and people (an eleventh rule: Saltix gives an app nobody's
  name); card examples put their status first; the CLI list, the test network's genesis, the build step, Saltix
  0.1.54's invoices and blocks, and the retired access grain are brought up to date.
- **A page's frame: safe by default, full screen only with `viewport-fit=cover`** (Saltix 12-grains §5, §7, §11, the
  owner's report of 2026-10-16: a page that knows nothing of insets went under Android's status bar). Saltix lays a page
  out inside the safe area, below the band that holds its controls, unless the page declares `viewport-fit=cover`; then
  edge to edge, and Saltix sets `--saltix-safe-*` and `--saltix-controls-*` on `:root` itself.
  - `@saltix/grain`: `viewportFitCover` (the declaration read as Saltix reads it: the last `viewport-fit`, ASCII
    case-insensitive, `,` `;` and whitespace between pairs), `viewportOf`, `frameFor` and `cornerDepth` (the frame a
    wallet gives, for tools that play one), `BAND`; `controls` may be `null` (inside the safe area) in `GrainInfo` and
    the `insets` event; `grain.layout()` warns once on the console (`COVER_GUIDANCE`) when a page in a wallet asks for its
    layout without declaring `viewport-fit=cover`.
  - The simulator frames the page as Saltix does, by its meta, and sets the variables on it (same origin): a phone of
    360 × 780 with a punch-hole, one on its side with the cutout on the left, the Galaxy Z Fold's three windows (the
    inner one with its taskbar) and an iPhone-like 393 × 852 with a Dynamic Island, the band in the page's colour and a
    line saying which frame it is. Its chrome's classes are its own (`sys-*`): the chat cards' `.bar`, `.status` and
    `.capsule` no longer restyle the status bar and the controls.
  - `grain lint`: nothing for a page without `viewport-fit=cover`; `cover-without-insets` for a page that declares it
    while nothing reads the safe area; `full-screen-top-bar` only in such an app, for a bar pinned to the top whose own
    rule keeps clear of nothing.
  - The rule line every report for an AI agent ends with, `AGENTS.md`, `grain init`'s `AGENTS.md`, `docs/agents/app.md`
    and `docs/first-app.md`: one rule set, "safe by default; full screen only with viewport-fit=cover and the insets".

- **Breaking for chat clients**: the grain chat frames gain the team's hello and the server's welcome (Saltix
  22-grain-chats §3a; vectors synced from Saltix 2d0c4c9, a `hello` section). `ChatFrame` tag 4 is `hello`
  (`SignedChatHello`: `ChatHello {slug, id, at, member: SignedMemberProof, lang}`, signed by the user's grain key over
  `"Saltix grain chat hello v1"`), user to server only; tag 5 is `welcome` (`SignedChatWelcome`:
  `ChatWelcome {slug, hello, at}` with its `ServerKey`, signed over `"Saltix grain chat welcome v1"`), server to user
  only. A hello whose `lang` is out of form does not read. An older server drops a hello frame and acks it (harmless:
  the member is reached once they write, as before); a wallet needs this SDK, or the formats it follows, to take a
  welcome. `serverKeyHolds` and `chatCertHolds` take anything with `revoked` (`Revoking`), so a wallet that holds no spec
  yet checks a welcome with `{ revoked: [] }`.
- **Breaking for chat clients**: a chat request names the user's language (Saltix 22-grain-chats §3; vectors synced
  from Saltix f99df76). `ChatRequest` ends with `lang`: the language the user's Saltix shows (2–8 of `[a-z-]`, as
  the spec's maps name languages), or `""` when the app does not say. Handlers read it as `ask.lang` and answer in it
  when they can, else in English, so a stranger's refusal comes in one language. `decodeChatFrame` and
  `decodeSignedChatRequest` refuse any other value, `requestFitProblem` says `language` (`requestLangOk` checks one).
  The simulator sends the page's language. It joins the app studio's change below in the same release.
- `ChatKeyNotRegistered` and the `chat_stopped` hint say what to do for each reason: a new developer key when the owner
  revoked or replaced it (or run the server that holds the new one), a new app when the grain is retired, and for a
  grain the registry does not hold yet, wait for its registration to land. Every reason used to say "make a new
  developer key", which cannot help a retired or not yet registered grain.
- **Breaking for chat clients**: the grain chat formats of the app studio (Saltix 24-app-studio, 22-grain-chats;
  `vectors/grain-chats-v1.json` regenerated, synced from Saltix bc63456). `SignedChatMessage` names its key as
  `server: ServerKey` (`{certified: InvoiceKeyCert}` or `{registered: key}`) instead of `cert`; `SignedGrainChatSpec`
  gains `server` (null: the owner key; a key: a registered server key, every price 0); `ChatRequest` gains
  `member` after `text` (a private grain's `SignedMemberProof`, or null); `ChatFrame` gains `stats` and a spec frame's `cert` is
  optional. Old `SGC1` frames no longer decode either way. `chatMessageProblem` and `signedChatSpecProblem` take the
  registry's `servers` (`server_price` for a priced spec a server key signed); `signChatMessage` without a certificate
  signs as a registered key; `notificationProblem` takes `servers` too (notifications keep their encoding).
- `RegisterGrain` sends the deposit of the slug's length, as the node quotes it (`grainQuote`; 100 SALT for 3–5
  characters, 30 for 6–7, 10 for 8 or more), or 100 SALT to a node from before; `grain publish` and `grain show` say it.
- The chat's well-known document is `{spec, cert?, stats?}` (`chatDocumentOf(spec, cert?, stats?)`, `decodeChatDocument`).
- `rpc` throws an `RpcError` with the node's error code.
- `npm run dev` reads a node at `http://127.0.0.1:30334`, where a node's wallet interface listens by default (it read
  30734, where none does, so invoices and payments in the example failed with a local node). The README says which kind
  of network Saltix's test network is (devnet: `dsalt1…`, `network: "devnet"`; its examples said `testnet`), and where
  `--node` comes from: a node of your own or a tunnel to one, while the chat server and `grain app-key` need none.
  Tests hold the README to the help (every command shown), to the port and to the network's kind.

- `decodeInvoice` and the certificates in notifications refuse an asset tag other than 0 or 1 and a time beyond 2^53
  ms instead of reading them loosely; relay records' base64url no longer needs Node's `Buffer`, so the formats run in a
  browser.
- The protocol is Saltix (Saltix #165), and so are the SDKs: `@saltix/grain`, `@saltix/grain-server` and
  `@saltix/grain-cli` (called `@salarium/*` until 2026-10-12), in the repository corvise/saltix-grains. Every domain
  string the packages hash or sign under starts with `"Saltix "` (`"Saltix grain login v1"`,
  `"Saltix grain manifest v1"`, `"Saltix transaction v3"`, `"Saltix address v1"`, …); a hosted grain serves its
  manifest at `/.well-known/saltix-grain`; the page finds the wallet's provider at `window.saltix`, and the simulator's
  frame is `saltix-simulator`. Vectors synced from Saltix a4d1d83.
- A grain's manifest names its owner (Saltix 12-grains §2–3): `owner` (the account id) and `owner_key` (`{ ed25519 }`
  or `{ p256 }`, `DeviceKey`), which must speak for it; a managed account's phone signs with P-256 (`verifyByDeviceKey`:
  SHA-256, low s). `grain init` writes the key file's account and key; `lint`, `sign` and `publish --key` refuse a
  manifest that is not the key file's own; publish links zero both (`UNOWNED`). `invoiceProblem`,
  `notificationProblem` and `signerOf` take the owner key as a `DeviceKey`; the simulator takes either form. Vectors
  synced (a managed owner's manifest and a phone's server key certificate).
- A sponsor certificate's key carries its tag (Saltix 11-access §4.3: `sponsor` is a device key, so a managed
  account's phone can grant with P-256): `encodeSponsorCert` writes Ed25519's tag 0 before the key, `decodeSponsorCert`
  and `sponsorCertProblem` take only an Ed25519 sponsor, as a grain's server signs. Vectors synced from Saltix (with a
  phone's grant).
- Transaction v3 (Saltix 03-ledger §3, 13-accounts §6.1): `encodeTx`, `signTx` and every transaction built on them
  (grains' registry calls, a sponsor's channel) carry the sender's tag and the proof's, and their id is
  `"Saltix transaction v3"`; fees count the extra byte. Vectors synced from Saltix 602995e. Every package's tests
  exit when one fails instead of waiting on an open server.
- **`grain bundle` stores every file as it is** (ZIP method 0), never deflated: a bundle's bytes, and so the hash the
  owner signs, depend on its files only, not on the zlib inside the Node that made it (Node bundles its own, which
  changes between releases; Saltix's access grain stores its files for the same reason). A test pins the hash of a
  fixed tree, matched byte for byte by a ZIP built by hand from the format, and CI builds it again on Node 20 and 24.
  The next bundle of a published grain gets a new hash, as any new bundle does. Its files may come to 20 MiB at most
  (deflated, compressible ones could exceed that); a host may still compress the download on the wire.

### Fixed

- A managed account whose key event log holds a quorum signed under protocol version 2 failed the offline log check:
  every Connect grant and site profile it signed would have been refused once a network ran version 2.
- `grain configure` sent tag 34 on any network, which a version 2 network refuses, so revoking a developer key
  (`--revoke-all`) would have failed there too.
- `grain app-key make` suggested `grain configure --server <hex>`, which cannot be proven from version 2. It now names
  the key file.

- **Ctrl-C on `npx grain dev` left no `end` line in `.grain/log.jsonl`**: npm forwards the terminal's SIGINT to the
  command, which gets it from the terminal too; the handler went after the first signal, and the second killed the
  process before the line was written. The handler now stays for the life of the process, writes first, and ignores a
  second signal; SIGHUP (a closed terminal) ends the log too (exit 129). Every command, `grain publish`, `profile` and
  `access` waiting included.
- `--tap` said "ok tap tapped 9 buttons once each" beside a tap's error: the count is an "ok" line only when no tap
  failed, and `next:` says `grain dev --check --tap` again.
- `grain lint` said "no errors; ready to publish" with `connect.json` still `grain init`'s words, and for a page changed
  since a version published with `--no-wait`: its last line says what is left in doctor's words (`left: public/ changed
  since v1: grain publish seals v2`; `rewrite connect.json for this app`), and `grain publish` records a version it
  finds in the registry as published.
- Hints named `--key owner.key` for an app that key owns, which signs by itself, and the docs did not: one rule, no
  hint or page names it after the first publish (a key file elsewhere is named).
- The simulator's Connect sheet named the owner in hex ("by 0e4bcda5…"): a short address of the network, as Saltix.
- `grain doctor --json` and `grain status --json` gave `next: null` where the text said `nothing: …`: the same words.
- AGENTS.md's quick path, every page project's AGENTS.md and the README listed `npx grain dev`, a server that never
  returns, as a step: they say to run it in the background or not at all, and to check with `--check`.
- docs/agents/app.md explains the Connect sheet's "Payments and contacts" row, on every sheet whatever the manifest asks.

- **`grain doctor` said "published: the network holds its bundle" with nothing uploaded**: a relay that knows a
  bundle's or an icon's hash from the manifest answers `blob_get` with `{blob: null, fetching: true}` while it looks for
  the bytes, and doctor took that for held. Now `published` needs a relay that holds the blob, or an upload this
  computer saw a node take (`uploaded_at`, `icon_uploaded_at`, also recorded when `grain publish` finds them held);
  otherwise the upload is left and `next` is `grain publish`. The development registry answers `fetching` for a named
  blob nobody brought, as a node does.
- `grain doctor` said `next: nothing` while `public/` (or `grain.json`) had changed since the published version: a
  change not published is something to do, `grain publish`.
- `grain doctor`'s access line read "private: its owner alone open it", untrue for an app a key file owns: it says who
  opens it in the words `grain publish` ends with ("nobody opens it in Saltix yet", and the command that names a member).
- `grain doctor`'s first-publish fees left out the relays' sources `grain publish` adds on protocol version 1: they are
  the fees of the manifest as it will be sent.
- `grain publish` said "only its owner's account and the members it names open it" and then "nobody opens it in Saltix
  yet": who opens it is said once, at the end. With `--no-wait` it no longer says "this command waits for it".
- A first version the owner's Saltix registers from the publishing QR code is said to be private unless the owner
  switched on **Public in the Marketplace** on the sheet (Saltix 0.1.61 and later, saltix-wallet #411; an older Saltix
  registers it public: `grain access --private`), never "public from its first version"; the log's `access` reason for
  it is `wallet`.
- An owner's call with `--no-wait` sent a reader to `grain show`; it names `grain doctor`, which says when it landed.
- `grain dev --check` waits for a cold browser to answer (up to 45 s) before its first call, which on a busy CI runner's
  first launch timed out at 15 s (`Target.createTarget: no answer`).
- The steps' log as docs/devex.md has it: an owner's call signed with a key file logs `registry` (`set`, `not_landed`,
  `no_wait`), `grain profile` among them; an icon refused logs its reason (`alpha`, `hash`, …), not `checked`;
  `doctor` with nothing left logs `done`; a command stopped by Ctrl-C or SIGTERM logs its `end` (`grain dev`: `ok`, any
  other: `failed`, `sigint` or `sigterm`) and exits with the shell's status for the signal.
- `grain publish` with a key file no longer says "grain pair lets the bundle go up before the owner signs": there is no
  owner to wait for.
- The docs' "and a fee" (doctor showed none), "the Connect profile" before registration (doctor checked none), and the
  README's way without a phone, which missed `grain profile`.


- **The simulator opens a sealed page**: after `grain publish` sealed `grain.json`, `grain dev`'s simulator looked for its
  start page beside the manifest (`/.well-known/index.html`, a 404); it opens it from the bundle's root now
  (`devPageUrl`, in `@saltix/grain/rules`).
- **`grain help <command>` keeps each note whole**: the notes shared by commands were filtered line by line, so one
  command's help began a note in its middle (`notesOf`).
- The steps' log has `grain dev` (`serve`, `check`), `faucet` (`grant`, `wait`), `profile`, `show`, `lint` and `icon`
  steps and the network each reached; `publish` --key no longer says to keep running "until the owner has signed".
- `docs/first-app.md`'s page steps run `npm install` in the project before `npx grain`; `docs/agents/app.md` says
  `npm install`, a 512 × 512 icon and 16 MiB bundles.

- **Tests leave nothing in the temporary directory.** 146 directories a run (projects, bundles, keys, stores) stayed
  behind, filling developers' temporary directories and any shared runner's: every test now takes its directories
  from `scratch()` (`scripts/scratch.mjs`), removed after the file's last test, failed ones included. CI runs the tests
  with `TMPDIR` in a directory of the job's own and fails if they leave anything there (`scripts/ci-tmp.sh`); `tsc`'s
  module compile cache goes beside it (`NODE_COMPILE_CACHE`), and setup-node's `yarn --version` keeps none
  (`DISABLE_V8_COMPILE_CACHE`).
- **A chat project's spec starts at version 4**, above the 1 Saltix signs when it makes an app and the 3 the example
  serves: after `npm run example` on an app's key, a project that started at 2 was refused by the wallet holding 3, so
  its commands never reached Saltix (`CHAT_SPEC_FIRST_VERSION`, tested against the example's spec).
- **Every project `grain init` makes links the `grain` command**: a chat's `package.json` depends on the command line
  beside the server SDK, and a page project gets a `package.json` of its own, so `npx grain …` in a project runs this
  tool after `npm install` instead of falling through to the npm registry's unrelated package named `grain`.
- **A slug registered by another account** (an app made in Saltix, beside the `owner.key` `grain init` made) says to
  add `--wallet`, so the owner's Saltix signs.
- **The simulator plays by Saltix's rules** (`@saltix/grain/rules`, from the wallet's own `GrainBridge.kt`,
  `GrainContainer.kt`, `GrainStorage.kt`, `SealedSite.kt`, each a tested pure function): a payment, the app's chat, its
  page in the wallet and asking again for the address or notifications need a tap of the user within 5 seconds (the page
  says whether its tap is fresh: `navigator.userActivation`); what the manifest does not ask for is 4100; the app's page
  is for its team (by the development registry); each method has Saltix's rate, and only a method the bridge answers
  gets a bucket (`BridgeLimiter`: a made-up name is 4200 and costs nothing to keep); storage keeps keys of 1 to 128
  bytes, values of 60 KiB, 1 MiB an app; an answer over 64 KiB of JSON is the error 5000 and an event over it is dropped,
  as in Saltix (a relay frame over about 32 KB never reaches a page). A sealed grain signs in under its virtual origin
  (`https://<slug>.grain.invalid`), so `SignIns` with `sealedOrigin` takes it, and `grain dev` serves its pages with
  Saltix's Content-Security-Policy (`sealedCsp`). An invoice of a server key the development registry names pays the
  owner, as in Saltix. `grain dev` keeps a development registry (`/api/dev`, `/api/dev/access`, and `/api/dev/rpc`, a
  node's wallet interface for the app's own server; with `--app-key`, of its network and naming its key), so the
  simulator's sign-ins carry member proofs and the team's gate can be tried without `npm run dev`. `AGENTS.md`,
  `docs/agents/app.md` and the README say the limits.
- **A developer key's server refuses a chat spec of version 1** (`ChatSetupError` `chat_spec_version_starter`, exit 78):
  Saltix makes an app with a starting spec of version 1 that wallets keep until a higher one comes, so such a server's
  commands never appeared, and nothing said so. `docs/chats.md`'s example is version 2; every project's `AGENTS.md`
  (rule 2) and `docs/agents/app.md` say to serve 2 or more.
- **A member proof may end 5 minutes past 30 days** (`MEMBER_PROOF_AHEAD_MS`, `memberProofTimely`), the time a wallet's
  clock may run ahead of the server's, as the node's check allows with corvise/saltix `fix/node-review`: a server whose
  clock lagged called a fresh proof "expired", and the team's first sign-in failed. `testChat` and the simulator mint
  proofs at the full 30 days, as Saltix does. (The vectors' "+30 days + 1 ms" refusal moves when they are synced with the
  node change.)
- **`grain connect-profile` goes above the revision the site serves now**, read at `/.well-known/saltix-connect` as a
  wallet reads it, and above the file written before; when neither can be told it asks for `--revision N` instead of
  starting at 1, which a wallet keeping a higher revision never takes (`--offline`: the file only).
- **An account's registry calls one at a time**: a call signed with a key file (`publish`, `retire`, `configure`,
  `access`, `rate`, `bind`, `profile`) returns once it landed and the registry holds it (3 minutes at most), so the
  next is built above it (its nonce, a profile's revision); one the pool refuses for the account's earlier call still
  pending is built again once that landed. `--no-wait` returns once the pool took it (`--wait`, now the default, is
  still taken).
- **The vectors are the protocol's bytes, checked in CI**: `relay-v1.json` (the 24 profile-name vectors) and
  `grain-chats-v1.json` synced from corvise/saltix 4b431c1; `scripts/sync-vectors.sh` records each file's git blob id
  in `vectors/SOURCE` (from a clean checkout only), and `scripts/check-vectors.mjs`, run by CI, holds every file to it.
- **Ed25519 is verified as the node verifies it, everywhere** (security): `verifyLogin`, `SignIns`, chat requests,
  hellos, welcomes and messages, address records and key bindings, an app's numbers, sponsors' certificates and the
  development relay's mailbox acks checked signatures with `@noble/curves`' permissive `verify` (ZIP-215, cofactored), so
  a key of small order "signed" any message: the identity point, with R the identity and s = 0, signed in to any app
  under a pseudonym shared by everyone, with no wallet. Now all of them go through `verifyEd25519`, rewritten as an
  exact port of ed25519-dalek's `verify_strict` (the node's `ed25519::verify`): `s` below L, key and `R` canonical and
  not of small order, and `R` exactly `[s]B − [k]A` (a torsion part in `R` or in a key no longer passes a cofactored
  equation). `ed25519KeyValid` takes keys as the node's `is_valid_public_key` does, the few non-canonical encodings of
  points not of small order included. `ed25519.test.mjs` pins ed25519-dalek 2.2.0's verdicts on 12 crafted cases,
  every small-order point, the golden vectors' signatures, the review's proof of concept at every check, and that no
  module calls a library's `verify` again.
- **`ChatServer.member` (and so `SignIns.check`) throws `ChatMemberUnchecked` whenever the node does not answer**: a node
  down before the grain's registry record was read threw a plain `Error`, which servers answered with 500 instead of
  503 ("try again"). `ChatKeyNotRegistered` still ends the server; the warning `chat_signin_member_unchecked` names the
  reason. Every project's `AGENTS.md` (rule 10), `AGENTS.md` and `docs/agents/app.md` say to answer it with 503.
- **A Connect offer expires after 2 minutes even when a grant's check crosses the mark** (`@saltix/connect`): the
  expiry found the session `checking` and let it be, and a refused grant then left the offer up for the slot's 30
  minutes; anyone who saw the QR code could keep it alive so. A refusal after the mark now replaces the offer at once
  (in front of the visitor; in the background, once the page is in front again).
- **The page's check of a grant is the reference, and its edges are settled** (`verifyGrant`): it reads the node's
  status for each grant, so a node now on another network or chain refuses it (`network`) and one that names no account
  policy leaves even an empty log unchecked (`no_policy`), as the explorer did; the node is asked again only when it
  could not answer (unreachable, a timeout, HTTP 429, 502, 503, 504 or its JSON-RPC -32603, `retryable`), no longer
  after an answer that is no answer or any HTTP 5xx, and now after a busy node's -32603. `NodeUnreachable` gains the kind
  `http`; `VerifyDeps` no longer takes a `policy`. The explorer's `explorer/src/connect/` takes the same rules and the
  strict Ed25519 check (corvise/saltix, a pull request of its own).
- **A Connect grant is for display only** (docs): `Connection.grant` said it was kept "for a server that checks it
  again". A grant is a bearer artefact that answers no server's challenge; `docs/connect.md` (section 5), `store.ts` and
  `AGENTS.md` now say a server never takes it as a login, and what a server's own login would need (its own nonce, spent
  once).
- **An error report keeps the card standard** (docs/cards.md): its status was the error's name and message, up to 200
  characters, so every handler's failure made the server log `card_standard` (`status-length`), and a context with a
  version, a spec and a time gave 9 or more rows of fields. Now the status is a title of at most 60 characters cut at a
  word (`reportStatus`: `Error · TypeError`; the message when the name says nothing; `Refused · ` and a refusal's
  words), at most 8 rows are fields, and the rest lead the text as `Label: value` lines before the full message and the
  stack. Nothing is lost: the copy for an AI agent reads the same lines, its first one shorter. `examples/hello-grain`'s
  test now runs with reports on and holds the report to the standard too.
- **`grain.layout()` no longer overrides Saltix's CSS variables, nor freezes them after `stop()`** (Saltix 12-grains
  §5, §7): it wrote `--saltix-safe-*` and `--saltix-controls-*` into `:root`'s inline style, which beats the sheet Saltix
  keeps them in (a stale value from `grain_info` hid the frame script's newer one), and left them there after `stop()`,
  so later changes of Saltix's (a fold, a turn, a keyboard) never showed. Its values now go in a stylesheet of the
  page's own below Saltix's (`layoutSheet`: a constructed sheet first in `document.adoptedStyleSheets`, which a page's
  CSP does not refuse, or a `<style data-saltix-layout>` where a browser has none): they count only where Saltix sets
  none (a web wallet, an older Saltix, a plain browser), still win over the page's own fallbacks, and `stop()` removes
  them and nothing else. `layoutCss(layout)` gives the rule; `applyLayout`, the inline writer, is gone. Tests model the
  cascade with Saltix's frame script in place.
- **`grain.ready()` says what it does**: its doc said "the wallet hides its splash"; Saltix shows its splash only while
  the page loads and ignores `grain_ready` (12-grains §7). The doc says so, and the simulator, which held its splash
  until `grain_ready` (or 2.5 s after the load), now takes it away once the page has loaded and only logs the call.
- **The simulator draws the band in Saltix's colours, in Saltix's order** (12-grains §7, saltix-wallet `frame.js` and
  `AppFrame`): it read only the first `theme-color` (whatever its `media`) and only as a literal `#rrggbb`, then the
  body's background, and nothing after. Now the band takes `grain_setHeader`'s colour (held until the next call), else
  the page's: the first `theme-color` whose `media` matches and which is a valid, opaque CSS colour (read by a canvas,
  as Saltix does), else the background of `<body>`, then `<html>`, else `#121212` for a dark `color-scheme` and white
  otherwise; the margins take the page's colour; the status bar's icons and the controls contrast with the band's
  colour and the navigation bar's with the page's, dark or light by Android's luminance. It reads the colour when
  Saltix does: as the head is parsed and whenever it changes, on load, on a theme change and on the system's dark
  preference. The rules are `pageColorOf` and `frameColors` in `@saltix/grain`, unit-tested.
- **hello-grain's report card puts its status first**, as the card standard says (it came last, after the file and the
  invoice). `packages/server/test/example.test.mjs` runs every command of the example on `testChat` and holds each card
  to `assertCardStandard` and the server's own lint.
- **The command line never runs a command it was asked about, and never ignores a flag** (`args.ts`): `--help` or
  `-h` anywhere (and `grain help <command>`) prints that command's part of the help and exits 0. Before, `grain init
  --help` made a grain with an owner key in the current directory, `grain dev --help` served forever and `grain publish
  --help` went on to publish. A switch no longer swallows the next word (`grain init --chat coach` made a hosted grain
  named after the current directory); a flag a command does not take is refused with the ones it takes (exit 2: a typo
  such as `--manifst` linted `grain.json`); `--name=value` works; an unknown command says so instead of printing the
  whole help; `grain --version`. A test holds every flag each command's help names to the ones it takes.
- **A private app publishes no numbers** (Saltix 22-grain-chats §4, 24-app-studio §6a; the owner's rule, 2026-10-16):
  while the registry says the grain is private, the chat server hands none to its relay (`RelayClient.clearStats()`
  forgets the kept ones, so none go again on registering) and leaves `stats` out of its well-known document; it logs
  `stats_not_reported {reason: "private"}` once per change, and `stats_resumed {reason: "public"}` when the grain is
  public again, handing the newest numbers over at once. The registry is read as before: every few minutes and at a
  request's new beacon block. Its members still get them in the chat. The nodes refuse a private grain's numbers
  (`private`) anyway.
- `grain dev` says a taken port in words (`port 8090 is taken …: pass --port`, exit 1) instead of dying with an
  unhandled `EADDRINUSE` and a stack (`npm run dev` takes 8090 too), and refuses a chat-only grain at once, instead of
  printing that it serves a `public/` that does not exist and answering every request with an error, forever.
- `npm run dev`: `/` redirects to the simulator's own path, so its page finds its script (it was not found at `/`).
- `npx grain` works after a fresh `npm ci` and `npm run build`: the package's command is `bin/grain.js`, a file in the
  repository that runs `dist/main.js`, so npm links it at install (it linked no command while `dist/` was missing, and
  `npx grain` said "could not determine executable to run" until a second `npm install`). Before the build it says to
  build. A project outside the checkout installs the tool with `npm install --save-dev <checkout>/packages/cli`.

- **A spec changed under its version stops the server** (Saltix 22-grain-chats §2, the protocol's pull request 222: a wallet
  replaces the spec it holds only with a higher version). `ChatServer` keeps the highest spec it served in its store
  (`ChatStore.served`/`setServed`, the version and `chatSpecHash`, SHA-256 of the spec's Borsh; `fileChatStore` and
  `memoryChatStore` keep it) and refuses to start on a spec changed under that version or below it
  (`ChatSpecVersionError`, `code` `chat_spec_changed_under_version` or `chat_spec_version_lowered`, logged with the
  version served and `raise "version" above N`); `setSpec` is held to it, and takes the same spec again. Before, such a
  server started, answered, and its spec reached nobody who held that version. Saltix's access grain's own guard
  (`checkServed`) can move to it.
- **A developer key of another network exits with 78, not 1** (the test network was reset): systemd restarted such a
  server forever, though the docs promised 78. Every configuration refusal of `ChatServer.start` is now a
  `ChatSetupError` with a `code` and `exitCode` 78: `chat_wrong_network` (the key's network, or `chain`, against the
  node's), `chat_key_not_registered` (`ChatKeyNotRegistered` is one), `chat_spec_changed_under_version` and
  `chat_spec_version_lowered` (`ChatSpecVersionError`), `chat_no_relays`. `setupCannotWork(e)` (these and
  `AppKeyError`) and `EXIT_CONFIG`: the template's `server.mjs` and the example exit with 78 through it, 1 for anything
  else. The template's `AGENTS.md` rules say which setups exit with 78.

### Added

- **The team's hello** (Saltix 22-grain-chats §3a): an account on the grain's team introduces itself to its own app
  without the user typing, so `proposeUpdate`, `notifyTeam` and error reports reach it before anyone writes.
  `ChatServer` takes a hello only from the team (the owner, developers 2, viewers 4; a user-only member is not on it):
  for its slug, from its key's address, signed, at most 5 minutes ahead and 7 days behind (`HELLO_LIFE_MS`), with a
  member proof checked against the registry and the account's keys exactly as a request's team proof is; it keeps the
  member's address and answers with a welcome naming the hello, signed as its messages are, at most once an hour per key
  (`WELCOME_EVERY_MS`: a hello within it is taken and not answered); anything else gets no answer at all and its frame
  is acked. At most `helloChecksPerMinute` hellos a minute (`HELLO_CHECKS_PER_MINUTE`, 30) reach the registry and the
  node, counting only those that pass every check needing neither. A hello runs no handler and counts in no number,
  budget or request memory. Under an expired certificate the address is kept and no welcome goes. Logged as
  `chat_hello_welcomed`, `chat_hello_repeated`, `chat_hello_dropped {reason}`, `chat_hello_unchecked`,
  `chat_hello_busy` and `chat_hello_unwelcomed`, never naming an account, a key or an address. The formats:
  `signChatHello`, `chatHelloProblem`, `helloTimely`, `introductionProblem` (the reference's `member::introduces`,
  `not_team`), `signChatWelcome`, `chatWelcomeProblem` (as a wallet checks one: `unasked` for another hello),
  `HELLO_RETRY_MS`. The simulator's chat pane says hello when the account is on the app's team and checks the welcome.
- **Full-screen pages** (Saltix 12-grains §5, §7, bridge version 3):
  - `@saltix/grain`: `grain.layout(onChange?)` returns `{safeArea, controls, source}` from `grain_info`, keeps it current
    on the `insets` event, window resizes and theme changes (one `grain_info` at a time), and sets
    `--saltix-safe-top|bottom|left|right` and `--saltix-controls-top|right|width|height` on `:root`. The fallbacks are
    decided in one place (`layoutOf`): Saltix bridge 3 or newer gives its values (a missing field 0, absent controls
    none); bridge 1–2 a safe area of 0 and no controls; a plain browser its own `env(safe-area-inset-*)` and no controls.
    `GrainInfo` gains `safe_area.left|right` and `controls`, `Events` the `insets` event; `controlsFor`, `CONTROLS_BOX`
    (96 × 48, 8 from the right inset, 4 below the top one), `cssVariables`, `LAYOUT_VARIABLES`.
  - `@saltix/grain`: `grain.manage.open({section?})` (`grain_manage_open`, bridge version 3): the app's own manage page
    in the wallet, at `"members"` (`MANAGE_SECTIONS`), from a tap, for the app's team; the simulator answers it.
  - The simulator shows the page full screen as Saltix does: under a status bar (32) and a navigation bar (24), with the
    translucent `⋯ | ✕` on a blur where `controls` says, contrasting with the page's `grain_setHeader` colour or its
    theme; ✕ closes, Back goes through the page's history then closes, ⋯ shows a mock of the wallet's sheet; a loading
    screen until `grain_ready`; `grain_info` answers bridge 3; *Size* switches between a phone and the Galaxy Z Fold's
    475×751, 704×932 and 932×704 and sends `insets`. `?manifest=<url>` loads a manifest and opens its page.
  - `grain dev` serves the same simulator at `/_simulator/` (built into the command line's package) and prints its
    address.
  - `grain init`'s page lays out edge to edge by the variables, its top bar level with the controls and clear of them;
    every project (`--chat` too) gets `AGENTS.md`, the rules a coding agent follows, and `CLAUDE.md`, which points to it.
    `AGENTS.md` links the SDK's docs/agents/app.md (`APP_GUIDE`) and states, besides the full-screen rules, the five
    every app follows (`appRules`), worded as that guide and `server.mjs` have them: the developer key from the
    environment or a file, never logged; `chat.json`'s version raised with every change; the unasked budget (10 a day to
    a user, 100 to the team, `ChatBudgetSpent` past it); state in `STATE_DIRECTORY`; exit 78 when the key cannot work.
    A test holds the three together.
  - `grain lint` warns (`full-screen-top-bar`) when a page in `public/` has a fixed or sticky top bar (`top: 0` or a few
    pixels, `inset`, or the classes `fixed|sticky top-0`) but no page, stylesheet or script of the app's own uses
    `--saltix-safe-*`, `--saltix-controls-*` or `env(safe-area-inset-top)`.
  - `AGENTS.md` (linking docs/agents/app.md and docs/agents/sdk.md) and `CLAUDE.md` (`@AGENTS.md`,
    `@docs/agents/sdk.md`) at the repository's root, "Designing for Saltix" in docs/first-app.md, the SDK's map in
    docs/agents/sdk.md, and the example grain laid out full screen.
- **Updates the owner approves in the console** (Saltix 22-grain-chats §4, 12-grains §10; vectors synced from the
  protocol PR): the card action `publish` (`Card.publish(label, manifest | link)`, tag 3) carries the manifest's text
  as a publishing link does, and `ChatServer.proposeUpdate(manifest | link, { text?, label?, roles? })` sends it to the
  team in the console, refusing another grain's manifest or a version the registry holds, and says whether the owner
  got it (`owner`; logged as `chat_update_proposed`); `ChatServer.registered(fresh?)` reads what the registry holds for the
  grain. `chatMessageBoundsProblem` refuses a `publish` of another grain
  (`slug`), two of them, or a text out of form (`bounds:action`); `proposedManifest` and `teamOnly` read it.
  `readPublishText`, `readPublishLink` and `decodeManifest` read the link's form strictly in any runtime (a raw DEFLATE
  decoder of our own, `inflate.ts`, so the simulator runs it too); `publishText` and `publishLink` (with `UNOWNED`)
  moved here from the command line. The simulator says what the owner's Saltix offers. Breaking for chat clients that
  refuse unknown action tags: Saltix 0.1.51 and older drop such a card.

- `docs/devex.md`: what building an app is like today, from a walk through the whole journey (developer key, `grain
  init`, a chat, tests, a screen, a bundle, publishing, the server, its numbers, errors, payments, updates, logs), what
  was fixed on the way, and a roadmap of 18 items in order with why, effort and dependencies, and what needs the
  protocol or Saltix.
- **A test harness for an app's chat** (`@saltix/grain-server/testing`; `docs/devex.md` item 2): `testChat({ spec,
  setup | start, access, members, options, timeoutMs })` starts the app's handlers on a development relay and registry
  of its own with a development key, and gives wallets that ask as Saltix does — `t.ask(command, args, { lang })` with
  arguments typed by the spec (a request the spec does not allow is a `TypeError`, never sent), `t.say(text)`,
  `t.as("owner" | a member's name | anyone)` with the account's member proof for the owner and members, `hello()`,
  `unasked()`, `connect()` — and check every spec, card and welcome as Saltix does (a frame a wallet would refuse fails
  the test). Replies are read for tests: `text`, `fields`, `status`, `secrets`, `actions`, the `working` statuses they
  replaced. `t.registry` changes the registry at a new block (`setAccess`, `setServers`, `retire`), `t.logs` holds the
  server's log. The development relay moved from `scripts/dev-relay.mjs` (now a re-export) into the SDK with a registry
  of one grain: `@saltix/grain-server/dev` (`createDevRelay`, `createDevRegistry`). `grain init --chat` writes the
  handlers in `chat.mjs` (which `server.mjs` runs), `test/chat.test.mjs` and `npm test`; the template's `AGENTS.md` gains
  rule 8 (test every command end to end, never with a real key), as do `AGENTS.md` and `docs/agents/app.md`.
- **An app's numbers reach every node through its relay** (Saltix 22-grain-chats §4, 09-relay §3): `RelayClient.reportStats(signed)`
  sends the newest `SignedGrainStats` in a `grain_stats` frame and again whenever the client registers; the `stats`
  event carries the relay's answer (`{taken, slug, at}` or `{taken: false, reason}`), logged as `relay_stats_taken` or
  `relay_stats_refused`. The chat server reports each signing (at most hourly). The development relay keeps the newest
  numbers of each grain (`relay.stats`) and answers as a relay does.
- **The command line needs no node** (Saltix 09-relay §10.7; `docs/devex.md` item 4). Every registry command
  (`show`, `publish` and its QR code, `retire`, `configure`, `access`, `rate`, `bind`, `sponsor`, `app-key make`)
  reaches the network through its public relays' gateways by default (`--network devnet`, Saltix's test network), each
  pinned by the certificate its relay record publishes; `--relay wss://host:port/#<sha256>` (repeatable) names relays of
  your own, `--node URL` stays for your own node, and one command takes one of them. **`grain faucet [--key F |
  --address A] [--wait]`**: test SALT, and WORK while the purse holds some, from the test network's faucet
  (`faucet_request`), its refusals in words (`try again in 240 s`), `--wait` until it is in the account. In the server
  SDK: `grainGet`, `grainQuote`, `grantFor` and `findPayment` take a node's URL or any wallet interface (`NodeLike`,
  `nodeCall`); `RelayGateways` takes `{ discover: true }` (once the relays it knows cannot answer, it asks `relay_list`
  and tries the relays named, under their records' pins) and passes over a node that runs no faucet as over one that
  does not follow the shard; `publicGateways(network)`; `RpcError` carries the node's `reason` and `data`
  (`retry_after`). Checked live against the test network: `grain show` and `grain faucet --wait` for a throwaway key.
- `docs/agents/`: pages for coding agents beside `AGENTS.md`: building an app from a developer key (set up, the chat
  spec, handlers and cards, the rules every app follows, testing, shipping under systemd, acting on an error report
  pasted from the console, what each start-up error means) and working on the SDK (its map, commands, rules and how a
  change lands). A test holds them to the files, commands and scripts they name.
- **The app's console** (Saltix 24-app-studio §4, 22-grain-chats §3–§4): the team's chat with its own app is where the
  app talks to the people who build it.
  - `chat.team()`: the owner and the members with the developer or viewer role, from the registry (cached per beacon
    block), each with their address in the app once their proof showed it. The team's wallets send their member proof
    to their own app, public ones too; the server keeps the address (`ChatStore.team`/`setTeam`, kept by
    `fileChatStore`), forgets a member the registry drops, and ignores anyone else's proof at no cost to the node.
    Handlers see `ask.member` and `ask.fromTeam` for the team's requests (`onTeam`, `teamMemberOf`,
    `needsTeamController`, `TEAM_ROLES`).
  - `chat.notifyTeam(card, { roles? })`: unasked, to the owner and the developers by default, within
    `CHAT_UNASKED_TEAM_PER_DAY` (100) a day each; it skips members it cannot reach yet or whose day is spent and logs
    counts only. `notify`, `notification` and late `replace`s give a team member's address the same budget;
    `ChatBudgetSpent` says its `limit`.
  - `chat.report(error, { context?, roles? })`: a card made for an AI agent to read (`reportCard`: a `failed` status,
    fields for the app, the error, where, the command, the request, the app's `version`, the spec, the time in UTC,
    the stack as text, all within a card's bounds); the same error folds for an hour (`REPORT_FOLD_MS`, "×N" in the
    next card, `flushReports`); developer keys, hex of 64 digits or more, the server secret and the options' `redact`
    are scrubbed (`scrubSecrets`, `errorFacts`); it never throws. Handlers' errors are reported on their own
    (`reportErrors`, on by default), and their log lines are scrubbed the same way.
  - The example's **Fail on purpose** (spec v3); the development registry makes the simulator's account a user and
    developer, and the simulator sends the team's proof and takes 100 unasked messages a day for the team.
- `grain init --chat` makes a server to run: `server.mjs` starts the chat from the developer key (`SALTIX_APP_KEY`, the
  file `SALTIX_APP_KEY_FILE` names, such as a systemd credential, or `app.key`, each read only when its owner alone can
  read it; `NODE_RPC` for a network with no public relays), keeps its store in `STATE_DIRECTORY` (systemd's
  `StateDirectory=`) or the current directory, reads `chat.json` and its version from beside it wherever it is started
  from, answers the starting spec's `hello` in the user's language, logs one JSON line per event, flushes error reports on `SIGINT`/`SIGTERM`, and exits with 78
  (EX_CONFIG) when the key cannot work, so a supervisor does not restart it; `package.json` runs it with `npm start` and
  depends on the server SDK the tool runs with (by its path while the SDK is not on npm). `grain init` refuses a slug
  the registry would refuse before making anything (a directory named `t1` made a grain no command could register), and
  every project's `.gitignore` keeps all `*.key` files (`sponsor.key` and a rater's key were not), `node_modules/` and
  `bundle.zip` out of git. The starting `chat.json` is version 2: an app made in Saltix holds the owner-signed starting
  spec of version 1, and Saltix takes only a higher version, so the template's commands never reached its owner.
- The app studio (Saltix 24-app-studio, the SDK's step 3):
  - **the developer key as the whole configuration**: `ChatServer.start({ appKey, spec })` reads
    `saltix-app:1:<hrp>:<genesis>:<slug>:<secret>` strictly (`AppKey`, `AppKeyError`, never printing the secret), finds
    the network's public relays (`PUBLIC_RELAYS`: the test network's three, pinned by their certificates) and the rest
    from `relay_list`, reads the node through the relays' gateways (`RelayGateways`), refuses a key of another or reset
    network, starts only if the registry names the key (`ChatKeyNotRegistered`), signs an unsigned spec with it, and
    asks the registry every few minutes and at each new beacon block a request comes in: once the key is replaced or
    revoked, or the grain retired, it stops answering, leaves the relays, logs `chat_stopped` and calls `onStop`;
  - **private apps**: `admits`, `memberProofProblem`, `signMemberProof`, `keyStandsFor` byte for byte the reference;
    the server takes a private app's requests from its owner and its users and developers only, their proofs checked
    against `grain_get` and `account_get` (`ChainView`, cached per tip), refuses everyone else with a refusal and
    nothing more, and fails rather than admits when the node does not answer; handlers see `ask.member`;
  - **the numbers an app reports**: `GrainStats`, `signGrainStats`, `grainStatsProblem`; the server counts distinct
    users of the last day and 30 days and the requests of 30 days (`UsageWindow`: a user's last request only, forgotten
    after 30 days; requests by the hour), signs them at most hourly and serves them in the well-known document and as
    `ChatFrame::Stats`;
  - the registry calls 34–37 (`ConfigureGrain`, `BindHandle`, `SetGrainAccess`, `RateGrain`) with the shard's checks
    (`grainCallProblem`), deposits by length (`grainDeposit`), handles (`parseHandle`, `displayHandle`,
    `encodeHandle`), chat-only manifests (`Entry::Chat`, `isChatOnly`), byte for byte `vectors/grains-v1.json` and
    `vectors/handles-v1.json` (now synced);
  - `grain configure`, `grain access`, `grain rate`, `grain bind`, `grain app-key` (public parts and whether the
    registry names it; `make` writes one for a server key file, owner-only), `grain init --chat`; repeated flags;
  - the example's chat runs from a developer key (`npm run example`, `examples/hello-grain/server.mjs`); `npm run dev`
    serves a development registry and runs the chat from its developer key; the simulator checks registered keys,
    plays private apps (member proofs, refusals) and shows the reported numbers;
  - [docs/first-app.md](docs/first-app.md), "Your first app in ten minutes"; docs/chats.md on registered keys,
    private apps and members, and reported numbers.

- Grain chats (Saltix 22-grain-chats, step 2: the server SDK; [docs/chats.md](docs/chats.md)):
  - `@saltix/grain-server`: the formats and every check of the reference, byte for byte `vectors/grain-chats-v1.json`
    (synced from Saltix 28ad465): `GrainChatSpec` with its JSON form, `ChatRequest`, `ChatMessage` with blocks and
    actions, `ChatFrame` (`"SGC1"`), and the file reference of 09-relay §10.5.2 (`FileRef`, Borsh and JSON); `ChatServer`
    on `RelayClient`: requests checked (sender, signature, life, fit) and routed by command with typed arguments,
    answered once per `(key, id)` until they expire, refused with a reason or dropped, kept frames acknowledged once
    answered; cards signed with the server key (`card()`), a working status replaced in place; files sealed with
    AES-256-GCM and uploaded next to the relay over its pinned certificate (`409`, `404`, `507` handled); unasked messages
    and notifications within 10 a day per user; a newer spec pushed; `/.well-known/saltix-grain-chat` for any framework;
    `ChatStore` (in memory, or a file). `RelayClient`: `ackKept: "by_handler"`, `reserveFile`, `endpoint`;
  - `@saltix/grain`: `grain.chat.open({cert?, spec?})` (bridge version 2) and `chatLink(slug, cert?)`;
  - `grain chat-spec` (lint with the fault located, check against `grain.json`, a higher version for a change, sign) and
    `grain cert init | grain cert` (a server key, and the owner key's certificate for it);
  - the simulator's chat pane, which plays the wallet's side through a development relay (`scripts/dev-relay.mjs`,
    started by `npm run dev`), and the example grain's chat with every block and action and a CSV report as a file.

- Sealed grains (Saltix 12-grains §8): `grain bundle` makes a deterministic ZIP of `public/` (at most 20 MiB) and
  names its hash, size, sources, start and connect origins in `grain.json`; `grain dev` makes and serves the bundle of a
  sealed grain for a debug wallet. `manifestProblem(m, dev)` takes developer origins as a sealed grain's sources.

- A grain's sponsor (Saltix 11-access §4, 12-grains §5.4):
  - `@saltix/grain`: `relay.open({ grant })`;
  - `@saltix/grain-server`: `issueSponsorCert`, `decodeSponsorCert`, `sponsorCertProblem`, `grantFor` (a grant at login
    from the node's slot), `signChannelTx` (open, top up, close the sponsor's channel), byte for byte
    `vectors/access-v1.json`; the transaction envelope shared by registry and channel calls (`signTx`);
  - `grain sponsor init | show | open | top-up | close`: the sponsor key and its channel, refused before a node would.

- Relays for grains and notifications (Saltix 12-grains §5.4–5.5, stage 3 on the free lane):
  - `@saltix/grain`: `relay.open/send/close/onFrame` (frames of at most `MAX_RELAY_PAYLOAD` = 48 000 bytes),
    the `relay` event, `notifications.allow`;
  - `@saltix/grain-server`: relay records (`signKeyBinding`, `signAddressRecord`, `recordProblem`,
    `messagingKeyOf`, `signMailboxAck`) byte for byte `vectors/relay-v1.json`; `sealFrame`/`openFrame`
    (`crypto_box`, tweetnacl); `signNotification`, `decodeNotification`, `notificationProblem` byte for byte
    `vectors/grains-v1.json`; `RelayClient`, a server's connection to the relays (`ws`): registers under its key,
    pins self-signed relays by the hash in their record, seals to checked keys, acks its mailbox, reconnects;
  - the simulator answers the relay and notification methods, plays a frame arriving, and checks a server's
    notification as a wallet does.
- Vectors synced with Saltix b1d399c (`relay-v1.json` added; grain messaging keys and notifications).

- `grain publish` in the owner's wallet (Saltix 12-grains §10): without a key file it shows a QR code of
  `salt:grain-publish?m=…` (the manifest's Borsh, `owner_key` zeroed, raw DEFLATE, base64url), waits for the
  registry to hold the grain as the wallet published it, and writes `signed.json`; `grain show --out`. Checked
  end to end with a debug Saltix on a local devnet. `sameManifest` in the server SDK.
- `@saltix/grain-cli` 0.1.0, the `grain` command line (Saltix 12-grains §10): `init` (a project with an
  owner-only key and the bridge), `dev` (public/ and the manifest signed for the asking developer origin),
  `lint` (bounds, developer origins, the size a transaction allows), `icon`, `sign`, `publish` (register or
  update through a node, deposit and balance checked first), `retire`, `show`. Checked against a local devnet:
  registered, updated and retired a grain end to end.
- `@saltix/grain-server`: `encodeGrainTx`, `signGrainTx`, `minimumFee`, `grainGet` — the owner's registry
  transactions, byte for byte `vectors/grains-v1.json`.
- `slugLink(slug, start?)`: the link that opens a registered grain, `salt:grain/<slug>`; `GrainInfo.listing`
  may be `listed` (in the network's registry, not on the wallet's verified list; Saltix 12-grains §9).
  Vectors synced with Saltix's registry transactions.
- `@saltix/grain` 0.1.0: the page's side of the bridge, version 1 (12-grains §5): info, ready,
  close, expand, setHeader, haptic, copy, share, openLink, scanQr, login, requestAddress,
  pickContact, pay, storage, events; `inWallet()`, `walletLink()`; the simulator transport.
- `@saltix/grain-server` 0.1.0: sign-in checks, invoices and invoice keys, payments found on
  chain, manifests (Borsh, id, signature, JSON form, developer origins), Address v1, reproducing
  `vectors/grains-v1.json` and `vectors/crypto-v1.json`.
- The simulator and `examples/hello-grain` with `npm run dev`.

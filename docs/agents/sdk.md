# Working on the SDK, for a coding agent

This repository holds the SDKs a Saltix app is built with: the page's bridge, the server's side, the `grain` command line
and the simulator. It follows the protocol and never defines a format itself. The protocol's specifications live in its
own repository, not public before the main network launches; [docs/protocol/](../protocol/README.md) is this
repository's account of what apps need of them, and the golden vectors in `vectors/` are its bytes.

## Map

| Where | What |
|---|---|
| `packages/grain/src/rules.ts` | `@saltix/grain/rules`, the wallet's bridge rules the simulator plays by (as Saltix's Android app applies them: its bridge, container and storage): `tapRule`, `permissionRule`, `manageRule`, `BridgeLimiter` (a bucket per known method only), `bridgeAnswer` and `bridgeEvent` (64 KiB), `storageRule`, `devPageUrl` (where a development wallet opens a page: a sealed one's start page from the bundle's root, never beside the manifest); **the app's folder of the person's cloud** (bridge 5, Saltix 65-cloud §7): `fileNameRefusal` (Saltix's reader's reasons, held to `vectors/cloud-names-v1.json`), `filePath`, `filePutRule` (the allowance, the person's storage), `fileMoveRule`, `readWritePiece` and `writePieceRule` (a write's binary messages), `byteRange`, `AppFolder` (the folder as the wallet keeps it) and `DevFiles` (the person's cloud as `grain dev` and `npm run dev` play it, in memory, with the reserved paths); **the person's key on other EVM networks** (bridge 6, Saltix 70-evm-for-apps): `EvmDoor`, the door Saltix's app has — the order of a request's refusals, the tap and the one signature after a tap's, one sheet at a time — over a wallet and the judge its caller gives it, which is the chain's client's (`{op: "evm"}`): no rule of what is signed is here, and a wallet's own `GrainError` is told as it is, any other throw as `5000`; **Saltix's web version runs this very door and `connectEvm` from these sources** (its `vite.sdk.ts`), so what either imports is a package its page has too; tested in `packages/grain/test/rules.test.mjs` and `evm-door.test.mjs`; never part of a page's `index.js` |
| `packages/grain/src/index.ts` | `@saltix/grain`, the page's side of the bridge, with `evm.ts` (`@saltix/grain/evm`: the provider of EIP-1193 over an `EvmWallet`, which `@saltix/connect` stands on too) and `wire.ts` (the errors and hex both use); **built also whole, as one file, `dist/saltix-grain.js` (`@saltix/grain/bundle`): whatever copies the bridge beside a page takes that file** — `grain init` into `public/`, and Saltix's own scripts that publish its releases and its news —, since a page has only the files of its bundle, and `dist/index.js` imports its neighbours; **an app written for people**, `appAddress` and `appLink` (Saltix 67-sites §3, §3.1), the same two as the server's `handle.ts` has, held to them and to `vectors/sites-v1.json` by `site.test.mjs`; `layoutSheet`, where `grain.layout()` keeps its CSS variables below the wallet's; the wallet's rules the simulator plays by (`frameFor`, `controlsFor`, `pageColorOf`, `frameColors`, `shortAddress`); `grain.files` and `grain.cloud` (a write in pieces through `Provider.write`, a path in NFC, `fileUrl`); and **`GrainDb`, the person's own database** (`grain.db.open`; 65-cloud §7.4): a hybrid logical clock's stamps, a field's write with the higher stamp standing and a deletion against what is stamped below it (`withChange`, `withState`, `shown`), the page's IndexedDB (`indexedStore`; `memoryStore` for a test), each device's logs and the snapshots that fold them in the app's folder (`DbFiles`, `walletFiles`), a log never written again with other words (its outbox), another device's logs held every one up to a number, a snapshot past `DB_SNAP_LOGS` that removes only what it read, a deletion's mark folded past `TOMBSTONE_DAYS`; tested in `packages/grain/test/files.test.mjs` and `db.test.mjs` |
| `packages/server/src/` | `@saltix/grain-server`; `index.ts` re-exports every module below |
| `manifest.ts`, `registry.ts`, `tx.ts`, `handle.ts` | the manifest, the registry's calls (`signGrainTx`, `grainCallProblem`), transactions v3, and names: a username's form (`handleProblem`), a name's host (`saltHost`), **an app written for people** — its address (`appAddress`), the link that carries it where no Saltix may be (`appLink`, Saltix 67-sites §3.1) and `appWritten`, by which every word the SDK prints says an app —, a name read as it is shown where a command asks for one (`typedName`), and the one rule of a `start` (`startOk`) |
| `chat.ts`, `chat-card.ts` | the chat's formats (specs, requests, messages, member proofs) and the card builder |
| `card-standard.ts`, `card-lint.ts` | the card standard (22-grain-chats §5a: the action bar's rows and emphasis, polls' looks and shares; it reproduces the vectors' `cards`), and the lint against the guide's numbers ([cards.md](cards.md)) |
| `chat-server.ts`, `chat-store.ts`, `report.ts`, `stats.ts`, `member.ts` | `ChatServer`: requests, budget, console, error reports, numbers, private apps. **On the Salarium chain** (22-grain-chats §11) a key of the release's network is its whole configuration: `startReaching` reaches the chain (`reachChain`, what its client holds kept in `state`) and `startNamed` serves the app as a name of it — the one start a program that reached the chain already comes to by `reached` (a command's console). It answers its users — the spec given to whoever asks, their requests — and is the console's server: the reached chain its network, its reads `NamedView`'s, its relays asked to serve the app; the team's hellos welcomed, the team reached (`notifyTeam`, `report`), a version proposed by its offer's text (`proposeUpdate`, which returns the cards it sent) and each card told what became of it (`settleUpdate`). With no `spec` it serves the console alone (`consoleSpec`): a user's request is left in the mailbox, unanswered, for the app's own program |
| `testing.ts`, `dev.ts` | `@saltix/grain-server/testing` (`testChat`: an app's chat under test, wallets that check every card) and `/dev` (`createDevRelay` — with the rule of an app's server where a test names one: `apps`, the addresses an app's keys speak from, `app_serve` answered by it and the mailbox handed over as a server begins to serve —, and a file kept by its uploader's pin, `file_keep` and `pin_put`, as far as a development relay holds one, its relay's days ended by `daysOver` and read then by its uploader's address alone —, `createDevRegistry`, whose `node_status` gives a node's clocks of Consensus 2 or the longest chain, `DevClock`: the registry's `position` by its heights, the slot by their pace): subpaths, not in `index.ts` |
| `chain.ts`, `found.ts`, `chain-pins.ts`, `apps.ts` | **the Salarium chain, and an app published into it** ([protocol/apps.md](../protocol/apps.md)). `chain.ts`: the chain reached through the release's relays by the chain's own client (`keptChain`, `keepChain`: what a client held, kept in a file between its host's runs; `reachChain`: the entry points in an order drawn anew each run, the first reading and the others witnessing — the client package's `Turns` —, `--relay wss://…#<pin>` in their place; **the relays found beyond the entry points** read through where none of those answers, and never beside relays a person gave by their lines alone (`found.ts`, `FoundRelays`: what the client's look answered, kept inside what `Reached.save` gives, each relay at its endpoints that name a public address, an endpoint two relays name one place, a look a day and an hour on while a found relay reads, the one last read through first at the next start — Saltix 41-transport §18.5, *On the new chain*; `ReachOptions.found` for a rehearsal's network; `Reached.found` their endpoints, `Reached.place` no number where one of them reads, `Reached.others` a reach through relays other than the one that reads, for what is opened back; `Reached.round` the order a messenger's connection tries relays in — the entry points drawn anew, then the found ones, and the found ones first while one of them reads the chain —, by which an app's server of the chain and the command line's console dial: `RelayOptions.preferred` takes a function, asked before each round; **an old start read through a found relay is witnessed by the entry points through that relay's pipes** — 41-transport §18.5, *a blocked client's witnesses*: the entry lines' `=<node key>` after the pin, `pipedAsk` a relay asked by its pipe and, where that gave no answer, by itself, one witness whichever way; `ChainEvent`'s `pin_piped` how an entry point stands through a found relay, told once until it changes, its `refusal` where the pipe gave no answer; **a ticket a person was handed** — 41-transport §18.6: a text of `ReachOptions.relays` that begins `SALARIUM-RELAY:` (`--relay`, `SALTIX_RELAYS`; Saltix's access code) is read by the chain's client with nothing asked (`Light.relayTicket`), its relay kept before the others found by a pin's word and the start begun by it (`FoundRelays.given`, all the tickets given or none; `ChainEvent`'s `relays_given`, counts), the relays found read through from then on — beside the entry points with a ticket alone, beside the lines where lines were given; one that is none to use throws `ChainRelayRefused` with its `position` and `reason` — `form`, the client's (`network`, `signature`, …) or the directory's (`endpoint`, `pinned`, `private`) —, never its text); `Reached.run` a task on the client, `ask` a relay's own path, `call` a node's own question; `chainModule`, the client's rules with no network asked; `chainFailure`, a refusal in a person's words and never an address; `ReachOptions.network`, a development network in the release's place for a rehearsal against the chain's own members — no command takes one); `keepingChain`, the same kept while a program runs, and `chainWords`, a failure as a person or a log reads it. `chain-pins.ts`: the release's network — its genesis file, checkpoint and entry points, obfuscated — written by Saltix's set-chain-pins script, never by hand. `apps.ts`: the order of publishing (`publishApp`: the name, the record with its keeping, the bytes, the keepers, the app's documents carried to them — read where they stood before the record lets them go, `PublishOptions.documents` and `holding` the publisher's own copy —, the app opened back), of paying for an app's keeping (`fundApp`) and of taking an app off by its owner (`retireApp`: `clear_app`, or `release_name` with the name), over the seam `AppChain`, which `appChain` makes of a reached chain and the account that signs (`AccountKey`) — or none, where the name's owner signs in their Saltix — and the tests play a chain through; **a version its owner confirms in Saltix** (`PublishOptions.propose`: the offer proposed, the name's record watched, nothing bought or sent from here; `proposedOffer`: the offer the chain's client makes for the paired server key, signed here and judged by the client as the owner's wallet will judge it, so that nothing is proposed that would be refused — its `text`, which a card of the app's chat carries, and its `link`, or none where the offer is wider than a code); `madePackage`, the chain's own making and check of a package. **No rule of the chain lives here**: the client makes the package, prices the keeping and checks every proof |
| `vendor/salarium-client/` | the chain's client the SDK carries: its TypeScript package and its WebAssembly module, built from a commit of the chain's repository and written whole by Saltix's sync-chain-client script, with that commit and each file's SHA-256 in `SOURCE`; a workspace package (`@salarium/client`), held to `SOURCE` by `scripts/check-chain-client.mjs` in `npm test` — never edited here, and not under the SDK's MIT license (its `package.json`: `UNLICENSED`, its rights holder's, while the chain's sources are not public) |
| `app-key.ts`, `network.ts` | the form `app.key` holds (a developer key's, retired: Saltix makes no new ones); the gateways of relays given (`RelayGateways`: the endpoints named, each pinned, never found); and **what an app's server reads of its network, through one seam** (`AppView`: the app's record — its owner, its server keys, who may use it — and the two questions a member's proof is asked): a registry behind a node (`ChainView`, a development registry's), or the Salarium chain (`NamedView` over a reached chain: the name's record proven, the server keys and the access as the app's documents say by the client's one reading, a member's proof held by the client and its signer judged by the client's task; `fileAppHolds`, what a server's reads of an app left it kept between its runs, so that a keeper that fell behind hands a server that started again no older document; `reachedNetwork`, the network a chain was reached on, never the release's own) |
| `documents.ts`, `members.ts` | **an app's documents** ([protocol/apps.md §5](../protocol/apps.md#5-documents)): where they stand by a proven read (`standingOf`), a name as whoever pairs a server or opens its chat reads it — its holder, whether it carries an app, the app's key, the server keys its document names, the name's issue and whether the app is open to all, by one proven read (`namedApp`; `openedHolding`, the one retry of a read whose kept holds the client will not take) —, a server key's word (`serverWord`), the next document of a kind made by the client, signed here and brought to the app's keepers (`putDocument`; `bringDocument` for whoever carries them to a next package — what stands is read by `standingOf` with every kind asked, never off a relay's own answer) — each refusal by its name (`DocumentRefused`); and **whom a member's proof shows** (`judgeMember`, the one check, in the order of what each step costs; `Members`, a page's sign-ins with no chat started; `teamOf`, an app's team as its record names it). No rule of the chain lives in either: the client reads every document and judges every signer |
| `tickets.ts`, `endpoints.ts`, `entry.ts` | what is left of relays beside the chain's client, which alone finds them (`chain.ts`, `found.ts`; Saltix 41-transport §18): relay tickets of version 1 — what a registry's own node names its relays by (`relay_tickets`, `relaysOfNode`) — read and refused as every reader does, ASCII's case and Rust's whitespace only (`readTicket`, `ticketProblem`; `now: null` checks all but the time; `vectors/relay-tickets-v1.json`), and `isTicketText`, the prefix a ticket of either version begins with; a relay's endpoint read from its pinned line (`endpointOf`) and held to a public address (`publicHost`, the node's rule, held to the hosts of `vectors/relay-tickets-v2.json`; `vettedEndpoints`, a name looked up within `NAME_LOOKUP_MS` and dialed where it was found); how a release's entry points are written, obfuscated (`revealEntries`, `obfuscateEntries`: the lines themselves stand in `chain-pins.ts`, written by Saltix's set-chain-pins script at the project's root, never by hand); `relaysFromEnvironment` (`SALTIX_RELAYS`, chain.ts); `relayName`, `relayFailure` (relay.ts) for logs and errors without an address; `no-relay-list.test.mjs` fails on any public address in the SDK's text, tests included. The SDK's own finder of the network before (`RelayFinder`, `publicGateways`, the cache `.grain/relays.json`, that network's entry points) was retired on 2026-12-25 |
| `pairing.ts`, `key-file.ts` | pairing a server by QR code on the Salarium chain (24-app-studio §3a, version 3: the command from the app's page, the offer with the server key's word for the app, its link and code, the wallet's checks, the name's verdict from the chain's record; **nothing in it signs, and it holds no copy of the chain's rules** — the word is signed where the key is held, over the message the chain's client gives (`serverWord`, documents.ts), and whether an offer's app is a name of the network is the chain's to say; no frames: the computer watches the app's documents; `vectors/server-pairing-v3.json`); where a server finds its key (`appKeyFromEnvironment`), refusing to start unpaired and warning of a key not paired here (`keyPairedHere`); a support address's consent signed with the key in `SALTIX_SUPPORT_KEY` (`supportConsentFromEnvironment`), never a file |
| `relay.ts`, `records.ts`, `seal.ts`, `upload.ts`, `file.ts` | `RelayClient`, relay records, sealed frames, files next to the relay; **grain aliases** (09-relay §3: `alias`, `unalias`, `send`'s `as`, a frame's `to`, the `alias` event) — a user's key in an app on the connection beside its address, its own record signed over the connection's challenge, registered again on every next connection, a frame for it opened and acknowledged by its own keys; `relayRequest` (upload.ts), the one HTTP request to a relay's client port that the chain's reads, the gateways, the finder and the uploads all make — over the relay's pinned connection, kept for the next request (`carrier`: at most 4 to a relay, a kept one given 4 s, one its relay closed under a request replaced, the pin checked before a byte of any request is written; a relay this computer may not reach is asked through another's pipe, `RelayEndpoint.through` — `pipe.ts`, `pipe`: the other relay's `/_pipe` under its own pin, `transport_open` by the relay's node key, the request's TLS inside under the relay's pin, one connection at a time, a pipe that gave none `PipeRefused` with the relay's word —; `exchange`, under it, hands an answer to whatever takes it —
read whole within a bound, or a piece at a time); **a file taken** — `downloadFile`, one sealed whole read up to the
bytes its reference names, and `downloadFileTo`, any file to the disk, one sealed a piece at a time (`file.ts`'s
`openPiece`, `vectors/file-pieces-v1.json`) a piece at a time, a stream cut short gone on with `Range`, `NotTheFile`
never asked again; **a file kept past the relay's days by its uploader's own account** (`uploadKeptFile`, `pinAgain`,
both by one `KeepAs`; `RelayClient.keepFile`, `putPin`, `KeepRefused`; Saltix 26-archive §5): its data root and its pin
the chain's client's (`filePiece`, `fileRoot`, `filePinMessage`, `filePinSigned`, `clockDay`), the signature the
account's key's here, the keeping heard or refused by the relay's word, one at a time; bytes kept as they are, no
chat's file and no reference (`uploadKeptBytes`, which `uploadKeptFile` seals for); what a kept file's pin names
counted again of its reference and plaintext (`keptFileOf`, by `file.ts`'s `sealUnder`), for an account that renews
the pins it made before; its reference names the account
as its `owner` (`file.ts`, the JSON form's alone), and a reference that names one is read with `?account=`, from the
network's archive once its relay holds it no more; `keep.test.mjs` on the development relay, which holds a pin to the
file its connection uploaded and serves a file past its days (`daysOver`) only to its uploader's address while the pin
stands. With `app` the connection is an app's server's (09-relay §13.4, [protocol/relays.md](../protocol/relays.md#an-apps-chat-on-the-chain-of-names)): it asks its relay to serve the app as it registers, is ready only once the relay says that it serves, sends a frame the relay refused while reading the app's keys again by its id, and hands a kept frame on once a connection though the mailbox comes twice; held to `vectors/app-chat-gate-v1.json` |
| `named.ts`, `bundle-upload.ts`, `blobs.ts` | named blobs (32-images, `vectors/images-v1.json`): the image check and the bundle check (`checkImage`, `checkBundle`, `namedProblem`, `namedHash`), the server key's statement for a pending bundle (`signBundleUpload`, `bundleUploadProblem`), and putting a bundle (in pieces, resumed on `offset`, `busy` and `rate_limited` waited out) and an icon into the network and reading them back (`putBundle`, `putIcon`, `getBlob`, `blobHeld`); `dev.ts`'s registry takes blobs as a node does |
| `names.ts` | a name looked for and bought with no node told which before it is its buyer's (Saltix 55-issuers §5.6; [protocol/apps.md](../protocol/apps.md)): `freeName` — by the marks, of another relay than the one that reads —, `purchaseOf` and `purchaseStands`. What `apps.ts` publishes by, `grain show` and the agent's tool ask |
| `zones.ts` | the addresses under a name (Saltix 59-zones; [protocol/addresses.md](../protocol/addresses.md)): `giveAddress` — given, given again, taken back, by the zone's secret held here, above every count two relays and the caller know —, `readAddress` — two relays asked, told apart by the keys they state, the higher count believed, null where no answer holds — and `zoneKey`. What a record is, what its key signs and whether an answer holds are the chain's client's (`zoneRecordMessage`, `zoneRecordSigned`, the task `zone`). Its connections name no account (`relaySocket` and `helloOf`, relay.ts: the pinned connection `RelayClient` makes too) |
| `account-calls.ts` | the calls of an account whose key is held here (`AccountKey`): its standing read with its proof, a call's cost, and the call judged by the network's own rule, signed, sent and waited for (`accountCalls`) — what `apps.ts` publishes by, and what any program with an account of its own calls the chain by |
| `person-keys.ts` | whose key seals a person's frames on the Salarium chain (`messagingKeyFor`, the relay client's option `people`): a key's account's by its own key; a person's held to who the chain says signs for the account — its client's key `signers`, read with its proof (`peopleOf` a reached chain, `signersOf`), since this chain's relays carry no key event log —; an account's whose key a signing device holds by the enrollment it signed as typed data (`readEnrollment`, `enrollmentProblem`), while the account's protection is off by that same reading (`enrolls`; `protected` while it is on, 68-protected-key-accounts §7: its devices sign as a person's do). Each refusal by its name, held to `vectors/relay-v1.json`. No rule of who signs is here. An app's server needs none of it for its users, whose keys in an app are keys' accounts: it is for a program with an address of its own that writes to people, as an agent does |
| `chat-user.ts` | **a user's side of an app's chat on the chain**, for a program with a key of its own (22-grain-chats §11, *A user's chat*; Saltix 48-agents §21): `AppChatUser` — its key in the app of its grain secret and the name's issue (`appChatKey`), registered as a grain alias with its app on the caller's `RelayClient`, the spec asked of every server key and taken by the wallet's rules, each request held to the spec before it is signed (`AppChatRefused` otherwise) and sent to the spec's signer, every message held to the document's keys (`namedChatMessageProblem`), a `working` card waited past; the app's documents are the caller's to read and hand over: it asks no chain |
| `agent.ts` | an app's program and the agent that keeps it (Saltix 48-agents §18–§20): `agentNews`, a line of news on the program's output; `agentTools`, its tools served by MCP over its standard input and output, each held to the agent's bounds as it is given (`AGENT_TOOL_NAME`, `AGENT_TOOLS_MAX`…), a call handed who asks as the agent says it in `_meta` (`askerOf`: the owner, a guest, a person of the app's chat) — anyone but the owner refused a tool not marked for guests —; `agentAnswer`, a person's words in the app's chat handed to the agent by a request of the program's own (`agent/answer`) and its answer taken back by the request's id; tools and answers over one link a standard input (`AgentLink`), opened only where the agent named the program (`SALTIX_AGENT_PROGRAM`, taken out of the environment as the module loads); no dependency: the protocol's few lines written here, so a program of any language could write the same |
| `account-profile.ts` | what an account is called in the chats of those it writes to (09-relay §1.5; [protocol/relays.md](../protocol/relays.md#what-an-address-is-called-profile_put)): the rule of a name (`accountNameOk`), the nearest name to any text (`accountNameOf`) what it asks to be shown by — a name, or an address under one (`ShownBy`, `shownByOk` by its form alone, `shownWritten`; the format's version 3, and version 1 where there is none) — and a key's account's signed profile (`signAccountProfile`), which `RelayClient.present` puts at every registration, signs again each week and signs past a later one a relay shows; held to `vectors/relay-v1.json`. For a program with an address of its own, never for an app's server. Not `profile.ts`, which is what a service says of itself on Saltix Connect's sheet |
| `login.ts`, `sign-in.ts`, `invoice.ts`, `notification.ts`, `sponsor.ts`, `node.ts` | sign-ins (a page's, with the team's member proof and its rights: `SignIns`), invoices, notifications, sponsors, a node's wallet interface |
| `profile.ts`, `profile-link.ts`, `keylog.ts`, `web.ts` | the Connect profile (19-connect §11: format, checks with the node's reasons, JSON form, signing, the profile link's reader; its writer needs zlib; format 2's support address and its consent, §11.1: `supportAddress`, `supportProblem`, `signSupportConsent`, `verifySupportConsent`, `supportAccount`, each check by a `ProfileReading` — a block's protocol version, the network, its genesis hash — held to `vectors/connect-profiles-v1.json`'s `support_address`; `offlineOwner`, the owner lint and the simulator check a project's consent for), key event logs checked offline (the node's rules, as Saltix's explorer checks them; a quorum in either protocol version's form, all its signers in one, held to `vectors/accounts-v1.json`'s `quorums_v2`), and `@saltix/grain-server/web`, the modules that run in a web page |
| `packages/connect/src/` | `@saltix/connect`, Sign in with Saltix for websites ([../connect.md](../connect.md)): `client.ts` (`createConnect`, in the page's own mode and the server-held one, `server`; `qrLifeMs`, the code's life, held to its mode's bounds by `qrLifeOf`), `session.ts` (both modes: the keys and the check here, or a `Courier` forwarding every payload to the site's server), `courier.ts` (19-connect §15's wire: `ServerOffer`, `Forwarded`, `Taken`, `Confirmation`; `httpCourier` over the site's two paths), `server.ts` (`@saltix/connect/server`, Node: `createServerConnect` — the offers' keys kept 5 minutes and bounded, `take` in §15.2's order reusing `verifyGrant`, the offer spent once, the confirmation sealed for the page; never in the browser bundle), `offer.ts`, `grant.ts`, `seal.ts`, `relay.ts`, `store.ts`, `verify.ts` (the page's check of a grant: the reference Saltix's explorer follows, and the server runs), `button.ts`, `dialog.ts` (one dialog of a code, `codeDialog`, for the sign-in and for a request to sign), `connect.css`, `site.ts` (`readSiteProfile`); `slot.ts`, a slot at a relay held open, dropped, taken again by its word and closed (`openSlot`, `HeldSlot`), which `session.ts` and `evm.ts` both stand on; and **a site's visitor signs on other EVM networks** ([../evm.md](../evm.md#on-a-website); Saltix 70-evm-for-apps §10): `evm.ts` (`connectEvm`, an `EvmWallet` of the page's bridge package: one request at a time, each by a code of its own, ended whole by its `signal`), `ask.ts` (the code, the signed request, its parts and the answer's, held to `vectors/connect-ask-v1.json`), `pagekey.ts` (the page's Ed25519 key, kept in this origin's IndexedDB); built also as one module, `dist/saltix-connect.js` |
| `packages/connect/example/` | the site to copy for the server-held mode ([its README](../../packages/connect/example/README.md), `npm run example:connect`): `server.mjs` on Node's `http` (the two routes behind an `Origin` check and the limits, a session cookie minted after the checks, `/me`, sign-out, an allow-list, a journal without addresses), `page/` the courier page with the button and the dialog; `packages/connect/test/example.test.mjs` runs its routes and the whole flow against a node the test plays |
| `publish.ts`, `publish-link.ts`, `inflate.ts`, `keys.ts`, `address.ts`, `bytes.ts` | publishing links, raw DEFLATE, device keys and the one Ed25519 check (`verifyEd25519`), Address v1, encoding |
| `packages/cli/src/main.ts` | `grain`: the help and every command's dispatch |
| `packages/cli/src/app-publish.ts` | the commands of the Salarium chain: `publishRun` (who sets the name's record is read off the chain first — `signingOf`: a key file named or the name's own, nobody, or the name's owner in their Saltix, to whom this computer's paired key (`pairedKey`: `app.key`) proposes the version — in the app's console, or by a QR code, `.grain/publish.html` and a link: one way at a time, `console.ts` —; it names the key that signs the app's documents, `grain.json`'s `app_key` — a key file's own, or of an app made in Saltix the one its documents are signed by now (`wordsFor`) —, and carries the documents on: `.grain/documents.json`), `configureRun` and `accessRun` (an app's server keys and its access, each a document said whole: `serversSaid`, `accessSaid` — what is to be said and whether it stands already), `fundRun`, `retireRun`, `showRun`, `doctorRun`, `faucetRun`, `draftApp` (`grain draft`: the package publishing would bring, in files, with no key named — what an agent on its owner's computer shows them in Saltix before anything is published, 48-agents §17) and `lintApp` (lint's part that is the network's own: the package checked by the chain's code, and the last line from `.grain/published.json`); it reads the project (`readAppProject`: `grain.json` in the form `grain init` writes, `public/` sealed here), says each step in a person's words, logs the steps' codes, and keeps what the client holds between runs (`.grain/chain.json`: the chain's public facts) |
| `packages/cli/src/` others | `reach.ts` (the Salarium chain reached for a command of a project: `reachFor`, what the client held kept between commands in `.grain/chain.json` (`keepReached`) — at once where a relay was taken by its ticket, which is handed over once —, `relayWords` (the lines given, never a ticket), `chainWords` — what publishing, pairing and a project's standing all stand on), `network.ts` (where a command of the registry reaches the network: the relays it finds, `--relay` with a ticket or a pinned endpoint, `--node`), `faucet.ts`, `project.ts` (manifest checks, key files), `site.ts` (a site of the network, [protocol/sites.md](../protocol/sites.md): `siteIn` and `servedAt`, by which `grain dev` serves a site and `grain lint` follows its links — **what an address, a mark, a path, a file's type and its policy are is asked of the chain's client (`siteAddress`, `siteMark`, `sitePages`, `siteType`, `siteHeaders` of `@salarium/client`, over `chainModule()`), the reader Saltix opens sites by: never a rule or a table of them here** —, `lintSite`, each address a page names told by what the policy lets it be (`useOf`), and the files, `AGENTS.md` and README of `grain init --site`), `template.ts` (`grain init`, its AGENTS.md), `dev.ts` (and the simulator it serves at `/_simulator/`), `pages.ts` (`grain lint`'s checks of a page), `connect.ts` (`connect.json`, and `grain lint`'s checks of it, the icon and permissions nothing uses; `templateTexts`, the words `grain init` wrote, which lint warns of and `grain profile` refuses), `pair.ts` (`grain pair` on the Salarium chain: the key in `.grain/`, the name's record and the app's documents read by the chain's client, each read handed what the one before left (`namedReads`, `.grain/holds.json`), the offer shown, the app's documents watched, `app.key` and `app.json`, and the key's first connection as its app's server — `greeted`), `console.ts` (the app's console as a command holds it, 12-grains §10: `openConsole` — the paired key serving the app at a relay for as long as the command runs, a `ChatServer` with no spec; `proposeBy`, the one rule of the way a version reaches its owner — the card where the owner's console got it, a code where it did not, neither where no code is large enough; `proposeNext`, one card a version — an earlier proposal's cards replaced whatever their package, those it does not replace told so; `.grain/proposed.json`, the cards sent, and `.grain/console.json`, the team's addresses in the app and the day's budget), `status.ts` (`grain status`: `chainKeyState`, where a server stands by the app's documents, and `keyState`, by a registry of one's own; the registry's `grain doctor`: `projectKind`, a page alone's `not_needed`, the deposit and the fees of the manifest as sent before a first publish, `inNetwork` (a relay's `fetching` is no proof anyone holds a blob), `stageOf` (each transaction a key file here sent, until it lands), `outcomeOf` and `DOCTOR_EXIT`: 0 nothing to do, 1 something to do, 75 only waiting), `owner.ts` (who signs an owner's call: `signerFor`, the owner's Saltix unless `--key` names a key file or the registry names its account; `ownerLine`, said before anything is signed; `keyFlag`, the one rule for `--key` in a suggested command), `check.ts` (`grain dev --check`: the simulator driven through `window.saltixSimulator`, what it saw judged by `judge`; `--tap`, each button tapped once by pointer events, and those a tap brings up (`more()`), judged by `judgeTaps`; `underNavigationBar`, `underStatusBar`: an element fixed or sticky to the bottom where the page opens, one that scrolls at its scroll's end), `browser.ts` (`findBrowser`, and the DevTools protocol over `--remote-debugging-pipe`; `ready`, a cold start waited for), `monogram.ts` (`grain icon --monogram`: a stroke font of A–Z and 0–9, `monogramPixels`), `devlog.ts` (the steps' log, `.grain/log.jsonl`: codes only; `EXIT_WAITING`, 75; `endOnSignals`, its last line on Ctrl-C, SIGTERM or SIGHUP however the command was launched), `profile.ts` (`grain profile`, `grain connect-profile`; a profile held to the network's reading: its version, prefix and genesis hash), `support.ts` (`grain support`: `contactOf`, a contact in its canonical form; `withSupport`, `connect.json` with it, format 2 and the consent for an address; `supportFor`, the contact checked as the network will: a username somebody holds, an address's version, prefix, owner and consent; `holderConsent`, `grain support consent`, the key from `SALTIX_SUPPORT_KEY`); `chat-template.ts` the chat's server (`chatFiles`, a new project's or one added to a page's, `packageWithChat`) and every project's `package.json`, which links the SDK and the `grain` command from the checkout, `bundle.ts` (the bundle, checked as every node checks it), `publish-flow.ts` (`grain publish`: the form, the bundle, its sources, what the registry holds already (`sameContent`, in the manifest's canonical form: nothing changed, nothing sent), the upload on the paired key's statement, the owner's signature, a key file's registration with `SetGrainAccess` private right behind it, what it sent kept and waited for by the next run (`sent`, `private_pending`; `recordSent` for `grain access` and `grain profile`, `landedIn`), the manifest as sent (`sealedAsSent`, which doctor's fees use), the registry, the icon, who opens the app (`whoOpens`, `whoOpensNow`, `walletAccessWords`); `.grain/publish.json`, which `grain doctor` and `grain lint` (`readiness`: lint's last line, what is left in doctor's words, `publicChanged`, `nextVersion`) read), `sources.ts` (a sealed manifest's sources by the network's protocol: none from version 2, before it the network's own copies at up to 3 relays), `versions.ts` (the network's protocol version from `node_status`, a node left behind's `outdated` included; the next version's first slot; `windowFor`, which `submit` signs every call by: a call its version does not take refused, one of a form a scheduled version retires valid at most until the slot before it), `icon.ts`, `image.ts`, `png-write.ts` (`grain icon`: an icon to the standard from any PNG or JPEG, §3.4's checks, the preview; decoding with colour profiles and EXIF, Lanczos resampling, PNG writing and palettes), `registry.ts` (publish's calls, retire, show), `studio.ts` (configure, in the form of the network's version: bare keys in version 1, each key with the proof its key file signs from version 2; access, rate, bind, app-key; `unchanged`: nothing to change, nothing sent), `send.ts` (an account's registry calls one at a time: each waits until it landed, saying where it stands, and one the pool refuses for an earlier pending call is built again), `wait.ts` (a long wait said as it goes, with its limit: one line rewritten on a terminal, a line when the stage changes and every 15 seconds elsewhere), `chat.ts` (chat-spec, cert), `sponsor.ts` |
| `simulator/` | the wallet's side in a desktop browser (`simulator/connect-sheet.ts`: a preview of the Connect sheet from `connect.json` and the manifest, before a grain opens; `simulator/phone.ts`: the page framed as Saltix frames it, inside the safe area or edge to edge with `viewport-fit=cover`, with the wallet's controls, the band, margins and icons in the page's colours (`frameColors`, `pageColorOf`, read when Saltix reads them) and Saltix's splash while the page loads, on a phone, one on its side, the Galaxy Z Fold's sizes and an iPhone-like screen; `simulator/icon.ts`: the project's icon, which `grain dev` serves at `/_icon.png`, in the sheet and the splash; `simulator/evm.ts`: signatures on other EVM networks, by the chain's client in WebAssembly (served at `/_simulator/client.wasm`) and the keys of two test phrases everybody knows, with a preview of the sheet and every state of an account — what a request is and whether it is signed is the client's word, never the simulator's; `window.saltixSimulator`, what `grain dev --check` drives: the devices, the theme, the sheet, the refused requests and the page's geometry; for `--tap`, the buttons and where to tap each (`buttons`, `aim`), those a tap brought up (`more`), every request (`calls`), and `drive()`, after which it declines payments and opens no link); it imports the server's modules one by one, never `index.ts` (which holds Node-only code); `grain dev` serves it too, built into the command line's package |
| `scripts/dev.mjs`, `scripts/dev-relay.mjs` | `npm run dev`: the simulator, `examples/hello-grain`, a development relay (the SDK's `/dev`, re-exported) and registry |
| `scripts/hang.mjs` | `HANG_MS`, how long a test waits for a command that ends by itself: a bound on a hang, never on how quick the machine is |
| `scripts/scratch.mjs`, `scripts/ci-tmp.sh` | a test file's directories (`scratch(prefix)`: under the system's temporary directory, removed after the file's last test, a failed one's too); CI's check that the tests left nothing in the job's own temporary directory |
| `examples/hello-grain/` | the example: a page, its server and a chat (`npm run example` runs the chat from a developer key); `packages/server/test/example.test.mjs` runs its chat on `testChat` and holds every card to the card standard |
| `examples/support-agent/` | an app's support answered by its program in the app's chat ([../support.md](../support.md)): `support.mjs` (`createSupportAgent`: the notes of `faq.json`, a model, a person's `@name`; `claudeAnswerer`, the model from an Anthropic client), `server.mjs` (`npm run support-agent`), `chat.json`, `connect.json`; `packages/server/test/support-agent.test.mjs` runs it on `testChat` with the model faked, every card to the standard and its log without content |
| `docs/` | `how-it-works.md` (read first: the pieces, *Do I need a server?*, the lifecycle; `docs.test.mjs` holds its tables and checklist, `agent-docs.test.mjs` lets it and the other guides name a command not built yet only as coming), `first-app.md` (with the brief Saltix copies for a coding agent, word for word as the wallet's test holds it), `chats.md`, `cards.md` (and its pictures in `cards/`), `payments.md`, `connect.md`, `support.md` (who answers an app's users) and `support-agent-address.md` (what an agent with an address of its own still needs), `devex.md` (the developer experience and its roadmap), these pages, and `docs/protocol/` (the protocol as an app needs it, page by specification; `packages/cli/test/protocol-docs.test.mjs` follows every link and anchor of every page and refuses a link into the private repositories) |

## Commands

```sh
npm ci --ignore-scripts    # no dependency's install script runs (as in CI): esbuild's binary comes from its platform package
npm test                   # builds every package and the simulator, then each package's node --test: what CI runs
cd packages/cli && node --test --test-force-exit test/check.test.mjs   # grain dev --check in this computer's Chrome
npm run build --workspace packages/server            # one package
cd packages/server && node --test --test-force-exit test/chat-server.test.mjs   # one file
node --test --test-force-exit --test-name-pattern "budget" test/chat-server.test.mjs  # one test
npm run dev                # the simulator and the example on :8090
```

Tests import `dist/`: build the package before running its tests by path, and again after editing `src/`.

## Rules of the repository

- **Formats come from the protocol.** A change to a format starts in the protocol's specifications and vectors
  (`specs/`, `vectors/` at the project's root, written by the blockchain's crates in `chain/`); here the code changes
  until `vectors.test.mjs` and `chat.test.mjs` pass. Never edit a vector by hand.
- **The protocol's pages move with it.** `docs/protocol/` keeps each specification's section numbers and names the
  protocol commit its text was read at (`As of corvise/saltix <commit>`). A sync or a change that reaches apps updates
  the page and that line in the same pull request, re-read against the specification: what an app needs, never the
  chain's internals, nodes', relays' or wallets' own workings, or anything about servers. They link nothing in the
  private repositories.
- **Tests assert behaviour**, refusals included. A check that guards money, keys or what a wallet trusts is
  mutation-tested: break it in `dist/*.js`, run its test file, see it fail, restore and rebuild (the CHANGELOG and pull
  requests say how many mutants were killed).
- **A reader of bytes reads through a plain view of them** (`Reader` in `bytes.ts`): a Node `Buffer` is a
  `Uint8Array` whose `slice` shares its memory — a pool's, for a small one —, so a number read through a slice's
  `buffer` is read from the pool's start. The tests handed the reader arrays of their own for a year; the rehearsal
  against real members read an offer from a hex string, as a program does, and found it (2026-12-03). A test of a
  reader hands it a pooled `Buffer` too.
- **Ed25519 is verified in one place**: `verifyEd25519` in `keys.ts`, the node's `verify_strict` case for case
  (`ed25519.test.mjs` pins ed25519-dalek's verdicts on keys and `R` of small order or with a torsion part, `s` not
  reduced, non-canonical encodings). A library's `verify` is permissive (RFC 8032's cofactored equation; a key of small
  order "signs" every message): no module calls one, and the test fails if one does.
- **The page's check of a Connect grant is the reference.** `@saltix/connect`'s `verifyGrant` and `retryable` decide
  what is refused, what is only unchecked and when the node is asked again; Saltix's explorer, which lives with the
  protocol, follows them, and a change here is synced there in a pull request of its own (it carries `session.ts`,
  `verify.ts`, `grant.ts`, `seal.ts`, `offer.ts`, `relay.ts`, `node.ts`, `codec.ts` and what they import). The
  server's side (`server.ts`) runs the same `verifyGrant` against the offer it holds: never a second check.
- **A test removes what it makes.** A directory, a project or a key file comes from `scratch()` in
  `scripts/scratch.mjs`, never from `mkdtempSync` itself, and goes after the file's last test, failed ones included. CI
  runs the tests with `TMPDIR` in a directory of the job's own and fails if they leave anything there
  (`scripts/ci-tmp.sh`): a developer's temporary directory, and a self-hosted runner's shared one, never fill up run
  after run. Rejected: comparing listings of `/tmp` before and after (another job's files would count), and removing at
  a test's end (a failing test never gets there).
- **A test that starts a server or a process bounds every wait** (as `wallet.until` in
  `packages/server/test/chat-helpers.mjs` does): a broken change must fail the test, not hang CI.
- **The simulator plays Saltix by Saltix's own code.** What it draws (the frame, the band's colours, the icons'
  contrast, the splash) follows the wallet's (its frame script and its Android app's frame and grain screen), and so
  does what it answers (the Android app's bridge: taps, permissions, the team, rate limits, storage, 64 KiB a message,
  a sealed grain's origin and policy); each rule it needs is a pure function in `@saltix/grain`
  (`frameFor`, `controlsFor`, `pageColorOf`, `frameColors`; `@saltix/grain/rules` for the bridge's) with its test in
  `packages/grain/test/`, never logic inline in `simulator/`, which no test reaches. When Saltix changes, change the
  function and its test to match first.
- **`grain.layout()` never writes `:root`'s inline style.** Saltix sets the variables itself, in a sheet that wins over
  the page's stylesheets ([12-grains §5](../protocol/grains.md#5-the-bridge)); the SDK's go in `layoutSheet`, below it, and `stop()` removes them and nothing
  else. `grain.test.mjs` models the cascade (inline, adopted sheets, `<style>`) with Saltix's frame script in place: a
  change there keeps the wallet's values winning, the later ones too.
- **The example keeps the rules it teaches.** `examples/hello-grain` is what developers copy: every card it sends passes
  `assertCardStandard` (`example.test.mjs`), and a command added there gets a case in that test.
- **No secrets** in code, tests, fixtures or logs: tests use fixed fake keys (`"61".repeat(32)`), never a real
  developer key; `examples/**/*.key` and `*.store.json` are ignored. Scan the staged diff before committing.
- **Logs** carry event names and numbers, never keys, arguments, what users wrote or who is on a team.
- **Publishing needs no host.** `grain publish` puts an app into the network itself ([protocol/apps.md](../protocol/apps.md)):
  never add a step, a flag or a doc that sends a developer to a host of their own, a CDN or a third party's service.
- **The chain's rules are the chain's own code.** What is a package the nodes keep, what a call must carry for an
  app's keeping, whether a transaction would be taken, whether an answer is true: the chain's client says
  (`vendor/salarium-client`), and the SDK asks. Never encode a manifest here, multiply a rate by days, count the days
  an app has, or read a relay's answer that the client has not checked — each was a place where a second reader of
  the rules came to another result. A rule the SDK lacks is added to the chain's client, in the chain's repository,
  and the copy here is synced.
- **A command whose part of the network has not moved says so at once**: before it reads a file, makes a key or
  asks for one (`reach()` in `main.ts`). The registry's modules below it stay as they are until their part moves.
- **The command line**: every flag a command takes is in its help; `--help` runs nothing. Every command keeps a key off
  the command line (files, `SALTIX_APP_KEY`, stdin).
- **Docs move with the code**: README, `docs/` and a line in `CHANGELOG.md` under `[Unreleased]` in the same pull
  request. A change a developer meets also extends `AGENTS.md`, these pages and every project's `AGENTS.md` (the texts in
  `packages/cli/src/template.ts`: `agentsMd`, `appRules`, `fullScreenRules`), which `agents-template.test.mjs`,
  `agent-docs.test.mjs` and `docs.test.mjs` hold to each other and to the code.

## Decisions

- **2026-12-27, a page loaded again in the middle of a sign-in** (`session.ts`, `client.ts`; Saltix 19-connect §14.1;
  docs/decisions.md of that day; after the owner's sign-in at salarium.io that stood on a running edge):
  - **`connect.offer()` resolves on a resumed read code.** Such a session's first event is `seen` with no `offer`
    before it, and the promise was settled by `offer` alone: `await connect.offer()` on the load never returned, and a
    page that drew its code from the `offer` event alone showed nothing. Rejected: an `offer` event before the `seen`
    (a page would show a countdown for a code that has none).
  - **The wait for a read code's login counts from its reading** (`seenAt`, kept with the slot), not from the load:
    loading the page again and again put the new code off three minutes each time. It begins anew once a code, at the
    wallet's reply — the wallet has approved, its grant is right behind, and a code replaced between the two loses a
    signed login. Once, since whoever saw the code can send a reply. And a read code past its wait is not replaced
    while what the relay handed over is with the server (`forward`): a relay hands a parked slot's payloads over in
    their order now (09-relay §10.3 step 6a), the notice and the reply before the grant, and the page says *checking*
    only for the last.
  - **A kept code the wallet holds outlives a relay that does not answer on the load.** It was forgotten for a fresh
    code at the first failure — the login then parked for nobody, the wallet told *delivered*. Now it is the page's
    slot with its connection down, opened as a dropped one is. Rejected: a fixed number of attempts and then a fresh
    code (with no network at all the fresh code fails too, and the slot that held the login is gone); trying another
    relay (the code names its relay). A code nobody holds still gives way at once.
  - **A server-held slot lives as long as its offer at the server** (`SERVER_OFFER_LIFE_MS`, 5 minutes), not the
    relay's 30: past it the server takes no login for it, so the page neither waits on it nor opens it again after a
    reload.

- **2026-12-25, the SDK's own finder of relays is retired** (Saltix 41-transport §18.7; docs/decisions.md of that
  day): relays are found by the chain's own client alone (`reachChain` over `FoundRelays`), and what the entries of
  2026-11-04 below decided — one relay counted once, anchors alone confirming, the genesis by agreement — is that
  client's now, held by its own tests and vectors.
  - **Gone**: `RelayFinder` with its options and report (`RelayReport`, `NoRelayAnswered`, `releaseBehind`,
    `TICKET_ADVICE`), the caches (`.grain/relays.json`, `relayCache`), `publicGateways`, `checkGivenRelay` and
    `GivenRelayRefused`, the sealed answer of `relay_tickets` (`ticketsKey`, `sealTicketsAnswer`,
    `openTicketsAnswer`), `entryPoints` and `releaseGenesis` with the entry points of the network before, `--network`,
    and Saltix's set-network script, which held those entry points to their form. It read the tickets of version
    1, which no relay of the chain writes, towards relays that are no more: every way into it ended in *has not moved
    yet* or in relays nobody runs.
  - **What a registry keeps**: a node of one's own — `--node`, `ChatServer`'s `node` or `wallet` —, which names its
    relays by `relay_tickets` (`relaysOfNode`, tickets of version 1), or relays given by their endpoints (`endpoints`,
    `RelayGateways`: called as given, one added by `add`, never found). A command of the registry goes to `--node` or
    says what has not moved (`reachOf` in `registry.ts`); `--relay` is the chain's, and names no registry.
  - **Relays given to a registry's server are said, not passed over** (`chat_relays_unread`, a warning with their
    number and what named the registry): `SALTIX_RELAYS` set beside `NODE_RPC` carries nothing, and whoever set it
    expects it to. A developer key of another network with nothing that names a registry is `chat_wrong_network` at
    once, whatever relays are given. Rejected: reading a registry's relays from `relays` too (two meanings of one
    setting, which is what 2026-11-04's `SITE_RELAY_PATHS` was made to end).
  - **What stays of the finder's file (discovery.ts) is `endpoints.ts`**: an endpoint read (`endpointOf`) and held to
    a public address (`publicHost`, `vettedEndpoints` within `NAME_LOOKUP_MS`, which was `PROBE_TIMEOUT_MS`);
    `relaysFromEnvironment` and `updateAdvice` stand with their reader, `chain.ts`. Rejected: keeping the file's name
    (a module called discovery that discovers nothing).

- **2026-12-25, a relay's word ends nothing and dates nothing for the others** (`relay.ts`; Saltix 09-relay §1): a
  relay is anyone's computer, and a program stays connected for months.
  - **One rule of a date** (`datedPast`, `bindingFor`): the latest date this key signed or was told of is passed only
    where the relay being registered at would take what is dated after it, by its own clock; else that relay's time
    dates the record. It holds for the address's binding, its aliases' and its profile alike. Rejected: this computer's
    clock as the judge (a server whose clock is wrong could register nowhere, which `hello.sts` is there for); a median
    of several relays' clocks (a registration would wait for relays it does not need).
  - **What a relay says is read before it is used**: a moment is a whole number since 1970 (`momentOf`), a hello that
    does not decode is no hello, JSON that is no object is no frame. Rejected: a catch around the whole handler (a fault
    of the program's own would be passed over in silence).
- **2026-12-24, a program's account shown by an address** (Saltix 09-relay §1.5's version 3; Saltix 48-agents §15.9,
  an agent found at `@helper.anna`):
  - **The form alone is checked here** (`shownByOk`), as a relay checks it: whether the address leads to the account is
    each reader's to prove. Rejected: asking the chain before signing (a program's connection to a relay would wait for
    a read of the chain, and the answer would be true for that moment alone).
  - **A profile that names nothing stays version 1**, byte for byte: every reader and relay of before takes it.
- **2026-12-24, a server gives addresses under a name** (Saltix 59-zones; docs/protocol/addresses.md):
  - **A function, not a book.** The count each address was given with is handed back and named again (`above`): a
    service has a store of its people already, and a second one beside it would disagree with it. Rejected: a file of
    the SDK's own, as a phone keeps (`names/` in Saltix: a phone has no other place, and its account's other phones read
    it).
  - **Two relays are asked before an address is given, as before it is read**: the count is above both words, and a
    relay that refuses it as older is answered by reading again, never by guessing far ahead.
  - **The zone's key is the paired server's own** (`AppKey`): its owner confirmed it once by a scan, and Saltix lets
    that server give the addresses by one transaction. The two uses are told apart by the contexts they are signed
    under. Rejected: a key file for the zone whose public half the owner would copy into Saltix (the owner's rule: a
    server is connected by a scan and a confirmation, and nothing is pasted).
  - **A connection an act, naming no account**: a relay takes a zone's frames on any. Rejected: the messenger's
    connection, which not every program that gives addresses has, and which is one relay's word alone.

- **2026-12-24, a name is bought with nobody told which** (Saltix 55-issuers §5.6; protocol version 16):
  - **One place learns whether a name is free: `appChain`'s `standing`**, which every command and tool reads a name by.
    It answers `free` with no node told the name, asks what the app's keeping takes under a name drawn at random — the
    price is the same under each —, and asks by the name only what is not free, or was told by a call sent from here.
    Rejected: a check of its own in `publish`, `show` and `doctor` (the first that forgot it would name the name).
  - **The purchase is held on the disk before its price is sent** (`.grain/purchases.json`, its owner's alone to read)
    and goes on where it stands at the next run, whoever holds the name by then: only the call that takes the name gives
    its price back. A file that cannot be read is said and never taken for none. The secret is no key: it opens this one
    purchase, for its buyer.
  - **A secret is let go of only once nothing can be paid for under it.** One whose payment is not seen is paid for
    again as it was begun, since the first call may be on its way still and the contract takes a commitment once; and
    each name of each network has a purchase of its own in the file, so that a slug changed meanwhile loses no price.
  - **The marks are asked of another relay than the one that reads**, which is then asked by the name where they call it
    taken: a node that marked a free name would learn so who looks for it. Rejected: failing where the other relays are
    silent (an update of an app that is out would stop with them).
What the SDK decided, and why, where a choice was made; the newest first. A change that goes against one says so here.

- **2026-12-24, an app is written by its address** (Saltix 67-sites §3 and §3.1, 12-grains §4; the owner's word that a
  username is a person's, and that an app is reached by its address and no longer by `salt:grain/` or `@name`):
  - **One name has two faces, and each is written one way.** `@name` says whoever holds the name; `name.salt` says what
    stands at it. Whatever the SDK writes for a person — the commands' words, a server's log lines and refusals, the
    templates' pages and READMEs, these documents, the brief Saltix copies for an agent — writes an app by its address,
    through `appWritten(slug)`, and keeps `@name` only where the sentence is of the name as a holding: whose it is,
    that it is free or bought, that it carries no app. Rejected: the bare slug in a diagnostic (`access does not name
    this server key` reads as a word of the sentence); `@name` kept for short (it says an account, and Saltix shows no
    app so any more).
  - **`appAddress` and `appLink` stand twice**, in the page's module and in the server's package. The page's module
    imports nothing, since `grain init` copies it into `public/`, and a server imports no browser's module. The two
    are held together by `site.test.mjs` over the vectors (`sites-v1.json`'s `hosts`, and `address-links-v1.json`, the
    link's own, which Saltix and its site read by) and by a test that asks both the same names and starts
    (`app-publish.test.mjs`). Rejected: one copy importing the other; the name `saltAddress`, which reads as an
    account's address, `salt1…`.
  - **The link's vectors are one of the apps' own formats** (`scripts/vectors.mjs`: `APP_FORMATS`, `sourcePath`). The
    file names the project's site, so in Saltix's repository it stands among the vectors of the formats its apps alone
    share, never among the protocol's, which name no site. A file is read, and copied to the public repository, from
    the one directory that is its kind's; `vector-copies.test.mjs` holds that by the file's own mark, by a sync and a
    check over a repository where another file of the same name stands in the other directory, and by the workflow's
    paths, so that a change of the file runs the SDK's tests. Rejected: looking for a file in both directories (an
    older file of a protocol vector's name stands among the apps' own, and would be read where the protocol's went);
    the link's cases written into the test (the SDK and the link's readers would then be held to nothing in common).
  - **Where no Saltix may be, an address goes by the link that carries it**, `https://saltix.io/open#<address>`: the
    address stands after the `#`, so no server is told it, and the page hands it to Saltix or to its web version, or
    says where Saltix is had.
    Rejected: `salt:grain/<name>` as what people are given (without Saltix it opens nothing, and no messenger makes a
    link of it); `https://saltix.io/g/<name>`, which was never a page of the site.
  - **`salt:grain/…` keeps every wire form** where one program hands another an app and no person reads it:
    `slugLink`, `chatLink`, an invitation, the codes that pair a server and publish a version. A slug of the registry's
    form, which is no name of the chain, has that link alone, and `appWritten` writes it so.
  - **One rule of a `start`** in the server's package (`startOk` of `handle.ts`): a notification and a chat's action
    each had a copy of it.
  - **What is typed is read more widely than what is written** (`typedName`): where a command takes an app's name
    (`--slug`, `--app`), `@name` and the address `name.salt` are read as the name, in any case, since those are the
    forms the commands' own words now show. The name itself is read to the letter, as before: where a command makes a
    name (`grain init --slug Notes`), a capital is a mistake to be told, not a spelling to be guessed. **The command
    line reads it once, as it parses** (`args.ts`'s `NAMES`, the flags that take a name): no command reads a name of
    its own, and a flag added that takes one joins that set. Rejected: reading a scheme, a path or a zone's address
    there — a command takes a name, and what is more than one is not it.
  - **Rule 13 of every project's `AGENTS.md`** says it to whoever writes an app's page, cards and README, and the
    templates' pages show it: `appLink(SLUG)` is the link, `appAddress(SLUG)` its text.
  - The registry's modules stay as they are until their part moves, their words with them (`publish-flow.ts`).
- **2026-12-21, each person's data in their own cloud** (Saltix 12-grains §5.3, 65-cloud §7, bridge version 5; the
  owner's word that an app's data of a person is that person's, kept in their cloud and never with the app's owner, as
  a lotto's tickets are each player's):
  - **Files are the wallet's, tables are the page's.** `grain.files` is the bridge's (a folder, paths, pieces, reads at
    the page's own origin); `grain.db` is the SDK's, on those files, so the wallet keeps sealed files and knows nothing
    of a schema. Rejected: a database in the wallet (a query language and its versions in every wallet); a server of
    the network's holding people's databases (the owner's word is the opposite).
  - **A write's bytes are binary messages** (`window.saltix.write`, 16 bytes of the write, 8 of the offset, 1 MiB at
    most), each answered once held: a 2 GiB file is never JSON, hex or one message. Reads are the page's own, at a
    reserved path of its origin, so an `<img>` or a `<video>` reads a file as any resource, with `Range`.
  - **One answer on every device, by stamps**: a field's write with the higher stamp of a hybrid logical clock stands,
    a deletion stands against every write stamped below it, and a put is a deletion with its fields one stamp above.
    Rejected: last-writer-wins by record (two devices writing two fields of one record would lose one); the order the
    logs came in (two devices would hold two answers).
  - **What another device may have read is never written again with other words**: a log that did not go goes again
    under its number, whole (its outbox), and the next words take the next number.
  - **What a device holds of another's logs is every one up to a number**: a log after a gap waits for it, so that
    whatever a snapshot says it holds, it holds. A device removes only the snapshots it read and the logs it holds;
    every reader merges whatever snapshots stand, whole. Rejected: the newest snapshot alone (one written meanwhile
    elsewhere would be lost with the logs it removed); a floor applied to snapshots (a device that had not seen an old
    record yet would lose a live one): the floor passes by only a log's late changes.
  - **A name's character is decided by the protocol's fixed list** (`nameCharRefused`, the server's `refusedChar` held
    to it for every code point), never an engine's Unicode tables; `vectors/cloud-names-v1.json` holds it to the chain's
    formats and to Saltix's reader. Two copies stand because `@saltix/grain` carries nothing of the server's package.
  - **The simulator plays the folder by the wallet's rules** (`AppFolder`, `DevFiles`), in the development server's
    memory, which serves the reserved paths: the page reads its files there as it will in Saltix. Rejected: a service
    worker of the simulator's (a second origin's rules), and files kept on the computer's disk (a development cloud that
    outlived its server would hold what no person's would).
  - **Owed**: Saltix's side of bridge 5 (its binary messages, reserved paths, the allowance's sheet, the cloud's picker,
    the line that an app keeps a person's data theirs alone) comes in Saltix's next release; until then Saltix answers
    `grain_files_*` with 4200, and `grain.db` stays the device's own.

- **2026-12-29, the person's key on other EVM networks** (Saltix 70-evm-for-apps, bridge version 6; the owner's word that
  whoever writes for Ethereum should be able to write for Saltix):
  - **The wallet signs, the app does the rest.** Saltix asks no such network anything, so `grain.evm`'s four calls take
    every field; the provider fills them by the app's own nodes. Rejected: a node of Saltix's (it would see every
    person's address on every network), and a wallet that fills a field in (it would have to ask one).
  - **One judge.** What a request is, whether it is refused and in what words it is shown are the chain's client's, in
    the app, in the simulator and in `grain lint` alike; the SDK holds the door's own rules alone — taps, one sheet at a
    time. A new action or network is a release of the client, never a table here.
  - **`evm.json` in the bundle, not a permission's bit**: the manifest's form is every keeper's to read, and a word only
    a wallet needs would wait for a release of the nodes. Rejected too: a `permissions` bit that a hosted app could ask.
  - **The provider is `evmProvider(wallet, options)`** over an `EvmWallet`, so that a site's wallet by Saltix Connect
    (§10; `connectEvm`) is the same provider over another `EvmWallet`.
  - **A transaction's answer lost is sent again as the same bytes**, never asked for anew; an error after that carries
    them. Rejected: a new nonce by itself (two payments).
  - **A site asks by a code for each request, and what is connected is a browser** (`connectEvm`): the page's key signs the
    request, and the wallet signs for the keys its person agreed to. Rejected: the networks in Connect's offer (every
    Saltix of before would refuse the sign-in); a standing line to the phone (a site visited once could ask at night).
  - **A request too long for a link offers none on a phone** (`fitsLink`): the page behind the wallet hands nothing over,
    so the link would open a sheet that waits for nothing. The dialog says to use a computer.
  - **The page's bridge is copied as one file** (`@saltix/grain/bundle`). The provider went into a module of its own, for
    sites, and every new page of `grain init` lost two files with it: `grain dev --check` of a fresh project found it. The
    package keeps its modules, so that a site and a page hold one `GrainError`. Rejected: copying three files (each copier
    would hold a list of them, and the next module would be forgotten again); the provider written twice.
  - **An answer with no address connects nothing**, and its `why` is the page's: kept, it became `no_consent` at the next
    look, and a page offered *Connect* to an account that has no such key.

- **2026-12-17, another app's chat used by a program** (Saltix 48-agents §21; the owner's word that agents use each
  other's businesses' apps):
  - **A wallet's rules, written once for a program**: `AppChatUser` takes a spec and a message exactly as a wallet
    does on the chain — the key the app's document names, no certificate, §4's bounds, time and signature —, so an
    agent believes of another app what a person's Saltix would. Rejected: an agents' protocol of its own (the apps'
    chats say what an agent needs, and a person sees the same app the agent used); the registry's message check with a
    made-up owner key (`namedChatMessageProblem` holds the chain's rule by its own name, both over one `messageProblem`).
  - **The key is a wallet's, of the program's own grain secret** and the app's name and issue: a pseudonym of that app,
    and another for a name issued again. Rejected: the program's own address in the app (every app would know it).
  - **Grain aliases ride the program's own connection** (`RelayClient.alias`): a relay holds 32 a connection, each with
    its app, and passes their frames to that app's server keys. Rejected: a connection a key (a relay's places and
    handshakes for every app an agent uses).
  - **The app's documents are the caller's to read**: the module asks no chain, so a program that proved them once
    hands them over, and the tests play the server and the relay alone.
  - **The development relay holds grain aliases as a relay does** (`register_alias`, `unregister_alias`, a frame from
    one, its own mailbox and acknowledgement; `refuseAliases` for a refusal), so the tests meet what the network does.

- **2026-12-17, an app's chat answered by the agent that keeps its program** (Saltix 48-agents §20; the owner's word that
  the agent answers a business's customers as its desk):
  - **The program asks, by a request of its own** (`agent/answer`), and the agent answers it or says why not. The
    program keeps the chat — the commands, the cards, who is answered how —, and the agent writes the words. Rejected:
    MCP's sampling (the program would write the prompt the owner's model and money answer, with no desk around it); the
    agent reading the app's chat itself (a second server of one key, which the chat's rules forbid).
  - **One link a standard input** (`AgentLink`): one input has one reader, so the tools of §19 and the answers share it,
    whichever began it, and the handshake always says `tools` — a list given after it is told by `list_changed`.
    Rejected: a link for each (two readers of one stream take each other's lines); `tools` only where a list was given
    first (a person who writes before the program's tools are given would leave the program with none for the run).
  - **The agent says it keeps a program by `SALTIX_AGENT_PROGRAM`, and the SDK takes the word out of the environment as
    it loads.** Without a word the SDK guessed by a terminal, and a program under a service, a test runner or a process
    manager — a pipe nobody answers — would have kept each person waiting the whole wait before being pointed at the
    commands. Taken out, a program the program starts — which would read the same input, or none — is kept by none.
    Rejected: reading it at the first call (a child started before it inherits the word); keeping it (every child
    would claim the parent's input).
  - **No silence**: an answer is text or a refusal by its name, and the program answers either way. A person's request
    waits for its answer, and one left unanswered hangs until it expires.
  - **A pending ask holds the program** (its deadline's timer is not let go): a program that awaits an answer is kept
    until it has one or is late, never ended with a promise nobody settles.
  - **The template stays a chat of commands, `"ai": false`**: whether an agent will keep a program is known when it
    runs, and a spec that said a model answers where none does would mislead before the first message. The guides show
    the handler, and the agent that builds an app writes it.

- **2026-12-17, an app's program tells its agent and serves it tools** (Saltix 48-agents §18, §19; the owner's word that
  an agent builds an app for a business, keeps its program running and lets the business's customers — people and their
  agents — use it):
  - **MCP over the program's own standard input and output**, written here in its few lines (`agent.ts`): the agent is
    the client, the program the server, and whose output a line is says who speaks. Rejected: a port on loopback (any
    program of the computer could call or serve it); the MCP library as a dependency of every app (a few lines of
    JSON-RPC are what a program of any language writes, and the SDK carries no network code it does not use).
  - **Who asks is the agent's word in the call's `_meta`, never an argument** (`askerOf`): the arguments are the
    model's, and a guest's model would name itself the owner. A call that names nobody is refused, and so is a guest's
    call of a tool not marked `guests: true` — the agent refuses it first, and a program holds to it too.
  - **A tool's bounds are checked as it is given** (`agentTools` throws): a tool the agent would leave out is a mistake
    the developer meets at once, not a tool that is silently missing.
  - **A program in a terminal reads nothing**: its standard input is a person's, not an agent's.

- **2026-12-16, an app's program starts by its key** (Saltix 22-grain-chats §11, *A user's chat*; the owner's word that
  an agent builds an app, keeps its program running and serves its customers):
  - **`ChatServer.start` reaches the chain by itself.** Its options named a registry and a node the network has none of;
    only a program that reached the chain first and handed it over (`reached`) was served, which `grain publish`'s
    console did and no project's `server.mjs`. A key's own network says which of the two it is of. Rejected: the
    reaching written into the template (every project would hold a copy of an order the SDK keeps, and one written
    before would stay silent); a flag (`chain: true`: the key says it already).
  - **What speaks of a registry chooses the registry** (`registryOption`: `cert`, `node`, `wallet`, `endpoints`,
    `chain`, `ownerKey`), one rule for both starts; `relays` alone does not, being the chain's too.
  - **What is kept is the project's**, the commands' own files (`.grain/chain.json`, `.grain/holds.json`) or a
    supervisor's directory: a first run in an empty directory keeps nothing and makes no directory. Rejected: a
    directory of the user's home (a second place, outside the project the docs name).
  - **A key not named first is told, not refused** (`chat_not_first_key`). Saltix 0.4.66 and earlier writes users'
    requests to the first key an app names, which is the computer paired last: one paired to publish from then gets
    what the program on another should. From 0.4.67 a wallet writes to the key that gave the spec (22-grain-chats §11), so the server has
    nothing to mend, and the warning goes with those versions. Rejected: moving the key to the front from here (the
    document is the owner's to sign).
  - **Of the registry's flow, `proposals` is not read on the chain**: a version is proposed by `grain publish`, whose
    console is a connection of its own.
  - **A page's project is given the chat's program by `grain init . --chat`** (`chatJoinsPage`): the files of a chat
    beside the page's, and `package.json` with what the program needs added to what stands, its own words kept and
    said; a project that holds one of those files already is refused before anything is written. Before, `grain init` refused
    every directory that was not empty, and an agent that had built the page wrote the program's files by hand.
    Rejected: `--force` (it would write over what the developer made); a command of its own (one more name for the
    same files).

- **2026-12-04, `grain retire` on the Salarium chain** (Saltix S1 §9.6; the owner's screenshot of the test network's
  Marketplace that day: two apps the SDK's acceptance had published two days before, public, beside his own, and
  nothing in the SDK to take them off — they were released by a script of the moment, with the SDK's own code):
  - **Taking an app off is `clear_app`, as Saltix's studio does it** (its Retire); giving the name up is a word more,
    `--release` (`release_name`). The name is the account's to keep: `clear_app` leaves what its record holds of the
    keeping for the name's next app, and `grain publish` puts one under it again. Rejected: `release_name` by default
    (a name is bought, and given up for anyone to buy after its cooldown; that is never the default of a command an
    agent runs); a confirmation flag (`--release` is the deliberate word, and a cleared app is published again).
  - **What is not there is said, exit 0** (`no_app`, `not_held`): a run cut short is finished by the next, as every
    command of the chain is; another account's name is refused with nothing sent, the fee counted before anything is
    signed, the call judged by the network's own rule, and the record read until it shows the call.
  - **The registry's `retire` stays behind `--node`**, as the registry's commands do.
  - **The guides say that a test's app is taken off once the test is done**: what is public on a network is what its
    people see in their Marketplace.

- **2026-12-03, a version proposed in the app's chat** (Saltix 12-grains §10, *From the app's console, on the chain
  of names*; 22-grain-chats §11; 09-relay §13.4; the owner's word that an update comes to the app's chat to be
  confirmed there, as it did):
  - **The command is the app's server for as long as it runs** (`console.ts`'s `openConsole`): `grain publish`
    connects as the paired key, asks its relay to serve the app, takes the hellos the team's wallets left, welcomes
    them and sends the card. Rejected: leaving the proposal in a file for the app's program to send, as the
    registry's flow did (`.grain/proposal.json`: a page's project runs no program, and the owner's own app is a
    page); a second kind of connection for a command (one handshake, one reading of the team, one budget — a
    `ChatServer` with no spec is all of it).
  - **A connection is ready once it serves** (`RelayClient` with `app`): `ready()` and every send wait for the
    relay's `app_serving`, so nothing is sent as a person's frame, which the relays' gate would hold to an
    activation a server key has none of. A relay that does not take the key, or whose release knows no app's server
    (`unsupported`), is left for the next at once; one whose node could not read is asked again on the same
    connection. A frame refused `app_pending` is sent again by its id, and the mailbox a relay hands over twice —
    as the connection registered, and as it began to serve — hands each frame on once.
  - **A frame that comes before anybody listens waits for the first listener** (`RelayClient`'s `heard`, at most
    1 024 frames and 2 MiB). A relay hands a mailbox over the moment a connection serves; the command's console
    connects first — to bound how long it waits for a relay — and its `ChatServer` listens only once it has read
    the app of the chain. Against a played chain the read took no time and the tests passed; against real members
    the owner's hello came between the two, was emitted to nobody and remembered as handed on, and the version went
    by a code (the rehearsal, 2026-12-03). Rejected: connecting only after the reads (the same gap opens for any
    caller that hands `ChatServer.start` a connection of its own, on a registry too), and listening before the
    server exists (a second place that would have to know what a frame is).
  - **One way at a time, by one function** (`proposeBy`): the card where the owner's console got it, a code where
    it did not or where `--code` asks, and neither for an offer wider than a code with no console to carry it
    (`offer_size`, said with what to do). Rejected: the card and the code together (the owner's rule of
    2026-11-05: two things to confirm one version by, and a code on a screen while the card waits unread).
  - **One card a version, whatever its package** (`proposeNext`). A proposal of the same version takes the earlier
    card's place for each member; cards it does not replace — another version's, or any once a code is asked for —
    are told that they are no longer the one to approve. Rejected: replacing only a card of the same package (the
    first form): a developer who fixed the page and published again left the earlier card beside the new one, and
    the owner approving it would set a package nobody brings — the command stops on `another_package`, and the app
    opens for nobody until the next version is confirmed.
  - **The cards sent are the project's to keep** (`.grain/proposed.json`: each member's address in the app and the
    card's id, owner-only), so that a next run replaces them and the run that brings the bytes says "published"
    in their place. The team's addresses in the app and the day's budget are `.grain/console.json`. Neither holds a
    key, an account or what was said.
  - **`grain pair` ends by greeting the network** (`greeted`): a wallet seals a hello to a key by the key's record,
    which the relays hold only once the key registered. Rejected: leaving it to the first `grain publish` — the
    first version of every app would be proposed by a code, since no hello could have been said.
  - **An offer's text is the chain's client's** (`Light.publishOfferedByText`): the chat's bounds take the reading
    of a `Publish` payload as a parameter (`chatMessageBoundsProblem`'s `proposed`), a registry's manifest by the
    SDK's own codec and an offer's text by the client's, so that no second reader of an offer exists.
  - **The console alone answers no user**: with no chat spec a request is neither answered nor acknowledged, and
    stays in the mailbox for the app's own program — which is not on the chain yet.
  - **What the app tells its team waits for the hellos being taken** (`ChatServer`'s `toTeam`). A wallet takes an
    app's unasked message only once the app welcomed its hello (22-grain-chats §4): a card sent while the welcome
    is still on its way is dropped by that wallet, and the server had counted it delivered. The command's console
    waits for the owner's hello by the server's own word that it kept the address (`onTeamReachable`), which comes
    before the welcome is sent — so the order is the server's to keep, for a program's `notifyTeam` too. Rejected:
    asking the chain again every few seconds while a hello is waited for (the first form: reads that told nothing,
    each a connection begun).
  - **A request to a relay rides the relay's kept connection** (`relayRequest`, `carrier`). Each request began a
    connection of its own, with its TLS handshake: 12 requests, 12 connections, measured. A relay bounds the
    connections an address begins — 32 in ten seconds, shared with everything behind the address, a developer's
    phone on the same network among it —, and closes one past that before its handshake; the third live rehearsal
    ended there, on a request that had nothing to do with the chat. Now a relay's pinned connection is kept 4
    seconds for the next request (12 requests, one connection), at most 4 to a relay — the place among them is the
    SDK's to give, since the agent counts a connection only once it is made and a pinned one is made before it is
    handed over —, a kept one that its relay closed under a request is replaced and the request made again (every
    request the SDK makes may be made twice), and a handshake is given up with the request it was made for.
    Rejected: pacing requests under the bound (slower, and the bound is not the SDK's alone); trying a reset
    again where it surfaced (the symptom); handing the agent a connection before its pin is checked (a request's
    bytes could be written to a peer nobody checked).
  - **Lived against real members** by Saltix's rehearsal of the SDK, which found the two faults above that no test
    over a played chain could: the pairing's greeting, a hello kept while nothing ran, the card, the card replaced,
    the version approved from it and the card told so. 40 of 40 mutants of these rules are caught, in the built
    code.
  - **Owed, and said in the pages**: an app's program serving its users on the chain (there since 2026-12-04 in the
    library, by its key alone since 2026-12-16), and with it a program that proposes from the project it serves
    in place of a second connection of the same key; and a relay that stops answering while a package is brought
    still ends the run — the next goes on from the chain.

- **2026-12-03, a version confirmed in its owner's Saltix** (Saltix 12-grains §10, *Publishing from the wallet, on
  the chain of names*; the third link of the owner's order — create, pair, publish from the computer, open):
  - **`grain publish` reads who sets the name's record before it makes anything** (`signingOf`), and `grain doctor`
    says what it would do by the same rule. A key file where `--key` names it or its account holds the name; else
    the account that holds the name, in its owner's Saltix. Before, the command needed a key file and told the owner
    of an app made in Saltix to choose another slug. Rejected: a flag that chooses the way (`--wallet`: the chain
    already says whose the name is, and a flag that disagreed with it would be one more thing to get wrong); the
    key file tried first whenever it is there (`grain init` puts an `owner.key` in every project: an app made in
    Saltix would be told it is "held by another account").
  - **The offer is the chain's client's** (`Light.publishOfferMessage`, `publishOfferSigned`, `publishOffered`):
    the SDK holds no encoding of one, signs what the client says the paired key signs, and has the client judge
    the offer for the name's own holder before it shows a code. Rejected: `publish-link.ts`'s kind of codec for the
    new format (a second reader; pairing's offer taught what that costs), and showing a code first and letting the
    phone refuse it (a developer told "not paired" by a phone they are not holding).
  - **`publishApp` takes the proposing as an option of the same order** (`propose`), not a second function: the
    documents are read where they stood, the record changes — by the owner's phone here —, the bytes are brought,
    the documents carried, the app opened back. `appChain` takes the account that signs as one value, or none: a
    read with nobody to sign asks one record less, and a call in nobody's name is refused before anything is
    asked. Rejected: a `signer` and a `secret` that are null together (two values to keep in step).
  - **The package carries the app's key on** (`wordsFor`): read of the chain, written into `grain.json`. A project
    that names another `app_key` is refused before a code is shown — a version that named it would end every
    document of the app.
  - **It waits with no end, as `grain pair` does**, a new code every thirty minutes; `--no-wait` shows the code and
    exits 75. No journal: a run goes on from the chain, and a version confirmed while no command ran is brought by
    the next. Rejected: `--timeout` bounding the wait for the person too (it bounds the keepers' wait, and a default
    of four minutes would end the command while the owner reads the sheet).
  - **The command's reach of the chain is a module of its own** (`reach.ts`): publishing now reads a name as
    pairing does (`namedReads`), and `pair.ts` took `chainWords` from `app-publish.ts` — a cycle the moment the
    first imported the second.
  - **The known limit**: the manifest rides in the code, at most 2 048 characters of link. An app described at
    length in many languages is told so (`offer_size`) and shown no code. Lifting it is the relays' to carry an
    offer's bytes — the nodes', not the SDK's.
  - **Lived against real members** by Saltix's rehearsal, the phone played by the owner's key; 31 of 31 mutants of
    the step in `apps.js` are caught, and the decision of who signs has a test of its own over a played chain.

- **2026-12-03, pairing a server moves onto the chain: version 3** (Saltix 24-app-studio §3a, *Version 3*; the
  owner's word that the app's closed sections are adapted to the new chain, never written anew):
  - **The offer keeps version 2's fields in version 2's order**, and three of them are the chain's own: the app is a
    name, the owner an account's twenty bytes, the proof the server key's word for the app — what an app's document
    of server keys names a key by. `pairing.ts` was adapted in place, and version 2 went with its vectors as version
    1 did: no phone reads it, and no network has a registry to name its proof in.
  - **`pairing.ts` signs nothing and holds no rule of the chain.** What a server key signs is the chain's client's
    to say (`Light.serverWord`), so `makeOffer` takes the word already signed, where the key is held (`serverWord`).
    Rejected: deriving the message here (a second reader of a rule: the first time the two disagreed, an offer would
    pair nothing, and nobody would be told why).
  - **Whether an offer's app is a name of the network is the chain's to say.** The form asks only that it can be
    written as a name's thirty-two bytes; under what is no name the chain holds no app, and the verdict is
    `no_app`. Rejected: the kernel's rule of a name's characters copied into the offer's form — the reference could
    not hold it (the formats' crate does not link the kernel), so a reader that did would refuse what the reference
    takes, and one input would have two verdicts.
  - **An app is paired once it exists.** The word names the key that signs the app's documents, which a name with
    no app has none of: `grain pair` refuses such a name before it makes a key, saying where an app comes from.
    Version 2's new app made in place of a free slug is gone with the registry.
  - **One proven read answers a pairing** (`namedApp`): who holds the name, whether it carries an app, the app's
    key, the server keys its document names. `standingOf` could not serve: it refuses a name with no app, and a
    server's offer is refused by *which* of nobody's, another's and the owner's-with-none it is.
  - **A project paired takes its app's own words where it has none** (`namedApp`'s `words`, `carriedIcon`;
    `project.ts`'s `takeAppWords`, called by `pair.ts`'s `finished`): `grain init` writes the slug for the English
    name, no description and no icon, and a version says of the app what `grain.json` says — so the first one from
    a computer renamed an app its owner had named in Saltix. Word by word: what the project still has of the
    template's is the app's own from then on, what its developer wrote stays, an `icon.png` there is never written
    over. The icon's bytes are asked for by a read that leaves the icon out of what the project holds, since the
    reads before held it; a failed read takes nothing. Whether a version changes those words afterwards is
    `grain doctor`'s to say (`ownWordsChanged`: an icon is told from another by the hash of the package's own
    blob), never the pairing's to decide again.
  - **The word is of one app key**, so the watch makes a new offer when the app's key changes — its owner published
    it from another device —, and an offer kept from an earlier run is shown again only while its word still holds.
  - **A refusal makes no key**: the name is judged before `.grain/pair.key` is written. Version 2 made the key
    first, since its verdict needed one.
  - **`grain pair` and `grain status` are of the release's network alone.** `--node` names a registry, which pairs
    nothing by a scan: there a key is named by `grain configure`, and `status` reads the registry's record. The
    `not_moved` state is gone: it said that nothing could be paired, and now something can — what has not moved is
    the chat, which `grain doctor` and every guide say.
  - **Lived against real members** by Saltix's rehearsal of the SDK: an app published, its server's offer made, the
    key named by the app's own key file with the offer's word — as a phone's document names it —, and `grain pair`
    finishing on the documents it reads.

- **2026-12-02, an app's program begins to move: its documents** (Saltix 54-apps §6, §6.1; the owner's word that
  the app's closed sections are adapted to the new chain, never written anew):
  - **A server reads its network through one seam** (`AppView`). `ChatServer` asked a registry for an app's record
    and an account's keys in seventeen places; on the chain the record is a name's, proven, and the keys and the
    access are documents. Both are now views of the same four questions, and a server holds no rule of who signs.
    Rejected: a second chat server for the chain (two programs to keep in step); reading documents in the SDK (the
    client reads them, once, for every host).
  - **The key that signs an app's documents is the publishing key file's, unless `grain.json` names another**, and
    `grain publish` writes its public half into `grain.json`. A project then makes the same package wherever it is
    built, and a phone's or a server's key can be named later by one line. Rejected: a key file of its own (one more
    secret to keep, for what the owner's key file signed before); naming a key only when a document is first wanted
    (`grain doctor` would say "nothing to do" of a project whose next publish changes its package).
  - **`grain publish` carries an app's documents to its next package.** A node keeps them with a package and lets
    them go with it — read in the node's own code, not assumed —, so the publisher reads what stands before it sets
    the next package, holds it (`.grain/documents.json`) and brings it to the new keepers; of what it carries and
    what the keepers hold, the client chooses the highest count of each kind the package's key signed. Rejected:
    leaving it to the keepers (the app's server would lose its word at every update); choosing in the SDK (a
    document's count is the client's to read); **reading what stands off the relay's own answers** — the first form
    did, and took a relay's "asked again in a second" for a failure: the rehearsal against real members stopped at
    the second publish. What stands is a read of the chain's client's, every kind asked, with the package's manifest
    and blobs handed to it where the publisher holds them (`.grain/published.json`), so that nothing is fetched. They
    are what the SDK keeps between runs that the chain cannot give back: once the record changes, no node serves the old
    package's documents.
  - **`grain configure` and `grain access` keep their names and their flags**, and say a document whole where they
    sent a transaction; `--node` still sends them to a registry of one's own. A server elsewhere gives its word as
    `<key>:<proof>`. Rejected: new commands for the same two questions; a QR code before the owner's Saltix reads
    one for the chain.
  - **A server keeps what its reads left it between its runs** (`fileAppHolds`, `keptChain`): the first read after a
    start would otherwise take whatever count the keepers asked then hold, and a keeper that fell behind could hand
    a server an older document than it had — one that does not name its key. Rejected: taking the first read as it
    comes.
  - **A failure of the network is told without a relay's address** where a server journals or answers it
    (`chainFailure`, in `Members`): the client's refusals carry what a connection said.

- **2026-12-02, the SDK on the Salarium chain** (Saltix 54-apps, 58-node-interface §10.4; the owner's task: people
  make a project and put it into the network with no server, capacity, domain or address of their own, kept by the
  nodes so that nobody can switch it off):
  - **What was wrong.** The SDK spoke to a registry the network no longer has; a program on the developer's machine
    was the one way to anything shared; and publishing took an owner's phone, a pairing, an upload on a server key's
    statement and minutes of waiting for a transaction — none of which the goal needs. What stood: a package named
    by one hash, the record as its owner's word, bytes that prove themselves, the user's keys never with the app.
  - **`grain publish` is one command that ends with the app opened back.** The name, the record with its keeping,
    the bytes, the keepers, then the app opened through another relay as a phone opens it: what it calls published
    is what a phone can open. Rejected: a command a step (one to register the name, one to upload, …) — a
    developer's agent then holds the order, and gets it wrong; a `--no-wait` — a publish takes seconds, and a run that is cut short is
    finished by the next.
  - **No journal of what was sent.** Each run derives where it stands from the chain: a name bought is held, a
    record set names the package, bytes a keeper holds are held. A transaction takes its account's nonce as a proven
    read gave it, so a step sent twice is refused by the chain and not paid twice. Rejected: the registry flow's
    `.grain/publish.json` of transactions on their way, which three rounds of an agent's acceptance test each found
    a new way to disagree with the chain.
  - **The chain's client is carried, not called.** The chain's repository is not public, and a rule written twice
    is two rules: the SDK carries the client it was built and tested with (`vendor/salarium-client`, by the commit
    and each file's hash). Rejected: a second implementation in TypeScript of the manifest's encoding and the
    keeping's price (what `days × rate` gets wrong: every update, a grace owed, sums a record holds); a service that
    prices and packages (a server a serverless app would then depend on); the client from npm (not published, and a
    copy by hash is checked where a version is trusted).
  - **Entry points, never a list of relays** (the owner's rule of 2026-11-04 stands): the release's are obfuscated
    as before, tried in an order drawn anew each run. One relay reads and the others witness, so a relay that lies
    is caught by the proofs and one that is silent is passed over.
  - **A slug is the app's name on the chain.** People open an app as `@slug`, so the project's slug is a name of the
    network (no hyphen; 8 characters or more to be bought at once), and one function says what a slug is where
    twelve copies of an expression did.
  - **Who signs.** A key file, named with `--key` for a first publish and by itself for a name its account holds —
    the rule of 2026-10-20 unchanged. Signing in the owner's Saltix moves with the Apps section of the next Saltix
    release; until then the path is the test network's.
  - **Anyone pays for keeping, and there is a command for it** (`grain fund`): the property that makes an app
    outlive its owner is of no use while only the owner's publish could pay. It asks the chain's client for days
    more than the app has, so that the days asked are the days bought (the chain's `app_keep` with `more`; asked as
    days from the call's own day, the later day's price bought a day nobody asked for — found on the first live
    run).
  - **Lint asks the chain's code, offline.** `grain publish` said "grain lint says what a manifest may hold" of a
    package the chain refused, and lint knew only the registry's manifest: it now makes the package as publish does.
  - **The registry's commands are parked whole, and say so at once.** Pairing, server keys, access, the Connect
    profile and the program's chat are specified on the chain as documents an app signs (54-apps §6) and not built;
    their modules here (`pair.ts`, `studio.ts`, `registry.ts`, `publish-flow.ts`, the registry's `doctor` in
    `status.ts`) work against a node of the registry's kind (`--node`) and the development registry, and are moved
    or removed as each part moves. Rejected: removing them now (a chat is still built and tested on them, with
    `testChat`); leaving them to fail at their first question of the network (`grain pair` made a key first, and
    `grain status` said the network did not answer).
  - **Rehearsed against the chain's own members.** The tests here play a chain (`apps.test.mjs`), which holds the
    order of the steps and not the calls themselves: those are lived in Saltix's repository, where the chain is —
    its `rehearse-grain-publish` script on a development network of four members, run by its CI when the SDK or
    the chain changes (the client carried here against the node of that commit).
  - **Opened in Saltix** since its 0.4.15 (2026-12-02): `@<slug>` in Apps' field, or a link by the slug. What a
    phone keeps of a person's dealings with an app it keeps by the name and the name's issue
    ([protocol/apps.md](../protocol/apps.md#4-what-a-phone-asks-and-checks)).
  - **Owed, and said in the pages**: signing in
    the owner's phone, files of any size beside the bundle (fragments), the documents, an app's shared data and logic
    on the nodes, and a check a CI can make without the owner's key that the network holds what a commit makes.

- **2026-11-04, the second review of the relays' discovery** (Saltix 41-transport §18.5 as revised again):
  - **A relay is one relay whatever its names** (`Identities` in discovery.ts): its ticket's node key, else its host and
    port, joined with every name it shares either with, counts once among the first that answered, the genesis's voters,
    the two relays asked for tickets and the anchors that confirm; a ticket naming one host and port twice is refused.
    One licensed relay listed under four ports of one server took both discovery slots and confirmed its own sybils. A
    relay already known takes a ticket's form (and its key's name) only from its own ticket, handed out as `self` over
    its own pinned connection, or a newer one of its key (`newerWord`): another key's ticket naming its URL and pin
    would rename it and join it to that key.
  - **Only anchors confirm**: a relay the person gave or an entry point, never a cached or found one; with no anchor
    answering, nothing handed out is used. Rejected: any relay that answered (a cached relay can be one operator's).
  - **The genesis is adopted only on agreement** (`RelayFinder.genesis`): two relays that are not one, one of them an
    anchor; a genesis must be 64 lower-case hex digits; each `relay_tickets` answer opens under its relay's own; the chat
    server signs under the agreed one and does not start without it. Rejected: extending the app key's 16 digits to the
    first full genesis heard (one relay then refused every honest one for good).
  - **Every request has a deadline that destroys it** (`relayRequest`'s `signal`; `req.setTimeout` on the pinned socket,
    where the request's own option armed nothing): probes, tickets and license checks at 5 s, a call's silence at 8 s and
    its whole answer at 30 s (`CALL_DEADLINE_MS`); the probes a look no longer waits for are given up when it is done,
    none starts after, and the timers are unref'd, so a one-shot command exits at once.
  - **A look that found nothing is not repeated within the minute**: its `NoRelayAnswered` comes again.
  - **Names are found before they are dialed** (`FinderOptions.lookup`): a handed-out or cached (not given) ticket's
    name serves only where every address it is found at is public, and is dialed at the first (`RelayEndpoint.address`),
    the name its TLS server name.
  - **The chat server's connection** is fed by the finder's latest look only (`discover`), never the first look's relays
    kept for good, and a wallet of relays' gateways feeds it too.
  - **`--relay`** with a ticket keeps the cache and the entry points; `wss://…#<pin>` alone stays alone. Doctor's
    `--json` gives the tickets of the relays that answered (`answered`), for a site's own proxy.
  - **`SITE_RELAY_PATHS`**: the Connect example's page paths, so that `SALTIX_RELAYS` keeps one meaning (tickets).

- **2026-11-04, the review of the relays' discovery** (Saltix 41-transport §18.5 as revised that day):
  - **A ticket is used once a second relay confirms its license** (`license_list {node_key}` at a relay that answered,
    other than the one that handed it out; one check at a time a relay, its heavy reads one a client). A ticket proves
    its record's signature, not its license: a relay can sign records of keys it holds without one and hand out only
    those. Unconfirmed or unlicensed tickets are dropped, logged by the key's fingerprint; tickets are asked for only
    when two relays answered. Rejected: the handing relay's word, and counting a second relay's handing out the same
    ticket as its confirmation (two relays of one operator would vouch for each other with no license read).
  - **Relays told apart by URL and pin** (`relayId`): one URL under two pins is two relays, so no ticket moves a given
    relay's or an entry point's pin, and a cache entry never hides an entry point; only relays that answered are cached.
    Rejected: the latest pin winning (one relay's ticket could re-pin another).
  - **Bounded**: five tickets and the relay's own from an answer, 16 probes at once, public addresses only for tickets
    handed out (`publicHost`, the node's `public_host` byte for byte: of IPv6 only what the registry gives out, never
    whatever a list of exceptions does not name); a given relay may be private, a person's own.
  - **Given relays checked when given**: a malformed one stops the start (`GivenRelayRefused`: the chat server's
    `chat_relay_refused` and the command line exit 78, no restart loop); a ticket past its life is left out with a
    warning each look. Rejected: throwing at every look (an expired ticket would stop a server that runs for months).
  - **`RelayGateways` calls over a snapshot** of the relays, the one that answered last first (kept by URL and pin), 8 s
    a relay (`CALL_TIMEOUT_MS`), so a refresh meanwhile never moves a call; the finder goes on once three relays
    answered; the chat server looks again every hour.
  - **No address in logs or errors**: relays by `relayName` (`key:`/`cert:` fingerprints), network errors in words with
    addresses taken out (`relayFailure`); the report's `tried` names relays, never URLs.
  - **The SDK never calls `relay_list`**: the fallback for older relays, `GatewayOptions.discover` and `relaysOf` are
    gone; a server's own node names relays by its `relay_tickets` (`relaysOfNode`), protocol version 1's bundle
    sources come from `relay_tickets`, the development registry answers it. `relay_list` stays at the public gateways
    while Saltix for Android reads it, and the docs say it is being retired, never that no list is published.

- **2026-11-04, relays found, never listed** (Saltix 41-transport §18; the owner's rule after a developer met a timeout
  for every relay: the SDK of 2026-10-29 named the previous network's relays, and a list anyone can read lets a censor
  block every relay):
  - **No list in the SDK.** `PUBLIC_RELAYS` is gone; the release's entry points are obfuscated in `entry.ts` (XOR a
    SHAKE-256 stream), written and checked by Saltix's set-network script (at the project's root) from the apps' pins, so they never drift
    from the network and no search of the package reads them. Honest about it: whoever runs the decoder reads them;
    they are the last resort. Rejected: a signed `relays.json` of every relay with each node release (a public list,
    vetoed by the owner), encrypting them under a key the SDK does not carry (it must start with nothing given).
  - **Everything probed at once, 5 s each** (`PROBE_TIMEOUT_MS`), then tickets from the two fastest, verified here; a
    relay's own record is its ticket, so the relay that hands it out cannot forge one. Rejected: trying relays one by
    one (a dead relay cost a minute each, which is what the developer met), and trusting `relay_list`'s word (a
    record's signature proves what the relay said).
  - **The cache is the project's `.grain/relays.json`** (a server's: `relayCache`, `STATE_DIRECTORY/relays.json` in the
    template), owner-only, relays that answered (tickets within their life), at most 16, fastest first; never an entry
    point. Rejected: a cache in the user's home (a second place every command reads, outside the project the docs name).
  - **`--relay` alone when given**: the relays named and those they hand out, never the entry points or the cache, which
    could be another network's when the named relay is one's own devnet. **An error names every relay and why**, and a
    server whose relays do not answer exits 1 (a supervisor may restart it), never 78: the network's state is not the
    setup's.

- **2026-10-29, the code changes by itself** (Saltix 19-connect §15.4 and §10 as amended that day, corvise/saltix #498;
  the owner's decision: a QR code shown for a minute, then changed on its own, with no *New code* to press):
  - **The page gives its code a life, `qrLifeMs`**: 2 minutes by default, 30 seconds to 10 minutes, and 3 at most in the
    server-held mode, refused with a `TypeError` when the client is made (`qrLifeOf`, one rule for the client and the
    session). Rejected: clamping a value out of bounds (the site would not learn that its setting is not in force);
    one bound for both modes (a server-held code of 10 minutes would outlive its server's offer twice over); a fixed
    minute for everyone (a page shown on a wall or projected may want longer, a closed site shorter).
  - **A server keeps an offer 5 minutes** (`OFFER_LIFE_MS`, `SERVER_OFFER_LIFE_MS`: it was the slot's 30): a code shown
    for a minute, then the scan, the sheet and the PIN fit, and a code relayed or photographed off a screen dies with
    the offer. The server-held page's 3 leave the person 2 to sign. The slot at the relay keeps its 30 minutes: it is
    the transport, and a page unloaded on its way to Saltix still comes back to it.
  - **A page back in front replaces a code that ran out meanwhile at once** (`wake()`), rather than at its next look a
    minute later: with a one-minute code a tab brought back would otherwise show a code already gone, its countdown at
    0:00. Never once the wallet read the code or the visitor took it to Saltix (`handOff`).
  - **The dialog shows the countdown, never a button for a new code** (the owner's rule for every place Connect shows a
    code, the same day): "The code changes in 1:48" («Код обновится через 1:48») under the code, ticking each second,
    hidden from screen readers (it would be spoken every second), gone once the wallet read the code; *Try again* only
    after a failure. A refusal's reason stays under its code, which the session shows again at once, and goes with it
    (until then the session's next `offer` event wiped it the moment it was said). `connect.renew()` stays in the API,
    documented as rarely needed. Rejected: keeping *New code* beside the countdown (two ways to do one thing, and it
    paid no heed to the countdown: the owner's complaint about the sites' gate).
  - **A code the wallet read waits 3 minutes for its login, then a new one comes by itself** (`SEEN_WAIT_MS`): without
    a button, a person who cancelled in Saltix would otherwise face "continue on your phone" for the slot's 30
    minutes, and a reload would not help (the slot, read, is kept across it, §14.1). Afresh after a refused grant, so
    its reason is read; never under a check, nor while the page is hidden or its slot reconnects, so a login the relay
    held for a page in the background is taken before any new code. Rejected: a *Start over* button (the same button
    by another name); waiting the slot's 30 minutes (a dead end); counting while hidden (a phone back from Saltix with
    its login parked at the relay would find a new code and lose the login).

- **2026-10-28, pairing a server, version 2** (Saltix 24-app-studio §3a, corvise/saltix #488; the owner's rule: scan the
  QR code, compare the code, confirm with the PIN, and nothing else — no key, token or address is ever pasted or carried,
  and an agent never asks a person for one they did not give it):
  - **The command's fields come from the command line, the project, then the registry.** `--app`, `--owner`, `--genesis`
    first; else `app.json` (an app paired here on this network), the offer shown (`.grain/pair.json`), `grain.json`'s
    slug; else, for an app the registry holds, the owner from its record, and the genesis is always the network's own.
    A new app says plainly which field it needs and where it is (the app's page in Saltix). Rejected: guessing the owner
    from `owner.key` (a key file's account is the owner only on a test network without a phone; the command names the
    owner, and the proof binds it), and taking the fields from `grain.json` beyond the slug (it holds no owner).
  - **The watch is unbounded by default**, with a short backoff (2 s growing to 15 s): an agent left waiting needs no
    second command, and the offer renews itself (the same key, a new nonce) when it expires with nobody having scanned
    it; `--timeout S` bounds it when a tool needs an end. Rejected: version 1's 10-minute default (it ended the wait
    while the owner was still reading the sheet) and a relay session for a "done" message (the registry's word is the
    answer; two sessions and the messenger's gate for the sake of a message the chain already carries).
  - **The registry's record is read before anything is shown**: another account's slug, or a retired one, is refused
    with the reason and the command's fields, and a key the record names already finishes at once; during the watch a
    record that turns against the offer stops it. `ServerKeyTaken`, which the phone sees, is told on the computer where
    it can be: `--app` naming another app than `app.key` serves, a pending key the registry names for the app it was
    offered for before, another account's app naming the key — each says `grain pair --new`.
  - **`grain status` says `waiting`** (an offer shown, the registry not naming the key yet), with the app and the owner
    the offer is for, and names the whole command when it knows no fields; `pairing` is gone with version 1's exchange.
  - **The server's name is the host name unless `--name` says otherwise**, cut to what an offer takes; the offer's
    `name` is the server's (what the owner's sheet shows beside the fingerprint), no longer a new app's.
  - **A developer key keeps working, with a warning**: `app.key` beside an `app.json` that names its public half was
    paired here; any other key (`SALTIX_APP_KEY`, a file, `app.key` written by hand) was made elsewhere and carried, so
    `appKeyFromEnvironment` says so once at start (`warn`, the console unless told) and `grain status` and `doctor` say
    to pair a server in its place. Rejected: refusing such keys (the registry cannot tell them apart, and an app nobody
    re-paired would stop) and a new file form for `app.key` (its form is a file's, never carried; a change would reach
    every server for nothing).

- **2026-10-28, support for an app** (corvise/saltix #474, the owner's request: an app's creator names its support, a
  person or an AI agent that answers and hands over to a person; the vectors at `6671fabb`):
  - **The support agent is the app's own program, answering in the app's chat** (`examples/support-agent`), named as
    the support by a username bound to the app. Every user reaches an app's chat, activated or not (grain frames are
    never held), and every format it uses is the protocol's, held to its vectors. Rejected for now: an agent with a
    Saltix address of its own over the messenger, which the protocol allows; the messenger's message envelope is the
    Saltix app's, not specified in the protocol or its vectors, so an agent here would speak a guess, and managed
    senders, key epochs and the agent's own activation are not in the SDK ([../support-agent-address.md](../support-agent-address.md)
    says exactly what is missing).
  - **`grain support` writes `connect.json`, `grain profile` sets it**, as for the rest of the profile, and both check
    what the network will (an address's protocol version, prefix, owner and consent; `grain lint` what holds whoever
    owns the app, by `offlineOwner`). A username nobody holds is refused: whoever minted it would get the app's users'
    questions. Rejected: `grain profile --support` (two jobs in one command, and the profile's source stays the file);
    writing an address without checking the network (a profile the registry refuses costs a fee and minutes).
  - **A contact other than an address keeps format 1**, which every network takes; format 2 only for an address. The
    consent is read from a file the holder wrote or signed here with the key in `SALTIX_SUPPORT_KEY`, never a key file.
  - **The model is Anthropic's, through its official SDK, loaded only when `ANTHROPIC_API_KEY` is set** (no dependency
    of the SDK or its lockfile), asked for a structured answer or a hand-over, with the server-side fallback for a
    declined request, at a daily share per user and a daily total for everyone (a model costs money per question, and
    a key in the app costs nothing: the threat audit of 2026-10-28); `chat.json`'s `ai` must say what
    runs, or the example refuses to start. Rejected: a provider-neutral HTTP call (a format of our own to keep in step),
    and keeping the conversation (the agent keeps nothing past its answer).
  - **The sync's other changes** were taken with it: usernames only (the numbers left with the v15 genesis: `Handle`
    is a name, a number's text reads as none), and `SetGrainDonations` (tag 76) said in the test that skips it, since no
    app's program or command sends it.

- **2026-10-22, the pool vocabulary** (corvise/saltix #337, the owner's decision; the vectors at its merge commit
  `e6448704`): the SDK took the protocol's words at once, with no aliases, since the node's wallet interface answers
  with the new field names only (`exchange_list`'s `pool` and `pool_key`, `ratings.miners_count`, `grain_list`'s
  `miners`, a rating's `miner`) and the test network is reset on that build. Rejected: reading both the old and the
  new names for a while (no network ever answered the old ones under a build that matters; a client that reads a
  retired field name from a node that answers with `miners_count` would show 0 in silence, which is worse than a type
  that says what the node says). Every project's own `AGENTS.md` (`packages/cli/src/template.ts`) is unchanged: an app's rules
  name none of these words; `AGENTS.md`'s *Naming* section carries them for the SDK's developers.

- **2026-10-20, ready for protocol version 2** (versions 2 and 3 are to be scheduled on the test network; no network runs them yet):
  - **`grain configure` follows the network's version**, never a flag: tag 34 with bare keys while `node_status` says
    version 1, tag 39 with each key's proof from version 2 (a node left behind counts by the version its `outdated`
    saw). The proof is signed here by the key file `--server` names, for the grain's owner the registry names: the key
    never leaves the computer. Rejected: a `--v2` flag (a developer cannot know when the network switches), and sending
    a bare key from version 2 to see whether the node takes it (it never does: nothing could sign its proof).
  - **A call of a form a scheduled version retires is signed valid only until the slot before it** (`windowFor`, which
    every signed call passes): tag 34 lands before the switch or expires there, and in the last 30 slots it is not sent
    at all (run it again after, when it goes as tag 39). Rejected: the whole 600-slot window (the pool drops a tag 34
    still waiting at the switch, and the command waits 6 minutes for nothing), and waiting for the switch inside the
    command (up to a day on the test network).
  - **The owner's Saltix names a computer's key by pairing it** from version 2: `grain configure --server` on the wallet's
    side would ask the owner to name by hand a key whose proof the phone does not have, so it says to run `grain pair`
    instead; `--revoke-all` still goes to Saltix, since an empty list needs no proof.
  - **The offline log check takes a quorum in either form**, the newer first, all its signers in one: the protocol's
    `check_log` (13-accounts §7), held to `accounts-v1.json`'s `quorums_v2` by rebuilding its log with them. Before, a
    managed account with a quorum signed under version 2 would fail every Connect grant and site profile check.

- **2026-10-20, from the acceptance test's fourth round** (a fresh agent with the public SDK alone published, updated
  and published again a page app in 11.5 minutes, every timing and doctor exit status as documented, and reported what
  still misled it):
  - **A signal is handled for the life of the process** (`endOnSignals`, `devlog.ts`): Ctrl-C on `npx grain dev` left
    no `end` line (3 of 3), while SIGINT to the command's own process group did. Root cause: a terminal's Ctrl-C signals
    the whole foreground process group, npm (npx, `npm run`) and the command alike, and npm forwards the SIGINT it got to
    the command too, so the command gets two, about half a millisecond apart. The handler was `process.once`: the first
    signal removed it, Node gave SIGINT back to its default action, and the second killed the process during the
    handler's synchronous write, before the line reached the file. Now the handler stays (`process.on`), writes the line
    synchronously first thing, ignores a second signal, and exits with the first's status (130, 143; SIGHUP, a closed
    terminal, 129, handled too). `grain pair`'s own SIGINT handler, which never ran, is gone. Tested through `npx --no
    grain` in a process group of its own (dev and a waiting publish), and with a second signal sent while a slow handler
    writes. Rejected: telling people to run `./node_modules/.bin/grain` or `npx --no` (npm forwards either way); logging
    on the next start that a run ended without its line (a run still going, in another terminal, would read as one cut
    short; only `kill -9` ends a run with no line now, and it is documented).
  - **`--tap` taps what a tap brings up**: after each tap the simulator (`saltixSimulator.more()`) gives the buttons now
    shown that were never seen, by element and by name with its numbers left out (a counter's label, or a page that
    draws its buttons again, is no new button), and they are tapped in their turn within the same bounds: 30 buttons in
    all, 40 s. Those the bounds leave are a warning ("N buttons appeared later and were not tapped"). Rejected: tapping
    every button again after each tap (a page that redraws would be tapped to the bound); a deeper exploration of states
    (unbounded, and a test of the page's logic, not of its taps).
  - **A failed tap is never beside an "ok" line**: the count of tapped buttons is said only when no tap failed (the
    header line counts them either way), and `next:` names the command that found it (`grain dev --check --tap`).
  - **A wait says its limit**: `(1:39 of up to 6:00)`, the time left of the command's own deadline when the wait began.
  - **`grain lint`'s last line says what is left**, in `grain doctor`'s words (`publicChanged`, `nextVersion`,
    `TEMPLATE_NEXT`): `left: public/ changed since v1: grain publish seals v2`, `rewrite connect.json for this app`;
    never "ready to publish" while something is. And a version `grain publish` finds in the registry with the same
    content counts as published (`published_at` recorded), so a `--no-wait` publish finished by the next run no longer
    reads as never published. Doctor's profile line says to rewrite `connect.json` before `grain profile` while it holds
    the template's words.
  - **One rule for `--key`** (`keyFlag`): it goes on a first `grain publish` only; after it, a key file that owns the app
    signs by itself, so no hint and no page names `--key owner.key`, and the suggested command is the same whoever owns
    the app (a phone's account gets the QR code). A key file elsewhere is named. Rejected: `--key owner.key` everywhere
    (a hint would differ by who owns the app, and the docs' No phone steps already ran without it).
  - **The owner on the Connect preview is a short address** (`shortAddress` in `@saltix/grain`, Saltix's own form:
    prefix and kind, 4 characters of the id, `…`, the last 6), of the development registry's network; never hex.
  - **`--json`'s `next` is the text's**: `grain doctor` and `grain status` give `nothing: …` where they used to give
    `null`; `outcome` and `exit` tell done apart.
  - **`grain dev` is said to be a server** wherever an agent reads the quick path (AGENTS.md, the README, every page
    project's AGENTS.md, how-it-works.md, the help): it runs until Ctrl-C, so an agent runs it in the background or not
    at all, and checks with `--check`, which exits.
  - **The Connect sheet's "Payments and contacts" row** is explained in docs/agents/app.md: on every sheet, no
    permission bit, nothing to drop.

- **2026-10-20, from the acceptance test's third round** (a fresh agent with the public SDK alone published a private
  notes page with no phone, set its profile and access, updated it and published again, and reported what misled it):
  - **"Published" needs the bytes, never a relay's `fetching`** (`inNetwork`): a relay knows a bundle's and an icon's
    hash from the manifest the registry holds and answers `blob_get` with `{blob: null, fetching: true}` while it looks
    for them, whether or not anyone has them (32-images §8); doctor took that for held and said "published" with
    nothing uploaded. Held by the relay asked, or seen taken from here (`uploaded_at`, `icon_uploaded_at`, which
    `grain publish` now also records when it finds them held), is in the network; otherwise the upload is left and
    `next` is `grain publish`. The development registry answers `fetching` for a named blob nobody brought, as a node
    does, so the tests meet what the network does. Rejected: asking more relays (still no proof); downloading the
    bundle to check (megabytes for a yes or no).
  - **Doctor's exit status tells waiting apart** (`outcomeOf`, `DOCTOR_EXIT`): 0 nothing to do, 1 something to do, 75
    nothing but waiting for the network, sysexits' EX_TEMPFAIL as 78 is a server's EX_CONFIG; something to do outweighs
    waiting (it can be done meanwhile, and `next` says it); the log says `waiting`, never `refused`, for a transaction on
    its way, and `end` `waiting` `exit_75`. The README keeps a note for scripts written for exit 1. Rejected: 2 (the
    command line's misuse, so `grain doctor --typo` would read as waiting); one status for both (the agent ran doctor
    seven times and read each wait as a failure).
  - **Every transaction a key file here sent is followed until it lands**: `grain access` and `grain profile` keep
    theirs in `.grain/publish.json` beside `grain publish`'s (`sent`, with what each makes: the access, the profile's
    revision), and doctor says where each stands (in the pool, in a block, not seen yet), that it landed (`ok registry v1
    registered (the transaction sent at … landed)`), or that it can land no more, with the command that sends it again.
    Gone is judged as the command that would send it again judges: a registration or an update only past its last slot
    (sent twice, one is refused), an access or profile call once the node knows it not (twice is harmless). Rejected: a
    file of its own for owner's calls (two places to read, and publish's own access call is one of them); doctor
    forgetting what landed (it only reads: the next command that sees it land forgets it).
  - **Nothing to change, nothing sent, for every owner's call** (`unchanged`): `access`, `configure` and `bind` compare
    with the registry, `profile` by its words (texts, links, subject; never its revision or signature, which a new one
    always changes), before the owner's Saltix is asked or a key file signs, and again whenever a call is built anew
    after the account's earlier one landed, so two commands at once send it once. Rejected: only `access` (`profile` run
    twice cost a fee and two minutes as well).
  - **Who opens the app, in one set of words** (`whoOpensNow`): `grain publish`'s last line and doctor's access line;
    publish no longer says "its owner and members open it" before "nobody opens it in Saltix yet".
  - **A change not published is something to do**: `public/` changed since grain.json's bundle, or grain.json saying
    something else than the registry's version (`sameContent`), is `fix` with `grain publish`, never `nothing`.
  - **The fees doctor quotes are the manifest's as sent** (`sealedAsSent`: sealed, with the sources the network's
    protocol asks for), equal to what the two transactions pay.
  - **Where the bundle goes, said once** (how-it-works.md, *Where the bundle goes*): the network's keepers on every
    protocol version; only the manifest's `sources` differ (none from version 2; before it, addresses of the network's
    own copy at up to 3 relays). Publish's `sources:` line says the same.
  - **`grain dev --check --tap`**: each of the page's buttons tapped once (at most 30, never a link, at the phone's
    size in the dark theme) by the DevTools protocol's pointer events, so the page's bridge carries a user's tap; then
    the page's exceptions and the requests Saltix refused are errors (a user's 4001 never), no change on the page and no
    request a warning, and so are a covered button and a document from another origin. The page's frame is compared
    by its pixels (two PNG encodings of the same pixels differ, and the status bar's clock moves), each look taken at
    rest, until two agree (a hover's look is drawn a frame or two later; a page that never rests, an animation, is never
    called unchanged). Two looks are one as a person sees them (`sameLook`): no pixel differs by more than 16 of 255
    in a channel, and at most one pixel in a thousand differs at all. An exact comparison failed on a busy machine
    (2026-11-11): a browser draws a resting page's rounded corners a few levels apart from frame to frame (57 pixels
    of 280 800, by at most 5), and a tap that did nothing was taken for one that worked. The limit: a page of wide
    gradients may be drawn apart over thousands of pixels, and there a button that does nothing gets no warning, as
    before. Bounded and safe:
    40 s for all taps; documents from elsewhere stopped before they load (`Fetch`, documents only); no window
    (`--block-new-web-contents`); the simulator, driven by a tool, declines payments (4001) and opens no link. Opt-in:
    a page's buttons may reach its server, and `--check` keeps its meaning. Rejected: `el.click()` (no user activation:
    the bridge refuses what needs a tap); tapping links (they leave the page); on by default.
  - **A published app is private by default in Saltix** (saltix-wallet #411, Saltix 0.1.61): unless the owner switches
    on Public in the Marketplace on the publishing sheet, Saltix sends `SetGrainAccess` private itself once the
    registration landed. `grain publish` says so (log `access` `wallet`) and never "anyone opens it" for a first version
    the wallet registered, which the registry may make private a block or two later; an older Saltix registers it
    public: `grain access --private`.
  - **Smaller ones**: `--no-wait` never says the command waits; an owner's call with `--no-wait` names `grain doctor`,
    not `grain show`, as what says it landed; `grain dev --check` waits for a cold browser to answer (`Browser.ready`, up
    to 45 s) before its first call, which a busy CI runner's first launch let time out at 15 s.

- **2026-10-20, from the acceptance test's second round** (a fresh agent with the public SDK alone published a private
  page-only app with no phone, updated it and published again with nothing changed, without an error, in 13.5 minutes,
  and reported what slowed it):
  - **`SetGrainAccess` private right behind `RegisterGrain`**, with the next nonce, before the registration lands. The
    pool takes a transaction up to 64 nonces ahead of the account's (08-node §2, [basics](../protocol/basics.md#transactions-an-apps-tools-sign)),
    an account's calls apply in nonce order, and a shard's registry calls reach the beacon chain's registry in their
    order (05-beacon §1, 06-licenses §4): the access call applies after the registration, in the same block or the next.
    The app is never public in between, and a first publish takes one transaction's time (about 1.5 to 2.5 minutes on
    the test network) instead of two. A pool that takes no nonce ahead: sent once the registration landed. Rejected:
    one after the other (two transactions' time, and the app public for about 2.5 minutes, for good if the second never
    landed); a call that registers private (the protocol has none).
  - **What a key file sent is kept** in `.grain/publish.json` (`sent`, `private_pending`): a run cut short (a tool's
    timeout, Ctrl-C) or `--no-wait` is finished by the next, which waits for the registration rather than sending it
    again (its nonce would be refused, or a fresh one fail at the registry); an access call that can no longer land is
    sent again, until the registry says private (twice is harmless: both make it private); `grain doctor` says what is
    on its way, and **public, but should be private** with the fix; the owner's own `grain access` in the project ends
    it. Rejected: sending again blindly; leaving it to the developer to notice.
  - **A wait is said as it goes** (`wait.ts`): its stage (in the pool, in a shard block on its way to the registry, the
    owner's Saltix) and the time waited; on a terminal one line rewritten in place, elsewhere a line when the stage
    changes and every 15 seconds, since an agent's tool shows nothing else for minutes. A transaction is waited for 6
    minutes at most (it was 3, close to the 155 seconds one took). The docs state the times and tell agents to run such
    commands in the background, with a timeout of 10 minutes or more, or with `--no-wait` and then `grain doctor`.
    Rejected: a spinner (nothing for a log or an agent to read); a longer silent wait.
  - **`connect-template`**: `grain lint` warns, and `grain profile` refuses, a profile whose tagline, about (with any
    name in it), privacy or highlights are still `grain init`'s words about its counter or hello chat. Rejected: no
    words in the template (an agent learns the format from them, and lint would fail a fresh project before its page
    exists); refusing in lint (an error before the profile is the next step).
  - **The navigation bar is judged by what stays there**: the simulator measures each tappable element as the page
    opens and with everything scrolled to its end, and whether it (or an element around it) is fixed or sticky to the
    bottom; `underNavigationBar` judges such a pinned one where the page opens, since it stays there while the page
    scrolls under it, and any other (a sticky top bar too) at the scroll's end, as high as a user can bring it; the
    status bar as the page opens, where an element that scrolls is at its lowest. Rejected: fixed and sticky elements
    only (a page with no room below its last button is a true positive); the scroll's end alone (a bar sticky to the
    bottom rests above the page's padding there, yet sits under the navigation bar while the page scrolls).
  - **Sealed from `grain init`**: a page project's `grain.json` names the bundle `public/` makes, as `grain publish`
    will publish it, so the Connect preview never calls the code changeable and lint has no placeholder host to warn of
    on every run. An older project's placeholder is still sealed by `grain publish`, and lint says `grain bundle` seals
    it now. Rejected: no entry until the first bundle (every reader of a manifest would need a case for none).
  - **Who opens it**, said once a page is published: anyone; its owner and members in Saltix; or, for a private app a
    key file owns, nobody until a member is named, with the command that names one and the simulator to try it in.
    Rejected: "Saltix opens it from the Apps section" for every app (nobody could, there). (Round three: doctor says
    the same words.)
  - **The steps' log as documented**: an owner's call logs `registry` (`set`, `not_landed`, `not_signed`, `no_wait`);
    an icon's refusal its reason (`alpha`, `hash`…); `doctor` `done`; a run stopped by a signal its `end`
    (`grain dev`: `ok`; any other: `failed`), its exit status the shell's (130, 143).
  - **Smaller ones**: `grain doctor` shows the fees (the pool's floor for the two transactions) and checks
    `connect.json` before the registry can hold it; `grain show` prints a summary, `--json` the record alone; a mark on
    transparency goes on a light or a dark ground, both apart from the two themes' own (a contrast of 1.25 with the
    nearer), whichever leaves less of the mark faint (1/contrast², weighted by alpha), so a two-colour mark keeps both;
    the monogram's stroke is 0.24 of its height, with a tenth of it clear between two letters; `permissions` is
    explained in every project's README and AGENTS.md (JSON takes no comment; a command that explains fields was
    rejected as one more thing to find); the way without a phone is described once, in how-it-works.md, and linked from
    the rest.

- **2026-10-20, from a fresh agent's acceptance test** (it built and published a page-only game from the public SDK
  alone, and reported what it met):
  - **Who signs an owner's call** (`owner.ts`): the owner's Saltix (a QR code, or My apps) by default; a key file only
    when `--key` names it, or for an app the registry already names its account as the owner of; `--wallet` always
    Saltix; the account that will own what the call makes is printed before anything is signed. Why: `grain init` puts
    an `owner.key` in every project, and `grain publish` signed with it whenever the slug was free, so a developer with
    a phone could end up with an app owned by a throwaway key. Rejected: the key file whenever it exists (that
    accident); a key file only on the test network, with a notice (a notice does not stop it, and a plain account may
    keep its key in a file on any network).
  - **Nothing changed, nothing sent** (`sameContent`): `grain publish` compares what the registry holds with what it
    would sign in the manifest's canonical form (Borsh), the owner, the version and the relays' copies aside; the same
    content is never signed again, its missing uploads are finished, and with none it says "nothing to publish" and
    exits 0. A version is raised only for a change of content. Why: the comparison was JSON text, and a node answers
    with its objects' keys sorted, so every run raised the version and sent `UpdateGrain` (a fee, two minutes, a QR code
    for the owner). The development registry answers with sorted keys too, so the tests meet what the network does.
    Rejected: always raising (that cost); comparing JSON with sorted keys (the canonical bytes are what is signed).
  - **A key file's registration starts private**: `SetGrainAccess` private right after `RegisterGrain`, as Saltix's New
    app does (24-app-studio §2a: a new grain is public until its owner says otherwise). A publishing link registers a
    free slug public (the wallet's own flow, 12-grains §10), and `grain publish` says so (superseded in round three:
    Saltix 0.1.61 makes it private unless the owner chooses public). Rejected: changing the docs to
    "public at once" (an app half made would be in the marketplace); one call that registers private (the protocol
    has none).
  - **A page alone pairs nothing**: `grain status` says `not_needed` (exit 0) and names `grain doctor`;
    `doctor` ends with a page's words, and before a first publish names the deposit and, on the test network, the way
    without a phone. Rejected: `unpaired`, exit 1 (an agent told to start with `grain status` was sent to pair a page).
    **Refined 2026-12-03, on the Salarium chain**: that holds where a key file of this computer's own sets the app's
    versions, or nobody holds the name yet. Where the name is another account's — an app its owner made in Saltix —,
    this computer proposes each version by a paired key, and `grain status` says `unpaired` with `grain pair`: the
    chain is asked for a page too, by the one rule `grain publish` goes by (`signingOf`). Told "nothing to pair" there,
    an agent built a page it could not publish.
  - **`grain dev --check`** drives the simulator in the developer's own Chrome, Chromium, Edge or Brave
    (`CHROME_PATH`), headless, over `--remote-debugging-pipe`, with a profile and a temporary directory it removes
    after (the temporary one short, in the system's: a browser on Linux keeps a socket there, whose path has at most
    108 bytes); the simulator measures (`window.saltixSimulator`), `judge` decides, tested on its own. Without a sandbox
    only where the system gives none. CI runs it in GitHub's Ubuntu image's Chrome. Rejected: Puppeteer or Playwright (a browser download in every install); a debugging
    port (a port open on the computer, and Node 20 has no WebSocket).
  - **`grain icon --monogram`**: one or two letters from a stroke font of the SDK's own, so the bytes are the same on any
    computer. Rejected: a font file or a text-drawing package (another system draws other bytes; a native dependency).
  - **Templates**: `grain init` makes a page that works on its own (no gate); `--sign-in` the page that checks first.
    `connect.json` has no placeholder link; `grain lint` and `grain profile` refuse links to hosts reserved for
    examples, `grain lint` warns of `grain init`'s placeholder origin and `grain sign` refuses it. A page outside
    Saltix links to the app by its slug (`slugLink`), never to a manifest at its own origin, which a sealed page has not.
  - **The simulator opens a sealed page's start from the bundle's root** (`devPageUrl`), where `grain dev` serves
    `public/`, and shows the project's icon on its Connect sheet and splash.
  - **One command's help keeps each note whole** (`notesOf`): a note goes on in lines indented by four, and is shown or
    left out as a whole.
  - **esbuild 0.28** (0.24's development server was GHSA-67mh-4wv8-2f99; the SDK only bundles with it), its install
    script denied in `allowScripts` (npm 11 asks): the binary comes from its platform package.

## How a change lands

1. A branch from `main`: `feat/…`, `fix/…`, `docs/…`.
2. Conventional Commits in English, scope the package (`server`, `grain`, `connect`, `cli`, `simulator`, `docs`); a
   format change is `feat(server)!:` with a `BREAKING CHANGE:` footer.
3. `npm test` passes; CI (`.github/workflows/mini-apps.yml`: `npm ci --ignore-scripts && npm test` on Node 22 on GitHub's runners, and the bundle's bytes again on Node 24 and 20; its actions pinned by
   commit) passes on the pull request.
4. Squash merge. The program that runs Saltix's own apps by their developer keys (Saltix Pass) vendors the built
   server SDK: a change it needs is synced there in a pull request of its own.

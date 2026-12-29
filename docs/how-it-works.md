# How a Saltix mini-app works

Read this page first, whether you are a person or a coding agent: what a mini-app is made of, what runs where, whether
your app needs a server at all, and every step from an empty folder to an app people use, as one checklist. The pages it
links to go deeper; [AGENTS.md](../AGENTS.md) has the rules every app keeps.

## The network today

The Saltix network runs on the Salarium chain. **A mini-app there is a package on the network's nodes and a record on
the chain**: the record of the app's name says which bytes are the app and to which day their keeping is paid, and the
nodes the network places the package on keep it and hand it out. Nobody can switch it off: the app has no server,
domain or address of its own to take down, no keeper's leaving takes it away, and anyone may pay for its keeping.

| | On the network now | Being moved onto it |
|---|---|---|
| A page that works on its own | made, tried, published and kept, with no server: `grain init`, `grain dev`, `grain lint`, `grain icon`, `grain publish`, `grain show`, `grain doctor`, its keeping paid for by anyone with `grain fund`, taken off by its owner with `grain retire`, and test SALT from `grain faucet`; **a version of an app made in Saltix, confirmed there**: `grain publish` in the paired project proposes it to the owner — in the app's chat in their Saltix (0.4.19 or later), or by a QR code their Saltix (0.4.18 or later) scans —, the owner's Saltix sets the name's record, and the command brings the bytes ([below](#publish-from-a-computer-confirm-in-saltix)); **opened in Saltix at its address**, `my-shop.salt`: in the field of Apps or of the browser, from the Marketplace where it is public, in any chat, and from outside Saltix by the link `https://saltix.io/open#my-shop.salt` | its ratings and reviews in the Marketplace |
| An app's program | who serves it and who may use it, as documents the app's key signs: its **server keys**, each named by its own word (`grain configure`), and its **access** — anyone, or its owner and members with their roles (`grain access`); a server reads both, proven, and checks a team's sign-in by them (`NamedView`, `Members`); **its server, paired by a scan**: `grain pair` shows a QR code, the owner's Saltix (0.4.18 or later) scans it and names the server's key in the app's documents, `grain status` says where that stands; **its console** — the app's chat with its own team: a paired key serves the app at the network's relays, the team's Saltix (0.4.19 or later) says hello to it, and what it says reaches them there, a version to approve first (`grain publish`); **its chat with its users** (Saltix 0.4.22 or later): the program, started with the paired key and nothing else, reaches the chain by itself, hands each user its chat spec and answers their commands — anyone's in a public app, its members' in a private one | payments it delivers on, an app's numbers, and what a page asks of its program: opening the chat (`grain.chat.open`), live frames between users (`grain.relay`), notifications, a team's sign-in from Saltix — Saltix answers a page's with 4200 until then; the sections below say how they work, and their commands say plainly when their part has not moved |
| What the network keeps of an app | its manifest, icon and bundle (a page of up to 16 MiB) at 8 nodes, and with them its documents — its server keys, its access — as its key signed them | files of any size beside the bundle, kept as fragments at 30 nodes; the Connect profile as a document the app signs |

## The pieces

```text
 the owner's key                     the Saltix network                          wherever the program runs
 (Saltix on the phone; a key  ─signs─▶ the chain: the app's name, and its          (this computer, any small server)
  file on the test network)            record — which package, paid to which day
 users' phones                        the nodes that keep the package    ◀──────  grain publish, from your computer
 Saltix ── the app's page             and hand it out, checked by its hash
           in a WebView, the  ◀────── relays: the way to the nodes, messages, ◀─out, wss─ the app's program (optional):
           bridge to Saltix           mailboxes, files next to them                      ChatServer + app.key
```

- **Saltix** is the wallet and messenger, on Android (and in a browser linked to the phone, web.saltix.io). It holds
  the user's keys; an app never gets them. Its **Apps** tab has the marketplace and **My apps**, and anyone makes an
  app there in a few taps (**Create → Mini-app**: Saltix 24-app-studio, [app-studio.md](protocol/app-studio.md)).
- **The app's name** is a name of the network, which the chain holds: the project's **slug**, 1 to 32 of `a-z`, `0-9`
  and `_` with a letter first. **People open the app at the name's address**: `my-shop.salt` for `my_shop` — in the
  field of Saltix's browser or of its **Apps** section, and in any chat —, which opens whatever stands at the name, an
  app or a site ([sites §3](protocol/sites.md#3-the-address)). Where no Saltix may be, the address goes by a link,
  `https://saltix.io/open#my-shop.salt`: the app where Saltix is, and where it is not a page that shows the address and
  says where Saltix is had ([sites §3.1](protocol/sites.md#31-the-link-that-carries-an-address)). One name is both an
  address and a username: `@my_shop` says whoever holds it, never the app. Whoever holds the name owns the app. A name of 8
  characters or more is bought at once for 10 SALT (the first `grain publish` buys it); a shorter one is sold by
  auction, in Saltix ([apps §1](protocol/apps.md#1-an-app-is-a-package-and-a-record)).
- **The record** is the name's, on the chain: which **package** is the app — the hash of its manifest, which names its
  icon and its bundle by their hashes —, its **version** (the count of its changes) and the last day its **keeping** is
  paid for ([apps §2](protocol/apps.md#2-the-record-and-what-keeping-costs)). One hash on the chain fixes every byte an
  app's users run.
- **The owner's key signs everything the chain holds of the app.** Only the account that holds the name sets its
  record. An app made in its owner's Saltix is set from there: a computer paired with it proposes each version — in the
  app's chat in the owner's Saltix, or by a QR code —, and the owner confirms it on the phone ([Publish from a
  computer, confirm in Saltix](#publish-from-a-computer-confirm-in-saltix)). On a test network with no phone it is a key file (`grain
  init`'s `owner.key`, and a first publish only when a command names it: `--key owner.key`; [No phone, test
  network](#no-phone-test-network)). No server holds the owner's key.
- **The nodes keep the package** and hand it out: the network places an app's manifest, icon and bundle on 8 of its
  nodes, chosen by the package's hash among different networks and countries, and each proves to the others' witnesses
  that it holds the bytes it is paid for. Keeping is **paid by the day and by the size** — 0.1 SALT a gibibyte in 30
  days, so a page of a few megabytes costs thousandths of a SALT a year — from what the owner, or anyone else, sent
  the name's record ([apps §2](protocol/apps.md#2-the-record-and-what-keeping-costs)).
- **The registry** of the network before held what an app's program needs: the **server keys** it may speak with, who
  may use the app (**access**), its **Connect profile** and a username bound to it
  ([grains §3](protocol/grains.md#3-registry), [app-studio §2](protocol/app-studio.md#2-the-registry)). On the chain
  those are documents the app signs with a key its manifest names ([apps §5](protocol/apps.md#5-documents)): its
  server keys and its access are there now (`grain configure`, `grain access`), its Connect profile and a username
  follow, and the pieces below that lean on the rest — the chat, pairing by a scan — are as they will be once it has.
- **The page** (if the app has one) is HTML, JavaScript and CSS that Saltix opens full screen in a WebView, with its
  own controls `⌄ | ⋯` in the corner (`⋯ | ✕` on a draft), and keeps it running until it is closed. It talks to Saltix only through the bridge, `window.saltix`, which
  [`@saltix/grain`](../packages/grain) wraps: the user's key in this app and its sign-in, payments through Saltix's own
  sheet, each person's data in their own cloud (records, files and a database of their own, encrypted, synced across
  their devices; the app's owner holds none of it), frames to other users of the app through
  the relays, notifications, the safe area ([grains §5](protocol/grains.md#5-the-bridge)). Its files are either
  **sealed** (one ZIP named by its hash, which the network keeps once `grain publish` brought it there, and which
  Saltix fetches once through its own relay, checks piece by piece and serves from the phone, offline) or **hosted**
  (pages from an HTTPS site you run, which may change them at any time; Saltix says so)
  ([grains §1](protocol/grains.md#1-forms), [§8](protocol/grains.md#8-sealed-bundles)).
- **A site** (if that is what the page is) is the same sealed bundle with one more file, `site.json`: people open it in
  Saltix's browser at the name's own address, `my-shop.salt`, with links and Back and no bridge
  ([sites](protocol/sites.md)). `grain init --site` makes one.
- **The chat** (if the app has one) is the app in Saltix's messenger: users run the commands its spec declares
  (`chat.json`) and get cards back. A chat-only app has no page: Saltix draws its **home** from the spec. The team's
  chat with its own app is the app's **console**: notices, error reports and updates
  ([grain chats](protocol/grain-chats.md), [docs/chats.md](chats.md)).
- **The program** (if the app needs one) is a Node.js process built on
  [`@saltix/grain-server`](../packages/server): `ChatServer` answers the chat with cards it signs, signs invoices and
  notifications, keeps state, and reads the registry. It **connects out** to the network's relays over a WebSocket, which
  it finds by itself when it starts (no list to keep up to date), pinned by each relay's certificate hash, so it needs
  **no domain, no open port and no certificate**: it runs on a laptop behind a home router as well as on a small server. While it is off, requests wait in its mailbox (a
  command waits up to 7 days) and are answered when it comes back.
- **The program's key** is one of the server keys the registry names, kept in the project's `app.key` with the network
  and the slug (`salarium-app:1:<hrp>:<genesis>:<slug>:<secret>`): the program's whole configuration. **It is made on the
  computer where the program runs and never leaves it**: `grain pair`, with the command from the app's page in Saltix
  (the app, the owner's address, the network: public facts), makes it, and the owner's Saltix names it by a QR code
  ([app-studio §3a](protocol/app-studio.md#3a-pairing-a-server-by-qr-code)). Developer keys made in Saltix are retired
  ([§3](protocol/app-studio.md#3-the-developer-key)): one made before keeps working until a server is paired in its
  place. It lets the program speak
  for the app, sign invoices that pay **the owner only**, and notify. It never changes the manifest, the keys, the
  access or the deposit, and the owner removes or replaces it in Saltix at any time.
- **Relays** are the network's nodes that carry messages between Saltix, pages and programs, keep mailboxes for whoever
  is offline, and keep files next to them for 30 days ([relays](protocol/relays.md)).

| Piece | Runs on | Holds |
|---|---|---|
| Saltix | users' phones (and a browser linked to one) | the user's keys; each app's storage for that user |
| The page | inside Saltix, in a WebView | nothing secret: its code is public |
| The page's files | a sealed bundle the network's nodes keep (`grain publish` brings it there); or a hosted site you run | nothing secret |
| The program | your computer or any server with outbound internet | its key (`app.key`, made there by `grain pair`), its store (`chat.store.json`) |
| The app's record | the chain | the name's owner, the package's hash, its version, the day its keeping is paid to |
| The package | 8 of the network's nodes | the manifest, the icon, the bundle |
| The relays | the network's nodes | the way to the chain and to the package; messages on their way, mailboxes, files for 30 days |

## Do I need a server?

| The app… | Program? | How |
|---|---|---|
| is a page that works on its own: a game, a calculator, a converter, a timer, notes | **No** | the page alone; what it keeps of each person goes in that person's own cloud: `grain.storage` (records, 1 MiB), `grain.files` (files up to 2 GiB), `grain.db` (a database of the person's own), encrypted, on every device of theirs |
| lets users who have it open play or talk together live (a two-player game) | **No** | frames between users' keys in the app, through the relays (`grain.relay`; `keep` holds one in the other's mailbox) |
| works on Ethereum, Arbitrum, Base or another EVM network: a wallet of several, an exchange's page | **No** | `grain.evm.provider`: Saltix gives the address and signs, the page reads and sends by the nodes it names ([An app on other EVM networks](evm.md)) |
| is a chat: commands and cards in Saltix, a home drawn from its spec | **Yes** | `ChatServer` with its paired key ([docs/chats.md](chats.md)) |
| takes payments for something it delivers | **Yes** | the program signs the invoice and delivers once `chat.paymentOf` finds the payment on chain ([payments](payments.md)) |
| pays someone other than the app's owner (a seller, a shop) | **Yes** | a server key the owner key certified (`grain cert`, for an app whose owner holds a key file): a developer key's invoice pays the owner only |
| keeps state shared between users beyond a session (a leaderboard, a shared list, bookings) | **Yes** | the program keeps it; users reach it through the chat |
| notifies users while the app is closed | **Yes** | notifications signed by a server key (`chat.notify`) |
| has a page for some people only (its team, a private circle) | **Yes** | `SignIns` checks who signed in against the registry ([check first, then render](agents/app.md#a-page-for-some-people-only-check-first-then-render)) |

**When a domain and a certificate do come in**: only when the page calls the program itself over HTTP
(`grain.signIn({ url })`, `fetch`). That endpoint is an HTTPS origin you run, named in the manifest's `connect` (a
sealed page reaches nothing else). A program that only answers the chat never needs one. A page-only app needs nothing
at all: `grain publish` puts its files into the network ([Publish](#publish-a-page) below). The rows that say **Yes**
are an app's program: its server is paired by a scan and answers the app's chat; which of the other rows wait for their
part of the network is [The network today](#the-network-today)'s to say.

## The lifecycle, as one checklist

1. **One app, one project, one key.** Each app has its own name on the network (the project's slug), its own folder
   and, where it has a program, its own key in that folder's `app.key`. Never reuse another app's key or slug, and
   never run a second program on a key that already has one (the SDK's example included: it is an app of its own): two
   programs on one key both answer in its chat, and the users see both. The app's name is bought by its first
   `grain publish`, for the account that signs it.
2. **Set up and pair.**
   - The SDK is not on npm yet: clone it, `npm install && npm run build`, and make the app's project beside it with
     `npx grain init ../<slug> --chat --slug <slug>` (a chat) or `npx grain init ../<slug> --slug <slug>` (a page; a chat
     joins it by `npx grain init . --chat` there), then
     `npm install` in the project, which links the SDK and the `grain` command from the checkout.
   - Then the key, by **pairing** (Saltix 24-app-studio [§3a](protocol/app-studio.md#3a-pairing-a-server-by-qr-code)),
     every session from `npx grain status`. Not `paired`: `npx grain pair` with the command from the app's page in
     Saltix (`--app`, `--owner`, `--genesis`; a project paired once keeps them, and in the app's own project its slug
     alone does: the owner is read from the chain) makes the program's server key on your computer
     (`.grain/pair.key`, owner-only, never printed, logged or sent), signs its word for the app, and shows a QR code
     (also `.grain/pair.html`), a link and a 6-digit code. The owner takes it in Saltix (0.4.18 or later): **opens the
     link on the phone that runs Saltix** — send it as text: an owner who reads your messages on that very phone
     cannot scan a picture it shows itself —, or scans the QR code from another screen (the phone's camera, or **My
     apps → Pair a server**); checks that Saltix shows the same code, keeps **Add this server** and confirms; `grain pair` watches the app's documents and writes `app.key` and `app.json` once they
     name the key (the offer renews itself while nobody scans). No key is copied at all, and nothing is asked of the
     owner but the scan. Paired, the project takes the app's own words where it has none — `grain.json`'s name and
     description, and `icon.png` —, as its owner gave them in Saltix: a version changes them only where you do.
     `npx grain doctor` names what is left, and what the next version would change of those words.
   - **An app is paired once it exists**: while its name carries none, `grain pair` says so and makes no key. The app
     is created in Saltix (Apps → Create → Mini-app), or by `npx grain publish` from its project.
   - **The paired key is all the app's chat needs**: the program started with it (`npm start`) reaches the network by
     itself and answers the app's users, and the app's own team, where `grain publish` proposes each version.
   - **A developer key made in Saltix** is retired: Saltix makes no new ones; one made before keeps working until the
     owner pairs a server in its place, and the server warns at start. (`grain app-key make` is not that key: on a test
     network with no phone it writes `app.key` for a server key file of this computer's own:
     [No phone, test network](#no-phone-test-network).) A host where no command runs is where the program's own first
     start runs `grain pair` once (its console shows the QR code). A coding agent never asks for a key, a token or an
     address it was not given.
   - **A page alone runs no program.** Published by a key file of this computer's own, it pairs nothing:
     `npx grain status` says `not_needed` and names the next step (`grain doctor`). **A page of an app its owner made
     in Saltix is paired all the same** — the paired key is what proposes each version
     ([below](#publish-from-a-computer-confirm-in-saltix)) —, and `grain status` says `unpaired`, with the command.
3. **Build.** A chat: `chat.json` (the commands; raise its `version` with every change) and their handlers in
   `chat.mjs`, tested end to end with `testChat` (`npm test`) ([docs/agents/app.md](agents/app.md)). A page: `public/`,
   with `@saltix/grain` for the bridge. Both: a page beside the chat, which Saltix keeps.
4. **Keep the standards.** `grain lint` checks — by the network's own rules, with nothing of the network asked —
   that its nodes would keep the app's package, and the Connect profile (`connect.json`, English and Russian, only the
   permissions the app uses), the icon (512 × 512, opaque, at most 64 KiB, drawn in Saltix's rounded square; `grain icon
   <picture> --out icon.png` makes one from any picture and names it, [icons](icons.md)) and the page: inside the safe
   area unless it declares
   `viewport-fit=cover` ([AGENTS.md](../AGENTS.md)), and a page for some people only checks first, then renders. Every
   card keeps the [card standard](agents/cards.md), which `assertCardStandard` checks in the tests.
5. **Try it.** A page: `npx grain dev` serves it with the simulator, which frames it as Saltix does at a phone's and the
   Galaxy Z Fold's sizes and holds it to Saltix's rules; a debug Saltix in the Android emulator opens the link it
   prints. It is a server: it runs until Ctrl-C, so a coding agent runs it in the background (or not at all) and checks
   with `--check`, which exits. `npx grain dev --check` drives the simulator headless in this computer's Chrome, Chromium or Edge: the Connect
   sheet, the page loading without errors, and at every size in both themes nothing tappable under the wallet's
   controls; screenshots in `.grain/check/`, exit 1 on an error. `npx grain dev --check --tap` then taps each of the
   page's buttons once, as a person would, and the buttons a tap brings up in their turn (at most 30 in all, in 40 s;
   those left are a warning): a tap that throws or asks Saltix for something it refuses is an error, one that changes
   nothing a warning (the page never leaves, and no payment is made). A chat: `npm start` in the project,
   then in Saltix tap the app in **My apps**: its home shows the commands, and an answer is marked "from <slug>,
   verified".
6. **Publish.** A page is a package the network keeps: `grain publish` seals `public/`, sets the name's record to the
   package with its keeping paid, brings the bytes to the nodes and opens the app back as a phone will
   ([below](#publish-a-page)); with nothing changed it publishes nothing. A chat is live while its
   program runs.
7. **Run the program where it stays up** (when the app has one): your computer while you test, then any small server
   with outbound internet, under a supervisor that does not restart it on exit status 78 (a key that cannot work).
   [Below](#run-the-program).
8. **Update and rotate.** A new command or text: change `chat.json`, raise `version`, restart. A new release of the
   program: raise `package.json`'s `version` (error reports name it), restart. A new name, icon or page: a new manifest
   version the owner approves (`grain publish`, or `chat.proposeUpdate` in the console). A new key, to rotate
   one or replace one that leaked or stopped working: `npx grain pair --new` on the computer, then **Replace the other
   servers** in Saltix, and no key travels. **Another computer** beside a paired one: `npx grain pair` on it, then
   `npx grain pair --deliver '<the link it shows>'` in the app's project on the paired one — the owner gets a card in
   the app's chat (Saltix 0.4.25 or later) with **Review and connect**, nothing to scan, and the new computer's
   `grain pair` finishes by itself once the owner confirms (a developer key made before pairing: remove it on the app's page once a
   server is paired in its place). The old key
   stops at the block that takes the change, its program exits with 78, and the new key in `app.key` starts it again.
   Requests sent meanwhile wait in the mailbox.

## Publish a page

**The network keeps the bundle**: `grain publish` seals `public/` and puts it from your computer straight into the
Saltix network — its nodes keep it, and every Saltix fetches it through its own relay, each piece checked against the
hash the chain names. No host, domain or certificate of your own, and no file to upload anywhere.

```sh
npx grain lint                     # the manifest, the icon, the page
npx grain icon logo.png --out icon.png   # the icon, once (grain.json names it)
npx grain doctor                   # where the project stands, what publishing it takes, the next step
npx grain publish --key owner.key  # the first time: the name is bought, the record set and paid, the bytes brought
npx grain publish                  # every next version: owner.key owns the name by then
```

That is the way of a key file, on a test network with no phone. **An app its owner made in Saltix** is published by
the same command with no key file at all: it shows a QR code, and its owner confirms the version in Saltix
([Publish from a computer, confirm in Saltix](#publish-from-a-computer-confirm-in-saltix)).

What `grain publish` does, in its order — each line it prints is one of these:

1. **The package.** `public/` is sealed into a bundle (the same bytes from the same files on any computer), and the
   chain's own code makes the package of the manifest's words, the icon and the bundle, and checks it as every node
   that will keep it checks it. A package the nodes would refuse is refused here, by the rule it breaks, before
   anything is paid.
2. **The name.** The app's name is `grain.json`'s slug. Yours already: nothing to do. Free: it is bought (10 SALT for
   8 characters or more), unless `--no-buy` says not to. Where the network sells names by protocol version 16, nobody
   can buy it first: whether it is free is looked up on this computer, its price is paid without saying which name it is
   for, and the name is taken a minute and a half later — by the same command, or by the next where this one was cut
   short: `.grain/purchases.json` holds what takes it until then, so do not delete it meanwhile. A purchase not finished
   within thirty days is over, and its price is the network's; one begun under another slug stays there, and each run
   names it. Another account's, reserved, or shorter than 8 characters (an auction, in Saltix): it says so, and nothing
   is sent.
3. **The record, and its keeping.** The name's record is set to the package, and the call carries what pays for its
   keeping: 30 days at the least, more with `--days N`. The price is the chain's own, read with a proof — 0.1 SALT a
   gibibyte in 30 days, a part of a mebibyte counted as a whole one —, and what the record already holds counts: an
   update inherits the days the version before had paid.
4. **The bytes.** The manifest, the icon and the bundle are brought through a relay to the nodes the network places
   them on, and the command waits until all of them hold the package (`--timeout` seconds, 240 unless told).
5. **The proof.** The app is opened back through another relay as a phone opens it: the record proven, the manifest
   held to it, every piece of the icon and the bundle to the manifest. Only then does it say **published**.

- **Nothing is paid for what would fail.** Before the name is bought the whole is counted — the name, the keeping
  and both fees, by the chain's own count — against what the account holds; and each transaction is judged by the
  network's own rule before it is signed.
- **Run it again and it goes on.** Each run reads where the chain stands: a name bought is not bought again, a
  record set is not set again, bytes the nodes hold are not brought again. A run cut short (Ctrl-C, a tool's
  timeout, a network that did not answer) is finished by the next.
- **Nothing changed, nothing sent.** The same `public/` and `grain.json` make the same package: where the network
  holds it, paid for and kept, `grain publish` says "nothing to publish" and exits 0. A change is the next version,
  and `grain.json` is written to say what was published — its `version` from the record's count, a sealed page's
  bundle by its hash and size —: commit it, and never raise the version by hand.
- **Its keeping.** `grain show` says the day an app is paid through and what 30 days more cost. A package whose
  days ran out is kept a week longer; `grain publish` then pays for 30 days more, its version as it was. **Anyone
  may pay for any app's keeping**, so an app its users want kept does not end with its owner: `grain fund` pays for
  30 days more of the project's app, `grain fund --slug <name> --days N` for N days of anyone's — the days asked are
  the days bought, and the app, its owner and its version stay as they are.
- **Taking it off.** `grain retire`, by the key file that owns the name: the record names no package from then —
  nobody opens the app, and the nodes keep it no more —, and the name stays the owner's with what its record holds of
  the keeping, for its next app (`grain publish` puts one under it again). `--release` gives the name up too: anyone may
  buy it once its cooldown is past, and what its record holds goes to the network. An app published to test something
  is taken off once the test is done — the Marketplace lists every public app. An app its owner made in Saltix is taken
  off there (the app's page: Danger zone → Delete for good).
- **Who signs, said first.** `grain publish` reads whose the name is and says who sets its record before anything is
  signed: its owner's Saltix, for an app made there ([Publish from a computer, confirm in
  Saltix](#publish-from-a-computer-confirm-in-saltix)); else a key file, which signs a first publish only when
  `--key` names it and later versions by itself, owning the name.
- **Exit status.** 0: published. 1: something to do, said in one line, with nothing sent that could not be carried
  out. 75: only the network is waited for (the keepers are still fetching): run `grain publish` again, or `grain
  show`.

**Hosted, if you want it.** A manifest whose entry is `hosted` names pages at an HTTPS origin you run; the network
then keeps the manifest and the icon, your site serves the pages and may change them at any time, and Saltix tells
users so.

**While you develop**, `grain dev` serves the page from your computer to the simulator and to a debug Saltix in the
emulator; a release Saltix never opens such a development origin.

### Where the bundle goes

This is the one account of it; the other pages link here ([apps](protocol/apps.md)).

- **To 8 nodes, chosen by the package's hash.** Every node computes the same choice from the same records: the
  nodes that offer space, ranked by the package's hash and their licenses' numbers — which nobody chooses —, at most
  one of a network and two of a country while there are others. On a young network with fewer nodes, all of them.
- **Through any relay.** `grain publish` gives the manifest, then the icon and the bundle, to the relay it reads
  through. The relay takes only what a record on the chain names and pays for, checks each blob against the manifest,
  and offers the package to its keepers, which fetch it piece by piece, each piece held to its hash. Nothing false is
  ever taken whole, and nothing is kept that no record names.
- **Phones** ask their own relay, which serves the package from its store or fetches it from the keepers; whichever
  way the bytes come, the phone checks every piece against the hash the chain names before it runs anything.
- **Repair.** A keeper that leaves is made up for by the next node of the same choice, which fetches the package
  from those that hold it; an app is safe while one keeper holds it.
- **`grain show` and `grain doctor`** say how many of the keepers hold the package, as the relay asked says it;
  `grain publish` says **published** only once all do and the app opened back whole.

### Publish from a computer, confirm in Saltix

This is the one account of it; the other pages link here ([grains §10](protocol/grains.md#10-for-developers)). An app
its owner made in Saltix (Apps → Create → Mini-app) is that account's, and the account's key never leaves the phone:
the computer its page is built on **proposes** each version, and the owner's Saltix sets it.

1. **Pair the project with the app, once**: `npx grain pair` with the command from the app's page in Saltix
   ([pairing](protocol/app-studio.md#3a-pairing-a-server-by-qr-code)). It writes `app.key`, a server key of this
   computer's own that the app's documents name — the key that signs every proposal from here. `npx grain status`
   says `paired`. Paired, the key greets the network once, so that the owner's Saltix can reach it in the app's
   chat: `grain pair` says whether it has (in a project paired earlier, `npx grain pair` again says "nothing to do"
   and greets).
2. **`npx grain publish`** makes the package — carrying on the key that signs the app's documents, which it reads
   of the chain and writes into `grain.json` (`app_key`) — and an offer its paired key signs: the app's name, the
   package the name carries now, and the next package's manifest. The offer reaches the owner **one way at a
   time**, and the command says which, with what the version's keeping will take from the owner's account:
   - **in the app's chat**, where the chat reaches this computer: the owner's Saltix (0.4.19 or later) says hello
     to a computer paired with an app — where the owner's account signs with a PIN or a signing device, they tap **Introduce this phone** in the app's chat once —, and from then on the command — connected to a relay as the paired
     key for as long as it runs, with no program to keep running — sends the offer there as a card. It says that
     the update waits in the app's chat, and shows no code;
   - **by a QR code** where it does not — an older Saltix, or a chat that has not said hello to this computer yet —
     and where `--code` asks for one: in the terminal and in `.grain/publish.html` for a browser, with the link
     under it.
3. **The owner confirms it in Saltix**: **Review and approve** on the card in the app's chat, or the code scanned
   (0.4.18 or later: the phone's camera, or the scanner in Saltix). Both open one sheet. Saltix reads the offer by
   the chain's own client, reads the name of the chain, and shows what the version changes — a page where the app
   had none, new code, other servers it may reach, its name, what it asks for —, which paired server proposes it,
   and what confirming costs. One confirmation — the PIN, or a signing device's own screen — sends one transaction
   that sets the package under the name with its keeping.
4. **`grain publish` goes on by itself** once the name's record carries the package: it brings the bytes to the
   nodes that keep them and, with them, the app's documents — its server keys, who may use it —, opens the app back
   through another relay, and says **published**. Saltix says so too, on the same sheet, with the app to open, and
   the card in the app's chat then says that the version is published and offers nothing more.

- **It waits with no end**, proposing again every 30 minutes while nobody confirms — the same card replaced in the
  app's chat, or a new code —; Ctrl-C stops it, and the next run goes on from the chain: a version confirmed
  meanwhile is brought at once, and a card an earlier run left is replaced by the next proposal or told what became
  of its version (`.grain/proposed.json` holds which cards those are, nothing else). `--no-wait` proposes and exits
  75. A coding agent runs it in the background, tells the person where the version waits — the app's chat, or the
  code it shows them —, and never asks for a key.
- **Nothing is bought, sent or paid from the computer**, and no key of the owner's account is on it. A card or a
  code from a computer that is not paired with the app proposes nothing: Saltix takes a card only from a key the
  app's documents name, and says of such a code that it offers nothing to confirm.
- **What it says instead**, each with what to do: the app is not made yet (make it in Saltix first); this
  computer holds no key of the app, or the app names it no more (`grain pair`); `grain.json` names another `app_key`
  than the app has (remove the line — a version that named another key would end every document of the app); the
  app says more of itself than a QR code carries — its names and descriptions in every language ride in the offer,
  and a code holds 2 048 characters of it where a card holds the whole — while the app's chat does not reach this
  computer yet (the owner opens the app in Saltix 0.4.19 or later once, then `grain publish` again; or shorten
  them, or drop a language, for a code).
- **`grain doctor`** says which of the two ways a project is published by — its owner's Saltix, or a key file — and
  the next step, by the same rule `grain publish` goes by.

### No phone, test network

This is the one page that walks the way without a phone; the others link here. On Saltix's test network an app is
published from a key file of this computer's own, the `owner.key` `grain init` wrote. The app is then that key's
account's.

1. `npx grain doctor`: before the first publish it says what publishing takes — the name's price, the keeping for 30
   days, what `owner.key`'s account holds — and the next command.
2. `npx grain faucet --wait`: test SALT for `owner.key`'s account from the test network's faucet, 100 SALT an address
   in an hour (and ten grants an hour for one computer's network): enough for a name, its app's keeping and the fees.
3. `npx grain publish --key owner.key`: it says which account will own the app, buys the name, sets the record with
   30 days of keeping, brings the bytes and opens the app back. Later versions are signed by `owner.key` without
   `--key`: **a key file signs by itself for a name its account holds**. This first publish is the one command that
   names `--key owner.key`.
4. `npx grain show`: what the chain holds of the app, each fact proven — its owner, version and package, the day its
   keeping is paid through, how many keepers hold it.

A key that is kept elsewhere — a keychain, a secrets manager, a CI's secret — needs no file: every command that
takes `--key` reads it through a descriptor too, `npx grain publish --key <(your command that prints it)` (or
`--key /dev/fd/3`), once, and nothing of it is written to a disk or named on a command's line. A key *file* must be
its owner's alone (`chmod 600`).

**How long it takes.** The chain makes a block about three times a second and a block is final at once, so a
transaction is applied within a second or two; a first publish — two transactions, the bytes brought, the keepers
waited for, the app opened back — takes about twenty seconds for a small page (the test network's first, on
2026-12-02: 19 s; its next version 16 s; a run with nothing changed 2 s). A coding agent runs it as any command;
where the network is slow it exits 75 and is run again.

## Run the program

- **On your computer**: `npm start` in the project. The app answers while it runs; requests sent while it is off wait
  in the mailbox up to 7 days.
- **On a server**: any small Linux machine with Node 20 or newer and outbound internet; nothing to open in its
  firewall. Put the SDK's checkout and the project side by side there as on your computer (the project links the SDK
  from `../saltix-grains` while it is not on npm): `npm install && npm run build` in the checkout, `npm install` in the
  project. Then run `server.mjs` under a supervisor. With systemd, the key as a credential and the store in a state
  directory ([docs/agents/app.md](agents/app.md#ship) has the whole unit):

  ```ini
  [Service]
  ExecStart=/usr/bin/node /opt/<slug>/server.mjs
  LoadCredential=app-key:/etc/credstore/<slug>.app-key
  Environment=SALTIX_APP_KEY_FILE=%d/app-key
  StateDirectory=<slug>
  Restart=on-failure
  RestartPreventExitStatus=78
  ```

- **Exit status 78** means restarting cannot help: the key was replaced or revoked, the app retired, the test network
  reset, or `chat.json` changed under a version already served. Its log says what to do
  ([When it does not start](first-app.md#when-it-does-not-start)).
- **One program per key.** Moving it to a server means pairing the server there (`grain pair` on it, **Add this
  server**), then removing the old key in Saltix and stopping the program on your computer.

## Where to look

- [AGENTS.md](../AGENTS.md): the rules, and the first steps of a coding agent given Saltix's brief or a key.
- [docs/first-app.md](first-app.md): the first app in ten minutes, building with a coding agent, when it does not start.
- [docs/agents/app.md](agents/app.md): the whole path for a coding agent, the rules every app follows, error reports.
- [docs/protocol/](protocol/README.md): the protocol as an app needs it.
- The app's **console** in Saltix (the app's chat, for its team): errors arrive there as reports; long-press one,
  then **Copy for an AI agent**.

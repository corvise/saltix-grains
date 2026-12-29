# AGENTS.md

Rules for coding agents, and the people working with them: building an app for Saltix with these SDKs, and working on
this repository (saltix-grains: the grain SDKs, the simulator and the `grain` command line). `CLAUDE.md` points here.
Read [docs/how-it-works.md](docs/how-it-works.md) first: what a mini-app is made of, what runs where, whether an app
needs a server, and every step from an empty folder to a published app as one checklist. Three pages go on from this
file, and the protocol has pages of its own:

- [docs/agents/app.md](docs/agents/app.md): building an app, from pairing its server (`grain status`, then `grain pair`
  with the command from the app's page in Saltix — the app, the owner's address, the network, all public — whose QR
  code the owner's Saltix scans, compares and confirms; never ask anyone for a key, a token or an address they did not
  give you) to an app that runs, is tested and ships; the rules every app follows; how to act on an error report pasted
  from Saltix's console.
- [docs/agents/sdk.md](docs/agents/sdk.md): working on the SDK: the repository's map, its commands and tests, the golden
  vectors, and how a change lands.
- [docs/agents/cards.md](docs/agents/cards.md): the card design standard as rules for every card an app sends (a status
  first, at most 6 actions, short labels, destructive names, choices and polls, answering every tap), checked with
  `assertCardStandard`. The SDK's own cards keep it too: an error report (`chat.report`) is titled "Error · TypeError"
  (at most 60 characters, cut at a word), has at most 8 rows of fields, and carries the rest — the other fields, the
  full message, the stack — in its text, so the copy for an AI agent loses nothing.
- [docs/protocol/](docs/protocol/README.md): the Saltix protocol as an app needs it, the reference under every rule
  here: the manifest, the bridge and the page's frame, sign-in and member proofs, invoices, chats and cards, the app
  studio and pairing a server, Saltix Connect and its profile, relays, the wallet interface, addresses and amounts. Each
  page names the specification it reflects (`12-grains §5.4` is [grains.md § 5.4](docs/protocol/grains.md#54-relays-real-time-between-users))
  and the protocol commit it was read at. The protocol's own repository is not public: read these pages, and the
  golden vectors in [vectors/](vectors/README.md), which are its bytes and win over any page.

## Quick path: a page-only app

A page that works on its own (a game, a tool; what it keeps of each person in `grain.storage`, `grain.files` and
`grain.db`, in that person's own cloud) needs no server and no
hosting: the network's nodes keep it, and nobody can switch it off. **Whose the app is decides how it is published.**
An app its owner made in Saltix is published by this computer's paired key, each version confirmed on the owner's
phone: [Start here](#start-here-saltixs-brief-or-the-pairing-command), below. With no phone, on a test network, a key
file of this computer's own owns the app and nothing is paired: from an empty folder to an app published in the
network, every command and nothing else:

```sh
git clone https://github.com/corvise/saltix-grains.git && cd saltix-grains && npm install && npm run build
npx grain init ../<slug> --slug <slug> --name "<Name>" && cd ../<slug> && npm install   # --name-ru "<Имя>": its Russian name
npx grain status                 # not_needed: a page a key file publishes has nothing to pair (unpaired: its owner made it in Saltix)
npx grain dev --check --tap      # write public/, then this; it exits: the Connect sheet, every screen, both themes, each button tapped
npx grain icon --monogram <L>    # or grain icon <picture> --out icon.png
npx grain lint && npx grain doctor   # what is left; before the first publish, what it takes: the name, its keeping, the fees
npx grain faucet --wait          # the test network: test SALT for owner.key's account
npx grain publish --key owner.key    # the first time; every next version: npx grain publish
```

**The slug is the app's name on the network**: people open the app at its address, `my-shop.salt` for `my_shop`. 1 to
32 of `a-z`, `0-9` and `_`, a letter first — **8 characters or more**, which the first `grain publish` buys at once for
10 SALT (a shorter name is sold by auction, in Saltix, and `grain publish` says so). No hyphens: a name's `_` is the `-`
of its address.

**`npx grain dev` without `--check` is a server**: it serves the simulator until Ctrl-C, for a person to look at in a
browser, and never returns. A coding agent runs it in the background (and stops it after), or not at all: it checks
the page with `npx grain dev --check --tap`, which exits 0, or 1 with what is wrong.

Run `grain publish` again with nothing changed and it says "nothing to publish" and sends nothing; a change to `public/`
or `grain.json` makes the next version. `grain publish` takes about twenty seconds and exits 0 published, 1 when
something is to do (said in one line, with nothing sent that could not be carried out), 75 when only the network is
waited for — then run it again: it goes on where the chain stands and pays nothing twice. `grain doctor` says where
the project stands and the next command, with the same three statuses
([its exit statuses](README.md#grain-doctor-where-a-project-stands-and-its-exit-status)); `grain show` what the chain
holds of the app. **What is on the network today** is this path, a page with no server; an app's own word on
who serves it and who may use it: `grain configure` and `grain access`, documents the app's key signs
([apps §5](docs/protocol/apps.md#5-documents)); a server of the app's own, paired by a QR code its owner scans
(`grain pair`); and **a version confirmed in its owner's Saltix** — for an app its owner made in Saltix, `grain
publish` proposes it in the app's chat in the owner's Saltix, or shows a QR code the owner scans; the owner confirms,
and the command goes on by itself
([below](#building-an-app-safe-by-default-full-screen-only-with-viewport-fitcover)). **An app's chat with its users** is there too: the
app's program, started with the paired key, reaches the chain by itself and answers them. Payments, the notifications
of a page and the Connect profile are being moved onto it: [The network today](docs/how-it-works.md#the-network-today) says which, and a command whose
part has not moved says so when it is run. The rest of this page, and of [docs/agents/app.md](docs/agents/app.md),
about servers, keys and pairing is for an app with a program.

## A site, not an app

Pages to read — a shop's, a person's, a project's news — are a **site of the network**: opened in Saltix's browser at the
name's own address, `my_shop` at `my-shop.salt`, with no domain, no hosting and nobody to switch it off. A site has no
wallet's bridge: what pays, signs or keeps a person's data is an app. The whole of it is
[docs/protocol/sites.md](docs/protocol/sites.md); the path is an app's, one flag apart:

```sh
npx grain init ../<slug> --site --slug <slug> --name "<Name>" && cd ../<slug> && npm install
npx grain lint                       # write public/, then this: every link that leads to no file, what a site may not load, and its address
npx grain faucet --wait              # the test network: test SALT for owner.key's account
npx grain publish --key owner.key    # the first time; every next version: npx grain publish
```

- A path is a file of `public/`: `/about` is `about.html`, `/shop/` is `shop/index.html`. Link from the root, without
  `.html`.
- Everything is the site's own: no CDN, no script, style or font of another host, no frame (link to a video or a map),
  no form's `action` (a script reads the form and asks an origin of `entry.sealed.connect`).
- **`npx grain dev` is a server**: it serves the site at http://localhost:8090, by the browser's own rules, until Ctrl-C,
  and never returns. A coding agent runs it in the background (and stops it after), or not at all: what a site gets wrong
  is `npx grain lint`'s to say, which exits. Look at the pages on a 360 px width, light and dark; `--check` is an app's.
- It opens in Saltix for Android 0.4.90 and later, and in any other browser by its link alone, through Saltix's web
  version, where nobody signs in and no wallet answers ([sites §9](docs/protocol/sites.md#9-in-any-browser)): say so to
  the person, and give them the link for a card or a post.

## Start here: Saltix's brief, or the pairing command

Saltix offers **Copy a prompt for an agent** beside each app's pairing command: the app's name, its name on the
network, its form, its network and these steps, in English, with a line saying which language to answer the person in,
and never a key ([the brief](docs/first-app.md#building-with-a-coding-agent)). The **pairing command** is
`grain pair --app <slug> --owner <address> --genesis <16 hex>` (Saltix 24-app-studio
[§3a](docs/protocol/app-studio.md#3a-pairing-a-server-by-qr-code)): three public facts, which the chain holds for
every app, and nothing else. A string that starts with `salarium-app:1:` is a **developer key** made before pairing
([§3](docs/protocol/app-studio.md#3-the-developer-key), retired: step 5). Whichever you were given, an app is waiting
for you — one its owner made in Saltix, whose account's key never leaves their phone: **this computer proposes, the
owner confirms**. Twice you wait for the person: to pair this computer, with a QR code you show them (step 3); and
for each version you publish, which waits for them in the app's chat in their Saltix, or as a code you show them
(step 4).

1. **Read [docs/how-it-works.md](docs/how-it-works.md)**, then come back. Whether the app needs a program at all is
   its table [Do I need a server?](docs/how-it-works.md#do-i-need-a-server), in short:

   | The app | A program? |
   |---|---|
   | a page that works on its own (a game, a tool; what it keeps of each person in their own cloud: `grain.storage`, `grain.files`, `grain.db`) | no |
   | users who have it open together, live (`grain.relay` frames between them) | no |
   | a chat; payments it delivers on; state shared between users; notifications while it is closed; a page for some people only | yes: `ChatServer`, which connects out to the relays (no domain, open port or certificate) |

2. **Get the SDK and make the app's own project beside it**:
   `git clone https://github.com/corvise/saltix-grains.git && cd saltix-grains && npm install && npm run build`, then
   `npx grain init ../<slug> --slug <slug>` — a page (a chat and no page: `--chat`; a chat beside a page:
   `npx grain init . --chat` in the page's project) — and `cd ../<slug> && npm install`, which links the SDK and
   the `grain` command from the checkout (the SDK is not on npm yet).
3. **Pair it, every session from `grain status`** (Saltix 24-app-studio
   [§3a](docs/protocol/app-studio.md#3a-pairing-a-server-by-qr-code)). `npx grain status`: `paired`, go on (a page
   alone that a key file of this computer's own publishes says `not_needed`:
   [the quick path](#quick-path-a-page-only-app)). Anything else: `npx grain pair` with the
   fields of the command from the app's page (`--app`, `--owner`, `--genesis`; a project paired once keeps them, and in
   the app's own project its slug alone does: the owner is read from the chain), in the background, or
   `npx grain pair --no-wait` and then `npx grain pair` to wait. **An app is paired once it exists**: while its name
   carries none, `grain pair` says so and makes no key — the person creates the app in Saltix (Apps → Create →
   Mini-app), or `npx grain publish` does from its project. **Show the person its QR code (the terminal's, or
   `.grain/pair.html`) and the 6-digit code, and wait**: they scan it with Saltix (the phone's camera, or the app's
   page there: Servers → Scan), check that Saltix shows the same code, keep **Add this server** and confirm.
   `grain pair`
   watches the app's documents and writes `app.key` and `app.json` once they name the key, renewing the offer while
   nobody scans (no second command); the key is made on this computer and never leaves it. Paired, `grain.json`
   takes the app's own name, description and icon where the project has none — its owner gave them in Saltix —, so
   that a version changes them only where you do. Then `npx grain doctor`
   names what is left. **The paired key is all an app's program needs to
   answer in the app's chat** (step 8): its users' (Saltix 0.4.22 or later), and its own team's, where `grain publish`
   proposes each version (step 4). **Never ask the person to paste, type or send a key.** **Never ask the person for a key, a token or an
   address they did not give you**: the command on the app's page holds everything the computer needs; when a field is
   missing, say which and where it is.
4. **Build the page, and publish each version by its owner's confirmation**
   ([how it goes](docs/how-it-works.md#publish-from-a-computer-confirm-in-saltix)). `npx grain dev` shows the page as
   Saltix frames it and `npx grain lint` says what would stop it. Then `npx grain publish`, in the background (or
   `--no-wait`, which proposes and exits 75): it makes the package and proposes the version to its owner, one way at
   a time, and says which. **In the app's chat**, where the owner's Saltix (0.4.19 or later) has reached this
   computer there: the command says that the update waits in the app's chat — tell the person to open that chat in
   Saltix and tap **Review and approve**. **By a QR code** where it has not, or where `--code` asks for one — the
   terminal's, or `.grain/publish.html`. **Show the person the code and wait**: they scan it with Saltix. Either
   way they read what the version changes and what its keeping costs, and confirm; the command then brings the
   files to the network by itself and says `published`, and the app opens in their Saltix by its name. It proposes
   again every 30 minutes while nobody confirms — the same card replaced, or a new code —, and a later run goes on
   from the chain. **Nothing is paid from this computer**, and no key of
   the owner's account is ever on it: never ask for one "to publish faster" — a key file (`--key`) signs only for an
   app that key's own account holds, on a test network with no phone.
5. **A developer key made in Saltix is retired.** Saltix makes no new ones (24-app-studio §3, 2026-10-28): a host
   where no command runs is where the program's own first start runs `grain pair` once, its console showing the QR code
   as any terminal does. What is retired is the key a person copied out of Saltix, not the file a server runs with:
   `grain pair` writes `app.key`, and so does `grain app-key make` on a test network with no phone, for a server key
   file of this computer's own that the registry names ([docs/chats.md](docs/chats.md#from-a-paired-key-registered)).
   One made before keeps working until its owner pairs a server in its place, and the server says so at start. If one
   reaches you anyway, read only its public parts: `salarium-app:1:<hrp>:<genesis>:<slug>:<secret>`, `hrp` the network
   (`tsalt`: Saltix's test network; `dsalt`: a development network; `salt`: the main network), `genesis` the
   first 8 bytes of its genesis hash in hex, `slug` the app, by its name on the network. The last part, 64 hex characters, is
   the secret: never print, repeat, log or quote it, nor the whole key; `npx grain app-key --file app.key --offline`
   prints the public parts, never `cat` the file. A key pasted into the chat is in the conversation's history now: write
   it to `app.key` with `(umask 077 && cat > app.key)` without repeating it, and once the app runs ask the person to
   pair this project instead (`grain pair --new`, then **Replace the other servers**) and to remove the old key in
   Saltix (the app's page, **Servers**; a Saltix from before: a long press on the app, then Program, **Replace key**).
6. **One app, one key, one program.** The key is this app's alone and runs one program: the app's own project. Never
   run the SDK's example (`npm run example`) or any other program with the key of an app that already has a program,
   and never reuse another app's key or slug: two programs on one key both answer in its chat. The example is an app of
   its own.
7. **Keep keys out of git.** `grain pair` and `grain init` write a `.gitignore` that names `app.key`, every `*.key` and
   `.grain/`; before the first commit, see that `git status` shows no key file.
8. **A program, where the app needs one**: test the chat on this computer first (`npm test`), then `npm start` in the
   paired project: it reaches the network by itself and logs `{"event":"ready",…}`, and from then on the app's chat in
   Saltix is answered — while the program runs, so it stays up somewhere
   ([run the program](docs/how-it-works.md#run-the-program)). What waits for its part of the network: payments it
   delivers on, and what a page asks of its program (`grain.chat.open`, `grain.relay`, notifications), which Saltix
   answers with 4200 today — say so to the person, and never work around it. Then ask the person what the app should do. [docs/agents/app.md](docs/agents/app.md) is the whole path from there, and
   [the lifecycle](docs/how-it-works.md#the-lifecycle-as-one-checklist) every step to a published app: one app per
   project, pair, build, the standards, the simulator, publish, run the program, updates and key rotation.

## Building an app: safe by default, full screen only with viewport-fit=cover

Saltix lays an app's page inside the safe area; full screen only with viewport-fit=cover: then pad by grain_info.safe_area, keep tappable content clear of grain_info.controls, test at 475×751, 704×932 and 932×704 dp in grain dev (saltix-grains AGENTS.md).

That line closes every report Saltix copies for an AI agent. In full (Saltix 12-grains [§5](docs/protocol/grains.md#5-the-bridge), [§7](docs/protocol/grains.md#7-security-of-the-container), bridge version 3):

- **Saltix opens every app as a full app**, its controls floating in the top right corner — `⌄ | ⋯` for an app of the
  network, which Saltix keeps running, `⋯ | ✕` for a draft —, and lays the page out as browsers do.
- **Inside the safe area, by default.** A page that says nothing about insets is drawn below the status bar, the
  cutout and a 56 px band that holds the controls, above the navigation bar or gesture area and the keyboard, clear of
  rounded corners. Nothing of the system or the wallet is ever over it, so it needs nothing else; the band takes the
  page's colour ([below](#building-an-app-what-a-page-gets-from-saltix-and-what-it-does-not)).
- **Edge to edge only with `viewport-fit=cover`**: `<meta name="viewport" content="width=device-width,
  initial-scale=1, viewport-fit=cover">`, the web's own declaration (Safari on iOS reads it too). The page is then
  drawn under the status bar and the navigation bar (never under the keyboard), and keeps its text and controls inside
  the safe area itself. **Saltix sets the CSS variables on `:root`**: `--saltix-safe-top`, `--saltix-safe-bottom`,
  `--saltix-safe-left` and `--saltix-safe-right` in pixels (`grain_info.safe_area`), kept current when the phone turns,
  unfolds or folds and when a keyboard opens. Pad by them; backgrounds may run under the bars. `grain.layout()` (from
  `@saltix/grain`) sets the same values where Saltix does not, and says on the console when a page asks for them
  without declaring `viewport-fit=cover`. Its values sit below Saltix's, in a stylesheet of the page's own, so Saltix's
  always win, its later changes too, and `stop()` takes away only what `grain.layout()` set. **Never write these
  variables into `:root`'s inline style** (`document.documentElement.style.setProperty`): an inline value beats
  Saltix's and stays as it was when the phone turns, unfolds or opens a keyboard.
- **The wallet's controls float in the top right corner** — `⌄ | ⋯`, or `⋯ | ✕` for a draft, in the same box —: over an
  edge-to-edge page, `grain_info.controls`
  and `--saltix-controls-top`, `--saltix-controls-right`, `--saltix-controls-width`, `--saltix-controls-height` (a box
  of 96 × 48, 8 px from the right inset and 4 px below the top one; CSS px equal dp); inside the safe area they sit in
  the band, `controls` is null and the variables 0. **Never put anything tappable under them.** A top bar's title stops
  short of them (`padding-right: calc(var(--saltix-controls-right) + var(--saltix-controls-width) + 8px)`), or the bar
  starts below them (`top: calc(var(--saltix-controls-top) + var(--saltix-controls-height))`).
- **`env(safe-area-inset-*)` is not the contract** in a wallet: Android's WebView reports at most a cutout. Read the
  variables (or `max()` of a variable and its `env()`).
- **No close button of your own.** ⌄ minimizes the app and **Close** is the first row of ⋯'s sheet (✕ closes a draft);
  the system's Back goes through your page's own history first, then minimizes the app (a draft: closes it). ⋯ opens
  the wallet's sheet for the app, never inside your page.
- **Your app keeps running until it is closed.** Minimized, left for a chat or a link, or by Back, its page runs on,
  told `visibility {visible: false}`: drawn nowhere and touched by nobody, its camera and microphone ended, what it asks
  of the person (a payment, a signature, a sheet) waiting until it is shown again. Shown again by any way, it is told
  `visibility {visible: true}` and is as it was — never loaded anew. Pause what needs the screen (an animation, a game's
  clock) on the first and resume on the second. Close, `grain.close()`, the person's list of running apps or Forget end
  it; at most four run at once (a fifth ends the one shown longest ago), and a phone short of memory ends the hidden
  ones. Its sound is one of the phone's: a voice note, a recording or a call pauses it, and their end resumes it.
- **`grain.setHeader("#rrggbb")`** names the colour at the top of your page: the wallet draws its band, the status
  bar's icons and its controls to contrast with it. It holds until the next call: call it again when your theme changes.
- **Outside Saltix the variables fall back by themselves**: an older Saltix (bridge 1–2, and 0.1.53) draws its header
  above the page, so the safe area and the controls are 0; a plain browser gives its own insets (`env(safe-area-inset-*)`).
- **Test at 475×751, 704×932 and 932×704** (the Galaxy Z Fold's sizes), on a 360×780 phone, one on its side and the
  iPhone-like screen in the simulator `grain dev` prints, light and dark: it frames the page as Saltix does, in both
  ways, and says which. `grain dev --check` does it headless in the Chrome, Chromium or Edge of this computer and exits
  1 on an error (something tappable under the controls, a page that throws or does not load, a Connect profile a
  wallet refuses), with a screenshot of every screen in `.grain/check/`; `--check --tap` also taps each button once and
  fails on a tap that throws or asks Saltix for what it refuses (a tap that changes nothing is a warning; the page
  never leaves, and no payment is made). `grain lint` warns about a page that declares `viewport-fit=cover` and reads no inset
  (`cover-without-insets`), and about a bar pinned to the top of such a page whose rule keeps clear of nothing
  (`full-screen-top-bar`).

A sealed app's bundle (`grain bundle`, and `grain publish`, which bundles first) is the same bytes from the same files on
any computer and any Node (files stored, never deflated, in the form every node checks; at most 16 MiB for the network to
keep it): rebuild it in CI and fail when `grain.json` changes; never edit `entry.sealed` by hand.

**A page needs no server and no hosting: `grain publish` puts it into the Saltix network.** It seals `public/`, has
the chain's own code make the package and check it as every node will, buys the app's name where it is free, sets the
name's record to the package with its keeping paid — 30 days unless `--days` says more, what the record already holds
counted —, brings the bytes through a relay to the nodes that keep them, and opens the app back through another relay
as a phone opens it ([Publish a page](docs/how-it-works.md#publish-a-page), [apps](docs/protocol/apps.md)). It says
which account owns, or will own, the name before anything is signed, counts the whole cost against what the account
holds before the name is bought, and has each transaction judged by the network's own rule before it is signed:
nothing is paid for what would fail. **Each run reads where the chain stands and goes on from there** — a name bought
is not bought again, a record set is not set again, bytes the nodes hold are not brought again —, so a run cut short
is finished by the next; with nothing changed it says "nothing to publish" and sends nothing. The version is the
record's count: `grain publish` writes it into `grain.json` — never raise `version` by hand. It writes `app_key`
there too, the public key that signs the app's documents (its server keys, who may use it: `grain configure`,
`grain access`) — the publishing key file's own unless the file names another; commit it, and never set it to a key
the user does not hold: a new key ends every document the app has. An app's documents go with it to each next
version: `grain publish` brings them to the new package's keepers.
Never set up hosting, a CDN, a domain or a certificate for a page, and never ask the user for one.
**A key file signs only when `--key` names it, or by itself for a name its account holds**
([No phone, test network](docs/how-it-works.md#no-phone-test-network)): `--key owner.key` goes on the first
`grain publish` only, and the commands the tools suggest never name it after.
**An app its owner made in Saltix is published by its owner's confirmation, with no key of the account on the
computer** ([Publish from a computer, confirm in Saltix](docs/how-it-works.md#publish-from-a-computer-confirm-in-saltix)):
the owner makes the app in Saltix (Apps → Create → Mini-app), the project is paired with it once (`grain pair`), and
`npx grain publish` then proposes each version by an offer this computer's paired key signs, one way at a time. **In the
app's chat in the owner's Saltix** (0.4.19 or later), where that chat reaches this computer — Saltix says hello to a
computer paired with an app; where the owner's account signs with a PIN or a signing device, they tap **Introduce this phone** in the app's chat once —: the
command says that the update waits there, and the owner taps **Review and approve**. **As a QR code** where it does not, or where `--code` asks for one — in the terminal, and
`.grain/publish.html` for a browser: **show the user the code and wait**, and they scan it with Saltix (0.4.18 or
later). Either way they check what Saltix shows — what the version changes, which server proposes it, what its
keeping costs — and confirm; the command, watching the name's record, then brings the bytes and the app's documents
and opens the app back. It waits with no end, proposing again every 30 minutes: run it in the background, or with
`--no-wait` (it proposes and exits 75) and again once the user confirmed. An app that says much of itself in many
languages fits no code: it is proposed in the app's chat alone, and the command says so. It says so, with what to do, where the app is not made yet, where this
computer is not paired with it, and where `grain.json` names another `app_key` than the app has (remove the line:
`grain publish` writes the app's own). **Never ask the user for a key, and never make an `owner.key` for an app its
owner made in Saltix.** **An app's keeping is paid by the day**: `grain show` says the day it is paid through and what
30 days more cost, a package past its last paid day is kept a week longer, `grain publish` then pays for 30 days
more, and **anyone may pay for any app's keeping** — `grain fund` (30 days more of the project's app; `--slug <name>
--days N` for anyone's), which is why nobody can switch a published app off. Say so to the user rather than promise
that an app is kept for good: it is kept while somebody pays for it. **Its owner takes it off**: `grain retire` (the
name kept for its next app; `--release` gives the name up too) — and **an app published to test something is taken
off once the test is done**: what is public on a network is what its people see in their Marketplace.
A manifest whose entry is `hosted` is for a page the user hosts at their own origin, on purpose.

**The icon** is a 512 × 512 opaque PNG, sRGB, no metadata, at most 64 KiB, its mark inside the keyline circle
(5/12 of the side from the centre), the background full bleed (Saltix cuts the rounded square, corners 0.26 of the side):
make it with `grain icon <picture> --out icon.png` from any PNG or JPEG (it names it in `grain.json`), or, with no
picture yet, `grain icon --monogram <letter>` (a letter or two on a colour), look at the preview it writes, and never
draw rounded corners, transparency or a border yourself ([docs/icons.md](docs/icons.md)).

A top bar that keeps clear on an edge-to-edge page, as the page `grain init` makes has it:

```css
header {
  position: sticky; top: 0;
  padding-top: max(var(--saltix-safe-top), var(--saltix-controls-top));
  padding-left: calc(16px + var(--saltix-safe-left));
  padding-right: max(calc(16px + var(--saltix-safe-right)), calc(var(--saltix-controls-right) + var(--saltix-controls-width) + 8px));
}
header h1 { min-height: max(48px, var(--saltix-controls-height)); display: flex; align-items: center; }
main { padding-bottom: calc(16px + var(--saltix-safe-bottom)); }
```

The `grain` command line needs no node and nothing configured: `grain publish`, `grain fund`, `grain retire`, `grain
show`, `grain doctor` and `grain faucet` read the Salarium chain through the network's relays by the chain's own client, which checks every
answer — a header by the committee's certificate, a record by its proof, a transaction by its receipt — so that no
relay's word is taken. A release of the SDK is of one network, as a build of Saltix is: its entry points, each pinned
by its certificate, are in the package only obfuscated, tried in an order drawn anew each run, and a relay that does
not answer is passed over for the next. When the relays answer for another network than the release was made for —
a test network begins again under a new genesis with new relays —, the command says that **this release of the SDK is
behind the network**: update the SDK (`git pull && npm install && npm run build` in its checkout) and run it again.
`--relay wss://host:port/#<sha256>` names a relay of your own choosing, pinned by its certificate; a value that cannot
be a relay is refused at once (exit 78). **Never write a relay's address into an app's code, docs or configuration**:
the SDK carries no list of relays in the clear (a list lets a censor block them all).

**Every app ships a complete Connect profile, and asks only for what it uses.** The first time someone opens an app,
Saltix shows its Connect sheet (Saltix 19-connect [§12](docs/protocol/connect.md#12-the-connect-sheet)): "Saltix
Connect", the app's identity, its profile "in its own words", then a row for each permission the manifest asks for, and
Continue. The profile is `connect.json` (`grain init` writes one): a tagline that says what the app is, what it does,
highlights that are facts (not slogans), and what it keeps about a user and for how long (required when `grain.json`
asks for `address` or `storage`), in English and Russian. `grain lint` fails without it and checks every rule; it warns
about a permission nothing in the app's sources uses: drop it. `grain init`'s `connect.json` describes its counter:
`grain lint` warns while it does (`connect-template`), and `grain profile` refuses it. `grain profile` sets it in the
registry (a QR code for the owner's Saltix, or the key file that owns the app). Its links are the app's own: a link to
an example domain (`.example`) is refused, as it leads nowhere. How to write one:
[docs/agents/app.md](docs/agents/app.md#the-connect-profile-connectjson). Websites and DApps use the same standard to
sign their users in: [docs/connect.md](docs/connect.md) (`@saltix/connect`). **A page renders the connected state from
the client's `connected` event the moment it fires, in the same tab, and the client confirms the login to the wallet**
(19-connect §14, the owner's reference standard, 2026-10-21): a page that still shows its QR code after `connected`, or
whose Open Saltix link unloads the page (a new tab, or the https link navigated in an Android tab: use `offer.app`),
is wrong; the checklist is [docs/connect.md §6](docs/connect.md#6-connection-feedback-the-page-shows-and-confirms). A Connect grant a page opened is for display only: a
bearer artefact that answers no server's challenge, so a server never takes it as a login. A site with a session of its
own signs its visitors in by the **server-held mode** (19-connect §15): the server makes the offer's keys and checks the
login itself with `@saltix/connect/server` (`createServerConnect`: `offer`, `take`, the offer spent once), the page is
its courier (`createConnect({server})`), and `packages/connect/example` is a whole site to copy; never a hosted check
as the only way ([docs/connect.md §5](docs/connect.md#5-the-two-modes-the-pages-own-and-the-server-held)). **What a
site needs**, in order: its profile at `/.well-known/salarium-connect`, the button, a relay path of its own and a node
([docs/connect.md §1–§3](docs/connect.md#1-the-sites-profile)); with a session, the two routes of the server's sign-in —
a DApp's back end ([§5.1](docs/connect.md#51-a-worked-example-a-dapps-back-end-node)) or a plain website behind
`auth_request` ([§5.2](docs/connect.md#52-a-worked-example-a-plain-website)) — and its test plan run against its own
routes before it goes live ([§5.3](docs/connect.md#53-the-test-plan-a-site-runs)): the login taken once, a replay
refused as `spent`, a stale `at` as `time`, a wrong signature as `signature`, none of them spending the offer, and no
session on `unchecked`.

A chat-only app has no page: Saltix draws its home from the chat spec. Its server reaches the team in the app's console
without anyone writing first, because the team's wallets say hello (docs/chats.md).

**Payments** go through the wallet's own sheet, and a registered server key's invoice (the paired key's) pays the app's owner only (Saltix
12-grains [§5.2](docs/protocol/grains.md#52-payments)): `chat.invoice({ amount: "2.5", memo })` signs one to the owner the registry names, a card's
`invoice` block carries it (a page hands it to `grain.pay`), and `chat.paymentOf` finds the payment on chain. Never
deliver on the page's or the user's word, and never put another payee in an invoice: wallets refuse it (`payee`).
Saltix 0.1.54 pays a registered key's invoice and 0.1.53 and older cannot, so say in the card what to do if the sheet does
not open: update Saltix ([docs/payments.md](docs/payments.md)).

**The server's key is paired, never copied** (Saltix 24-app-studio [§3a](docs/protocol/app-studio.md#3a-pairing-a-server-by-qr-code)). Start every session in an app's project
with `grain status` (a page a key file here publishes: `not_needed`, nothing to pair); when it is not `paired`, run `grain pair` with the command from the app's page in
Saltix (`--app`, `--owner`, `--genesis`: public facts, kept by the project once paired; an app is paired once it exists, in Saltix or by `grain publish`), show the user its QR code (or `.grain/pair.html`) and the
6-digit code, and wait while they scan it with Saltix, compare the code and confirm: the key is made on this computer and never leaves it,
and `grain pair`, watching the app's documents, writes `app.key` once they name the key. Paired, `grain.json` takes the app's own name, description and
icon where the project has none — its owner gave them in Saltix —: a version changes them only where you do, and `grain doctor` says what the next
one would change of them. Never ask the user to paste, type or send a key, nor for an
address they did not give you; developer keys made in Saltix are retired (one made before keeps working, with a warning to pair a
server in its place; `grain app-key make`, on a test network with no phone, writes `app.key` for a server key file of this computer's own).
`grain doctor` names the next step. Every command logs its steps to `.grain/log.jsonl`, codes and timings only.

Secrets (`owner.key`, `server.key`, `app.key`, `.grain/pair.key`, a developer key `salarium-app:1:…`) are never committed,
printed, logged or pasted into a chat. The other rules every app follows (the chat spec's version, the unasked budget, state, the exit
status of a dead key, payments, the Connect profile, people's names) are in
[docs/agents/app.md](docs/agents/app.md#the-rules-every-app-follows). Two of them, in short:
raise `chat.json`'s `version` with every change of it (the server refuses to start on a spec changed under a version it
served, and the store that remembers it is never deleted to get past it); and a server whose setup cannot work as it
stands (a key of another network or one the registry does not name, such a spec) exits with 78 (`setupCannotWork`,
`ChatSetupError`), which its supervisor must not restart. Test every command end to end with `testChat`
(`@saltix/grain-server/testing`: a development relay, registry and key, every card checked as Saltix checks it), never
with a real key.

## Building an app: check first, then render

A page that is for some people only (its team, a private circle) shows nothing of itself before it knows who signed in
(Saltix 12-grains [§5.1a](docs/protocol/grains.md#51a-the-teams-sign-in-check-first-render-after)). A public app for a limited circle shows strangers a refusal page without any of its
UI; a private app never loads for them at all, since Saltix reads the registry first.

- On a first open Saltix Connect's sheet comes first; then the page loads. **Until its sign-in resolves it shows only a
  splash**: the app's icon and name in an element marked `data-grain-splash`, everything else `hidden` or not yet drawn.
  Never a skeleton of the UI.
- **`grain.signIn({ url })`** (`@saltix/grain`) signs in through the server's `challenge` and `session` routes. Saltix
  attaches the account's member proof for the app's team (its owner, developers, viewers) and a private app's members,
  `null` for anyone else; Saltix 0.1.53 and older attach nothing at all.
- **The server** answers with `SignIns` and `signInAnswer` (`@saltix/grain-server`): rights `owner`, `developer`,
  `viewer`, `user` or `none` from the registry, a session only for those the app is for, and every request checked
  again by them. `ChatMemberUnchecked` (the node did not answer, for the registry or the account's keys) is a 503: the
  page tries again; never a refusal, never a 500.
- **`gateOf(signIn, TEAM)`** decides: the app (`open`), a refusal page (`refused`: whom it is for, that its owner can
  invite them), "update Saltix" (`update`: an older Saltix cannot prove membership, so never say it is not for them),
  a sign-in button (`declined`), try again (`failed`), open it in Saltix (`outside`).
- `grain lint` warns (`render-before-sign-in`) about a page that signs in and shows anything else in its HTML first, or
  marks no splash. [docs/agents/app.md](docs/agents/app.md#a-page-for-some-people-only-check-first-then-render) has the
  steps and the code; `grain init --sign-in` makes a page that follows them (`grain init` alone makes a page that works
  on its own, with no sign-in).

## Building an app: what a page gets from Saltix, and what it does not

This is everything Saltix tells a page (bridge version 3, Saltix 0.1.54; Saltix 12-grains [§5](docs/protocol/grains.md#5-the-bridge), [§7](docs/protocol/grains.md#7-security-of-the-container)):

- **`grain.info()`** (`grain_info`): `slug`, `version` (the manifest's), `form` (`hosted` or `sealed`), `listing`
  (`verified`, `listed` or `unlisted`), `host` (`saltix`) and `host_version`, `bridge` (3), `language` (Saltix's own:
  `en`, `ru`), `theme` (`dark` or `light`), `safe_area {top, bottom, left, right}`, `controls {top, right, width,
  height}` or `null`, `network` (`testnet` on the test network; the simulator's is `devnet`) and `start` (the link's, or `null`).
- **Events** (`grain.on`): `theme {theme}` whenever the theme changes (the first one is `grain_info`'s), `visibility
  {visible}`, `insets {safe_area, controls}`, and `relay {from, payload}` once the page opened the relay.
- **CSS variables** on `:root`, in `px`, set by Saltix's own script before the page's first one runs and kept current:
  `--saltix-safe-top`, `--saltix-safe-right`, `--saltix-safe-bottom`, `--saltix-safe-left`, `--saltix-controls-top`,
  `--saltix-controls-right`, `--saltix-controls-width`, `--saltix-controls-height`. They win over the page's own
  stylesheets' values for the same names, so a page may define them there as a plain browser's fallbacks, as `grain
  init`'s page does (never in `:root`'s inline style, which would win over Saltix's), and over `grain.layout()`'s,
  which count only where Saltix sets none.
- **`window.saltix`** (`isSaltix`, `isGrain`, `bridge`, `request`, `on`, `off`), which `@saltix/grain` wraps;
  `inWallet()` says whether it is there.
- **Its limits**: a payment, the app's chat (`grain.chat.open`), its page in the wallet (`grain.manage.open`, the team
  only) and asking again for the address or notifications need a tap of the user within 5 seconds; what the manifest
  does not ask for is 4100; each method has a rate (4290 past it); storage keeps keys of 1 to 128 bytes, values of
  60 KiB, 1 MiB an app; the app's folder of the person's cloud (bridge 5) holds files of up to 2 GiB, 100 MiB an app
  until the person allows more (`grain.files.allow`, from a tap), 4404 where nothing stands at a path and 4507 where the
  person's storage is full; and an answer or an event is at most 64 KiB of JSON: a longer answer is the error 5000, a
  longer event is dropped. A relay frame arrives as hex, twice its size, so one over about 32 KB never reaches a page: keep
  frames small. `grain dev`'s simulator holds a page to all of it (`@saltix/grain/rules`).
- **The person's key on other EVM networks** (bridge 6; [docs/evm.md](docs/evm.md)): for an app on Ethereum, Arbitrum, Base
  and the like, name the chain ids in `public/evm.json` (`{"v": 1, "chains": [42161]}`), each node's https origin in
  `entry.sealed.connect`, and give viem or ethers `grain.evm.provider({ rpc: { 42161: "https://…" } })`. Saltix signs and
  never sends. Ask for each signature from a tap, for exact allowances only (one with no bound is refused), and after a
  lost answer (5000) with the same nonce. **Never write a wallet of the app's own: no seed phrase typed or made in a page,
  no private key kept by it.** A website has the same provider by `connectEvm` of `@saltix/connect`, a code for each
  request ([On a website](docs/evm.md#on-a-website)).

**No design tokens.** Saltix gives a page no colours, palette, accent, fonts, corners or spacing, and no CSS variables
besides the eight above. A page brings its own design, for a light and a dark theme, and picks one by `grain_info.theme`
and the `theme` event, not by `prefers-color-scheme`, which need not match the theme chosen in Saltix.
(`--saltix-signin-height` is not the wallet's: it sizes the "Sign in with Saltix" button of `@saltix/connect`, for
websites.)

**Saltix takes its colours from the page instead.** The page's colour is the first `<meta name="theme-color">` whose
`media` matches and which is a valid, opaque CSS colour (any other is passed over), else the background of `<body>`,
then `<html>`, else `#121212` for a page whose `color-scheme` is dark and white otherwise; give an opaque one. The room
around a page inside the safe area and the navigation bar's icons follow it; the band, the status bar's icons and the
controls follow `grain.setHeader`'s colour when the page gave one (it holds until the next call, whatever the head says
meanwhile), else it too. Saltix reads the page's colour as its head is parsed, again whenever the head changes, once
the page has loaded, when the theme changes and when the system's dark preference does; not when a script changes the
body's background alone: change the `theme-color` with it, or call `grain.setHeader`. `grain dev`'s simulator draws
the band, the margins and the icons in the same order and reads the colour at the same moments (`pageColorOf`,
`frameColors` in `@saltix/grain`).

**The wallet's splash** (the app's icon and name over Saltix's background, a thin progress line at the top) shows while
the page loads and goes once it has loaded: `grain.ready()` neither holds nor hides it, and Saltix ignores that call
today (so does the simulator). A page that checks first shows a splash of its own until its gate decides (above).

## Each person's data: in their own cloud

What an app keeps of one person is that person's (Saltix [12-grains §5.3](docs/protocol/grains.md#53-storage), bridge
version 5): in their own storage, sealed under their keys, on every device of theirs — never on the app's server, and
its owner holds none of it. A lotto keeps each player's tickets and wins in that player's cloud; a game, each player's
progress. Three depths, all under the `storage` permission:

- **`grain.storage`**: small records at hand on every device at once, 1 MiB an app.
- **`grain.files`**: files up to 2 GiB in the app's own folder of the person's cloud — `put` (in pieces, its folders
  made), `url` and `read` at the page's own origin (`/.well-known/saltix-files/…`), `list`, `move`, `remove`, `pick`
  (the person's phone files, from a tap), `usage`. 100 MiB an app with nothing asked; past it a write is 4100 with
  `data.needs`, and `allow`, from a tap, asks the person for 1, 2 or 5 GiB on the wallet's own sheet.
- **`grain.db`**: a database of the person's own on those files — `grain.db.open(name, schema)`, collections of JSON
  records (at most 256 KiB, ids of 1–128 bytes), indexes, `query` (equality on an index's first fields, a range or a
  prefix on the next, an order, a limit, a cursor), `batch` (whole or not at all), `watch`. It answers from the page's
  own storage at once, without the network, and reaches the person's other devices through their cloud: every device
  that holds the same changes holds the same records (a field's later write stands; a deletion stands against what
  was written before it).

**What people share is no one's database**: what all must agree on — a draw, a ticket bought, a prize paid — is the
chain's, which every player checks; live play goes between players by `grain.relay`; what only the app's owner must
hold — a table of winners — is its server's, holding only what a person chose to send it. **A sealed app that declares
no `connect` origin and no `relay` permission** is told to its users, by Saltix, as keeping their data theirs alone: it
can reach nothing but its own origin. `grain.cloud.pick` lets the person hand the app a file of their whole cloud, read
and never changed. `grain dev`'s simulator keeps the app's folder in memory while it runs.

## Support for your app

An app's Connect profile names who answers its users: `connect.json`'s `support`, which Saltix shows on the app's
Connect sheet and card (Saltix 19-connect [§11.1](docs/protocol/connect.md#111-the-format)). The whole of it is
[docs/support.md](docs/support.md).

| `support` | A user's Saltix | Who reaches it |
|---|---|---|
| `https://…` | opens the link outside Saltix | anyone |
| `mailto:help@…` | opens the user's e-mail app | anyone |
| `@name`, a username | opens a chat: the app's chat when the name is bound to the app (`grain bind --handle @name --slug <slug>`), where its program answers; else a chat with the person who holds it | the app's chat: every user; a person: users whose messenger is activated |
| a Saltix address (`tsalt1…`), from protocol version 9 | opens a chat with that address | every user while the app is live, before they activate their messenger too |

- **Set it with `npx grain support <contact>`**: it writes `connect.json` (`"version": 2` and `support_consent` for an
  address, 1 for the rest, which every network takes) and checks it as the network will: a username somebody holds
  (whoever minted a free one would get the app's users' questions), an address of this network's prefix in its
  canonical text, the owner's own or with its holder's consent. Then `npx grain profile` sets it in the registry, as
  for any change of the profile, and refuses format 2 before the network runs protocol version 9. Or in Saltix: My
  apps → the app → Connect profile.
- **An address other than the owner's own carries its holder's consent**, so nobody becomes an app's support without
  saying so: the address's key signs `"Salarium support consent v1"` over the network's genesis hash, the app's slug and
  the owner's account (`SupportConsent`). A person signs in their Saltix. An agent's key signs from the environment,
  never a file: `SALTIX_SUPPORT_KEY=… npx grain support consent --slug <slug>` (or `supportConsentFromEnvironment`)
  writes `support-consent.json`, public, and the owner runs `npx grain support <address> --consent
  support-consent.json`. Refused, each for its reason: `consent_missing`, `consent_unneeded`, `consent_key`,
  `consent_slug`, `consent_owner`, `consent_signature`, and `version` before protocol version 9.
- **The support agent** (`examples/support-agent`, `createSupportAgent`) is the app's own program answering in the
  app's chat: the app's notes (`faq.json`) first, then a language model when `ANTHROPIC_API_KEY` is in the environment
  (then `chat.json` says `"ai": true`), and a person's `@name` (`SUPPORT_HUMAN`) takes over when neither can answer,
  the user asks for a person, the model answered a user's daily share (20), or it answered the day's total for all
  users together (500, `perDayTotal`, `SUPPORT_MODEL_DAILY`: keys cost nothing, so a share per user alone bounds no
  bill). The model reads the question and the notes only and has no tool: never put a secret in the notes. It logs
  event names and numbers, never what
  users wrote, an answer, a key or an address. One app, one key, one program: mount its handlers on the app's own
  `ChatServer`, and name it as the support with a username bound to the app. An agent with an address of its own is not
  in the SDK yet: [what it lacks](docs/support-agent-address.md).
- **What a user sees**: Support on the Connect sheet; in the app's chat its intro and, before the first message,
  whether a language model answers; answers as cards "from <slug>, verified", a model's marked so; a hand-over card
  that names the person. A user whose messenger is not activated reaches the app's chat and a support address, not a
  person's `@name`.

## An agent that keeps your program

Where its owner's agent built the app on their computer (Saltix 48-agents §17), the agent keeps the app's program running
there — started again when it falls, ended with the agent — and the program may tell it things, serve it tools and hand
it what people write in the app's chat (Saltix 48-agents §18–§20), all from `@saltix/grain-server`, as JSON-RPC lines on
the program's standard output and input: the Model Context Protocol's own transport, nothing to install and no port.
The whole of it, with an example: [docs/agents/app.md](docs/agents/app.md#an-agent-that-keeps-your-program).

- **`agentNews(text)`**: what the owner should read (1 to 2 000 characters), a card in their chat with the agent, the
  words quoted. No model runs for it: a user of the app may have written what the program passes on.
- **`agentTools([{ name, description, inputSchema, guests, run }], { name, version })`**: what the app can do, served by
  MCP. A tool's name is `[a-z][a-z0-9_]{0,19}`, its description 1 to 1 000 characters, its `inputSchema` a JSON Schema
  object of at most 8 KiB, at most 32 tools; `changed(tools)` serves another list and tells the agent. **A tool is the
  owner's alone unless `guests: true`**: then the agent offers it to whoever its owner lets talk to it too — a
  retailer's agent placing an order, say — and to the people of the app's chat it answers for the app.
- **`run(args, asker)` gets who asks** — `{ kind: "owner" }`, `{ kind: "guest", address, agent }` with the address a
  relay proved, or `{ kind: "app_user", program, user }`, a person of the app's chat by their key in the app —: the
  agent's word, never the arguments', which are the model's. **Check `args` as anything a stranger sent**, and keep what
  a guest or a person asked for under their address or key, never under a name the model wrote.
- **`agentAnswer({ text, user, lang })`**: a person's words in the app's chat that no command fits (`chat.text`; `user`
  is their `ask.key`, a name of this app's alone) answered by the agent **as the app** — in a conversation of its own
  with that person, with the app's tools for guests, within the owner's limits for guests —, where its owner lets the
  agent answer anyone. It resolves with an answer to send as the app's card, marked as an AI's (`{ kind: "answer",
  text }`, at most 4 000 characters), or why there is none (`refused`: `owner_only`, `limited`, `late`, `no_agent`,
  `failed`) — then answer as a chat without an agent does, pointing at the commands: a person's request always gets an
  answer. It never throws for the agent's sake and waits 100 seconds at most, so show `ask.working()` first. A chat
  that does this says `"ai": true` in `chat.json`, its `version` raised.
- A program no agent keeps — run in a terminal, by a service, under a test — serves nothing, and `agentAnswer` says
  `no_agent` at once: the agent says it keeps a program by `SALTIX_AGENT_PROGRAM`, which the SDK takes out of the
  environment as it loads, so a program yours starts is kept by none. One an agent keeps logs to its standard error,
  which is its log.

## Donations to your app

An app's owner may take donations (Saltix 24-app-studio §2b, protocol version 9: the test network's from epoch 132).
The owner switches them on in Saltix, on the app's page (**Donations** → *Take donations*, off by default; before
version 9 it says when the network takes them and signs nothing). Everyone else then sees *Support the developer*,
which names the owner's @name or short address and opens Send with the owner's address and the memo
"<app> · donation": the money goes straight to the owner's account, with no invoice, and the app's server takes no part.
The SDK reads the switch (`grainGet(…).donations`, `grain_get`'s `donations`) and sends no `SetGrainDonations`
(tag 76).

## Naming: apps and people

- **Words.** The product is Saltix, everywhere. Saltix calls apps *mini-apps* in what users read (lower case; Russian
  «мини-приложения»); *grain* is the protocol's word, for manifests, the bridge's `grain_*`, these SDKs and the specs,
  not a word for what users read. In an app's own words, an app is an app.
- **The mining layer's words** (the protocol's, since 2026-10-22, with no aliases): a **pool** (its node admits miners,
  witnesses their work and runs an exchange a sponsor opens a channel with), its **operator** (the account that holds
  the charter) and its **pool key** (the key its node signs with: `exchange_list`'s `pool_key`), a **miner** with a
  **mining license** (a grain's `ratings.miners_count` and `miners_sum`, `grain_list`'s `miners` sort, a rating's
  `miner`), **earnings**, the **work fund**, **payouts**; in Russian «пул», «оператор пула», «ключ пула», «майнер»,
  «лицензия майнера», «Заработок», «фонд WORK», «выплаты». Never the political and geographic words the protocol
  retired on 2026-10-22 (`CHANGELOG.md` names them): no node, wallet or vector answers to them.
- **An app** is its slug — its name on the network: 1–32 of `a-z`, `0-9` and `_`, a letter first, no `__` and no `_` at
  the end, held by the account that owns the app — and its manifest's `name` in each language (English required).
  Saltix never shows a name alone: the app's address and its mark go with it, and a slug that reads like a known one
  (`0`/`o`, `1`/`l`/`i`, `rn`/`m`, `vv`/`w`) carries a warning
  ([22-grain-chats §5](docs/protocol/grain-chats.md#5-in-the-wallet)).
- **An app is written by its address, an account by its name** ([sites §3](docs/protocol/sites.md#3-the-address)). One
  name is both: `@anna` is who — whoever holds the name, in a chat, for a payment —, `anna.salt` is where — what stands
  at it, an app or a site. What people read, type and copy of an app is its address, `my-shop.salt` for `my_shop`
  (`appAddress(slug)`, the page's and the server's alike; a name's `_` is written `-` there), and Saltix opens it from
  its browser's field, its Apps section and a chat. Where no Saltix may be — a page of the internet, a post, a letter —
  give the link that carries the address, `https://saltix.io/open#my-shop.salt` (`appLink(slug)`): the app where Saltix
  is, and where it is not a page that shows the address, leads to Saltix's web version — a site whole, of an app what it
  is — and says where Saltix is had. Never write an app as `@my_shop`,
  in a page, a card, a message or a README: it says an account. A `salt:grain/…` link is what one program hands another
  (`slugLink`, a chat's link, an invitation), never text for a person; the SDK's own words say an app by `appWritten(slug)`
  and keep `@name` for whose a name is. Rule 13 of every project's `AGENTS.md`. What is typed is read more widely than
  what is written: where a command takes an app's name (`--slug`, `--app`), `@my_shop` and `my-shop.salt` are read as
  `my_shop` (`typedName`).
- **People.** Accounts have a profile name of their own (a first and a last name, Saltix [09-relay §1.5](docs/protocol/basics.md#peoples-names)) and may hold
  usernames, but Saltix gives an app neither: a user is their grain key, a pseudonym of this app alone (`ask.key`,
  `grain.login`); only the team and a private app's members are known as accounts (`ask.member`, `SignIns`), and a page
  gets an address only from `grain.requestAddress()` (the `address` permission, the user's yes) or
  `grain.pickContact()`. Never show a key as a name. Where the app shows people to each other, it shows the name each
  typed in it (its own data, which `connect.json`'s privacy line names) or a shared address, shortened; a typed name is
  never proof of who someone is (*People's names* in [docs/agents/app.md](docs/agents/app.md#the-rules-every-app-follows),
  rule 11 of every project's `AGENTS.md`).

## Working on this repository

[docs/agents/sdk.md](docs/agents/sdk.md) is the whole of it. In short:

- **The protocol is Saltix's, not this repository's.** Its specifications live in the protocol's repository, which is
  not public before the main network launches; [docs/protocol/](docs/protocol/README.md) is this repository's account
  of everything an app needs from them, each page naming the specification and commit it reflects. Its golden vectors
  are the project's own `vectors/` (beside this directory), where the blockchain's crates write them. The SDKs reproduce them byte for
  byte, refusals included; a format changes in the protocol first, never here, and its page in `docs/protocol/` moves
  with it.
- **`npm ci --ignore-scripts && npm test`** is what CI runs: no dependency's
  install script runs (esbuild's binary comes from its platform package); the build makes every package and the
  simulator, then each package's tests run. CI's actions are pinned by commit.
- **No list of relays** (Saltix 41-transport §18, the owner's rule of 2026-11-04): relays are found when the SDK runs,
  never from a list in its code or docs, and it never calls `relay_list`. What finds them is the chain's own client,
  hosted by `reachChain` over a directory of the relays found (`found.ts`): one relay counts once whatever its names,
  a found relay is used only on a word that checks, every request to a relay is given up at its deadline — that
  client's rules, held by its own tests; the SDK has no finder of its own (retired 2026-12-25). Relays a person gives
  are a pinned line or a relay's ticket (`--relay`, `SALTIX_RELAYS`), read by `reachChain` and refused with the reason
  where they are none to use. Logs and errors name a relay by fingerprint (`relayName`), never by address, and never
  tell a ticket back. The release's entry points are obfuscated in `packages/server/src/chain-pins.ts`, written by
  Saltix's `scripts/set-chain-pins.py` from the apps' pins and held to them by its `--check`, never by hand;
  `no-relay-list.test.mjs` fails on a public address anywhere in the SDK's code, docs, templates, examples or tests
  (they use 192.0.2.x, 198.51.100.x or 203.0.113.x).
- **The chain's rules are the chain's own code** (2026-12-02): `vendor/salarium-client` is the chain's client, built —
  its checks in WebAssembly — and carried as it was synced (Saltix's `scripts/sync-chain-client.sh`; `SOURCE` names
  the commit and every file's SHA-256, `scripts/check-chain-client.mjs` holds the copy to it): never edit it. The SDK
  encodes no manifest, prices no keeping, checks no proof and judges no transaction itself: `packages/server/src/apps.ts`
  holds the order of a publish's steps, `chain.ts` carries the client's requests to relays, and the network's pins
  (`chain-pins.ts`: the genesis file, the checkpoint, the entry points obfuscated) are written by Saltix's
  `scripts/set-chain-pins.py` with the apps' pins, never by hand.
- **One Ed25519 check:** `verifyEd25519` (`packages/server/src/keys.ts`), the node's own `verify_strict` (no key or `R`
  of small order, `s` reduced, `R` exactly `[s]B − [k]A`); never a library's `verify`, which takes signatures the node
  refuses (`ed25519.test.mjs` holds every module to it). `@saltix/connect`'s check of a grant (`verifyGrant`) is the
  reference Saltix's explorer follows.
- **Style:** English only, no emojis; comments say why, not what. Saltix is the only name (never an older one); users
  read *mini-apps*, code and specs say *grain*. Tests assert behaviour, refusals included; a critical check is
  mutation-tested. Logs carry event names and numbers, never keys, accounts, addresses or what users wrote.
- **Every change** adds a line to `CHANGELOG.md` under `[Unreleased]` and keeps the README and `docs/` in step (links
  and anchors included: `protocol-docs.test.mjs` follows every one, and refuses a link into the private repositories);
  Conventional Commits, `!` and a `BREAKING CHANGE:` footer for a format change, through a pull request.
- **A change a developer meets** (a command, a rule, what the bridge gives, a template) extends this `AGENTS.md`,
  [docs/agents/](docs/agents/README.md) and every project's `AGENTS.md` and `CLAUDE.md` (`packages/cli/src/template.ts`:
  `agentsMd`, `appRules`, `fullScreenRules`) in the same pull request; `agents-template.test.mjs` holds them together.

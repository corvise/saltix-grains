# Your first app in ten minutes

An app in Saltix can be a chat: users talk to it in the wallet, it answers with cards it signs. You make a project on
your computer, **pair** it with an app in Saltix by scanning a QR code, and run its server. The server's key is made on
your computer and never leaves it: there is nothing to copy, paste or send (Saltix
[24-app-studio §3a](protocol/app-studio.md#3a-pairing-a-server-by-qr-code)). There is nothing to host, no domain and no
certificate.

What you need: Saltix on your phone with some SALT for the deposit (the test network's faucet gives it), Node 20 or
newer, and a checkout of this repository. How the pieces fit, and whether your app needs a server at all (a page alone
needs none): [How a mini-app works](how-it-works.md). Building it with a coding agent? Saltix copies a brief for it:
[Building with a coding agent](#building-with-a-coding-agent).

> **What is on the network today.** A page is published with no server, and kept by the network's nodes: [Publish a
> page](#publish-a-page-straight-into-the-network), below, works as written. A server is paired with its app by a
> scan, and answers the app's chat in Saltix (0.4.22 or later) while it runs, as steps 1 to 3 say; `npm test` runs the
> same chat end to end with no network ([step 3](#3-add-a-command-3-minutes)). Payments and the notifications of a page
> wait for their part ([the network today](how-it-works.md#the-network-today)).

## 1. A project, paired with its app (3 minutes)

**An app is paired once it exists**, so the app comes first. In Saltix 0.4.18 or later, **Apps → Create →
Mini-app**: name it and pick its name on the network, `your_app` (1 to 32 of `a-z`, `0-9` and `_`, a letter first; 8
characters or more are bought at once, for 10 SALT); Saltix buys the name, makes the app — private, its keeping paid
by the day — and its page's **Servers** shows the **pairing command** for the computer that will run the program:
the app, your address and the network, nothing secret — and **Copy**. (No phone, on the test network: `npx grain
publish --key owner.key` makes the app from the project below, and `npx grain pair` there reads its owner from the
chain.) Then:

```sh
git clone https://github.com/corvise/saltix-grains.git && cd saltix-grains
npm install && npm run build                         # the SDK and the grain command line
npx grain init ../your_app --chat --slug your_app   # chat.json, connect.json, chat.mjs, server.mjs, test/, package.json…
cd ../your_app && npm install                        # the SDK, from the checkout (it is not on npm yet)
npx grain status                                     # status: unpaired; next: grain pair --app your_app --owner … --genesis …
npx grain pair --app your_app --owner tsalt1q… --genesis 7e70a4e3c2b04efe   # the command from the app's page
```

`grain pair` reads the app of the chain — whose it is, and the key that signs its documents —, makes the server's key
in `.grain/pair.key` (owner-only, never printed), signs the key's word for your app, and shows a QR code, a link,
`.grain/pair.html` (the same QR code for a browser) and a code:

```text
Pair this server with Saltix (0.4.18 or later): the app's owner takes this offer in Saltix, compares the code, confirms.
  how          on the phone that runs Saltix: open the link below (send it as text — a picture of the code cannot be scanned by the phone that shows it)
               from another screen: scan the QR code (the phone's camera, or the app's page in Saltix: Servers → Scan)
               from a computer already paired with your-app.salt: grain pair --deliver 'salt:grain-pair?o=…' there puts it in the app's chat in Saltix (0.4.25 or later)
  app          your-app.salt
  owner        tsalt1q…
  server       macbook-anna · key 1476ff04 (its secret stays in .grain/pair.key on this computer)
  network      testnet 7e70a4e3c2b04efe
  code         482 913   (Saltix shows it too: pair only if it is the same)
```

In Saltix, scan it (the phone's camera opens Saltix, or the app's page: **Servers → Scan**). Saltix checks everything by
itself — its network, that the app is yours, that the key's word is for it — and shows one sheet:

1. The same **code**, large: pair only if it matches your screen.
2. **The app**, and the server's name with its key's fingerprint.
3. **Add this server** (the default): your app's chat goes to this computer. **Replace the other servers** removes
   every other key.
4. **Pair**: the phone's unlock, and Saltix signs the app's word that names the key — no transaction, nothing paid.
   Nothing goes to your computer: it reads the app's documents.

The terminal ends with `Paired: key 1476ff04 is named for @your_app (owner tsalt1q…) on testnet.`: it wrote `app.key`
(owner-only) and `app.json` (the app, its owner, the network, the key's public half), and `.gitignore` keeps `app.key`,
every `*.key` and `.grain/` out of git. `npx grain status` now says `paired`, and the project keeps the command's
fields: `npx grain pair` there needs no arguments again.

- Nobody scanned in time? The offer lives 30 minutes; `grain pair` shows a new one (the same key) by itself and keeps
  waiting, so a terminal left open needs no second command. Stopped it? `npx grain pair` again shows the offer.
- No app of that name yet? `grain pair` says so and makes no key: create the app in Saltix, then run the command again.
- A coding agent that cannot leave a command running while it shows you the QR code runs `npx grain pair --no-wait`
  first, then `npx grain pair` to wait.
- **To rotate the key**, or replace one that stopped working (a reset network, a key removed): `npx grain pair --new`,
  then **Replace the other servers** in Saltix.

The paired key speaks for your app in its chat: it signs its cards, its price-free commands and its notifications, and
asks for payments to you only. It cannot move your money or change the app, and you remove it in one tap (**My apps →
your app → Servers**).

Keep the app **private** while you develop it: only you and the members you add can use it (its page: **People**). It
goes public when it is ready (step 4).

**Developer keys, retired.** A Saltix from before pairing made a **developer key**, `salarium-app:1:dsalt:7e70a4e3…:your_app:…`,
shown once, to copy to the server: a secret that travels, which whoever holds speaks for your app with. Saltix makes no
new ones (Saltix [24-app-studio §3](protocol/app-studio.md#3-the-developer-key)): a host where no command runs is where
the program's own first start runs `grain pair` once, its console showing the QR code as any terminal does. A key made
before keeps working until you pair a server in its place; the server says so at start, and `grain status` too. Keep
such a key in an owner-only `app.key` or in `SALTIX_APP_KEY`, never on a command line and never in a chat or a repository.

## 2. Run it (1 minute)

```sh
npm start
```

```text
{"at":"…","level":"info","event":"ready","slug":"your_app","address":"tsalt1q…","network":"testnet","spec":4}
```

`server.mjs` reads `app.key` (or `SALTIX_APP_KEY`), reaches the network by itself, checks there that your app names
the key, signs `chat.json` with it and answers. The key never appears in its output. Without a key it
refuses to start and says to run `grain pair` (exit 78, which a supervisor should not restart on); it exits with 78 too
when the key cannot work (replaced, revoked, the app retired, another network's) or `chat.json` changed without raising
its `version`.

In Saltix, tap your app in **My apps**: it opens the app's **home**, Saltix's own screen drawn from your chat spec, with
its commands as buttons and the answers as cards (long-press manages the app instead). Its chat, a secondary way in, is
your app's **console**. Pick **Say hello**: the answer is a card marked "from your_app, verified", because the registry
names the key that signed it.

The example in the checkout is an app of its own: in Saltix make one more (never your app: one app, one program),
copy its pairing command and run it in the checkout with `--name "Hello example"`, scan, then `npm run example`
([`examples/hello-grain/server.mjs`](../examples/hello-grain/server.mjs)), with **A key** (a secret, masked until you
tap it), **A report** (a CSV file next to the relay) and **Fail on purpose** (below).

`owner.key`, which `grain init` also makes, is the command line's own owner key, for registering from a computer on a
test network when no phone is at hand, and it signs only when a command names it (`--key owner.key`); an app made in
Saltix has its owner on your phone and never uses it.

Never run the example, or any second program, with the key of an app that already has a program: two programs on one
key both answer in its chat, and the example's spec (version 3) sits below your project's (4, `grain init`'s), so a
wallet that holds yours refuses it.

## 3. Add a command (3 minutes)

`chat.json` declares what users can send; its `slug` is your app's. Each command has a title, help and typed parameters;
the wallet draws the form and checks it before anything leaves the phone ([docs/chats.md](chats.md#the-spec)):

```json
{
  "slug": "your_app",
  "version": 5,
  "intro": { "en": "Rolls dice for you." },
  "commands": [
    {
      "name": "roll", "title": { "en": "Roll" }, "help": { "en": "Roll some dice" },
      "params": [
        { "name": "sides", "title": { "en": "Sides" }, "required": true,
          "kind": { "choice": { "options": [{ "value": "d6", "title": { "en": "Six" } }, { "value": "d20", "title": { "en": "Twenty" } }] } } }
      ]
    }
  ],
  "keeps": 0,
  "ai": false
}
```

`chat.mjs` has a handler for each command of the spec (`server.mjs` runs them): replace `hello`'s with `roll`'s.

```js
chat.command("roll", (ask) => {
  const sides = ask.args.sides === "d20" ? 20 : 6;
  return card().fields({ Rolled: String(1 + Math.floor(Math.random() * sides)) }).run("Again", "roll", { sides: ask.args.sides });
});
chat.text(() => card().text("Pick Roll below."));
```

And its test, in `test/chat.test.mjs` (`npm test` runs it on a development relay and registry, with no key of yours):

```js
test("roll answers a number of the dice asked", async (t) => {
  const chat = await testChat({ spec: new URL("../chat.json", import.meta.url), setup: handlers });
  t.after(() => chat.close());
  const rolled = Number((await chat.ask("roll", { sides: "d20" })).fields.Rolled);
  assert.ok(rolled >= 1 && rolled <= 20);
});
```

```sh
npm test && npm start
```

Every request names the user's language (`ask.lang`: `en`, `ru`, …, or `""` when the app does not say): answer in it
when you can, and in English otherwise.

The spec is signed by your server key, which may sign a spec while every command is free. A wallet keeps the highest
version it has seen and refuses a lower one: `grain init` starts at 4, above the spec Saltix signed when it made the
app (1) and the example's (3), and you raise `version` with every change.
Each user gets the new spec before their next answer. The server remembers the spec it served (in `chat.store.json`)
and will not start on a `chat.json` changed under the same version: it says `raise "version" above N`.

## 4. Go public (1 minute)

Until now only you could use the app. To let testers in, add them as members on the app's page: **People → Add a
member** (roles: *user* uses it, *developer* works on it, the server on their computer paired by your scan, *viewer*
reads the app's page). A member's wallet proves the account with every request; your handler sees it as `ask.member`.

Before anyone else opens it, say what it is: the first time someone opens an app, Saltix shows its **Connect sheet**
("Saltix Connect", your app, its profile "in its own words", what it asks for, Continue). The profile is `connect.json`
in your project: a tagline that says what the app is, what it does, highlights that are facts, and what it keeps about a
user and for how long, in English and Russian ([how to write it](agents/app.md#the-connect-profile-connectjson)).
`grain lint` checks it; `grain profile` shows a QR code your Saltix sets it from (or write it in **My apps → your app →
Connect profile**). Ask only for the permissions the app uses: each is a row on that sheet.

When it is ready, on the app's page: **People → Who may use it → Public**. A public app is in the marketplace, anyone
can open its chat, and it never learns who its users are: each user is a key of their own in your app.

The same from the command line in the checkout (`npx grain …`): each says first which account owns what it changes, and
for an app made in Saltix the tool says what to do there and waits for the registry. A key file signs only for an app it
registered, or when `--key` names it (the test network without a phone). Every command reaches the test network through
relays it finds when it runs, pinned by their certificates; `--node URL` is a node of your own instead
([README](../README.md#networks-no-node-of-your-own-needed)). `grain faucet --wait` gives `owner.key`'s account test
SALT for the fees and deposits — in a project whose slug is still free, as many grants as its first publish takes (what
a grant pays and how often an address may ask are the test network's own, read when the command runs; each run makes
one grant and, where more are needed, says when to run it again):

```sh
grain faucet --wait                                                # test SALT for owner.key's account: the grants a first publish takes
grain access --private --member tsalt1q…:user                      # its owner and members only: a document the app's key signs
grain access --public                                              # anyone
grain bind --handle @your_app --slug your_app                      # a username you hold opens its chat
grain profile                                                      # the Connect profile from connect.json
grain status                                                       # the server's key: paired? what next?
grain doctor                                                       # everything else, and the exact next step
```

## Publish a page: straight into the network

An app with a page of its own (`grain init` without `--chat`; `grain dev` shows it as Saltix frames it; where it should
answer people in a chat too, `grain init . --chat` in its project adds the program beside the page) needs **no server
and no hosting**: `grain publish` seals `public/` into one bundle and puts it into the Saltix network from your computer,
onto the nodes that keep it ([where the bundle goes](how-it-works.md#where-the-bundle-goes)). The app's name — the
project's slug, which people open at its address, `space-game.salt` for `space_game` — is a record on the chain that says
which bytes are the app; every phone proves that record and holds each byte to it ([apps on the
nodes](protocol/apps.md)). There is no domain, no certificate and no file to upload anywhere.

```sh
npx grain init ../space_game --name "Space"                    # grain.json, connect.json, owner.key, public/ with the bridge
cd ../space_game && npm install                                # links the grain command from the checkout
npx grain dev                                                  # write the game; the simulator shows it
npx grain dev --check --tap                                    # the same headless: every screen, both themes, each button tapped
npx grain icon ~/Pictures/logo.png --out icon.png             # its icon, to the standard (or grain icon --monogram S)
npx grain lint                                                 # what stops it, the network's own check of the package among it
npx grain doctor                                               # where it stands on the network, and what a first publish takes
npx grain faucet --wait                                        # the test network: test SALT for owner.key's account
npx grain publish --key owner.key                              # into the network
```

Never `npx grain` in a folder where `npm install` has not linked it: npx would fetch the npm registry's unrelated package
of that name.

```text
space_game on the test network 78934adcd5fb487d: package 91ee555a1a7179a6…, 41366 bytes (3 files of public/)
signed by owner.key: tsalt1q… will own @space_game
name     @space_game bought for 10 SALT
keeping  0.00009765624999999 SALT paid: the package set, kept through 2026-12-31 (its rate: 0.00009765624999999 SALT for 30 days)
bytes    the manifest, 130 bytes: taken by the relay
bytes    the bundle, 41236 bytes: taken by the relay
keepers  1 of 4 hold it
keepers  4 of 4 hold it
opened   as a phone opens it: the record proven, every byte held to it
published: space-game.salt v1 is in the network — 4 of 4 keepers hold it, its keeping is paid through 2026-12-31
anyone may pay for its keeping, so nobody can switch it off: grain show --slug space_game says where it stands
people open it in Saltix at space-game.salt, and from anywhere by https://saltix.io/open#space-game.salt
```

That run is the test network's first, on 2026-12-02: nineteen seconds from the command to an app every keeper held.

What happens, step by step:

1. **The package.** `public/` is sealed as `grain bundle` seals it (the same bytes from the same files on any computer:
   at most 16 MiB), and the chain's own code makes the app's package of it, the icon and `grain.json`'s words, and
   checks it as every node that keeps one will. What the network would not keep is said here, before anything is paid.
2. **Who signs.** Read off the chain, and said before anything is signed. An app its owner made in Saltix is that
   account's: this project, paired with it (`grain pair`), proposes the version by an offer its paired key signs —
   in the app's chat in the owner's Saltix, or as a QR code they scan —, and the owner confirms it in Saltix
   ([Publish from a computer, confirm in
   Saltix](how-it-works.md#publish-from-a-computer-confirm-in-saltix)); steps 3 and 4 are then the owner's phone's,
   and this command's part begins at step 5. Else a key file's account: it owns the name, or will, and signs a first
   publish only when `--key` names it — the way of a test network with no phone.
3. **The name.** The slug is the app's name on the network: 1 to 32 of `a`–`z`, `0`–`9` and `_`, a letter first. Free
   and of 8 characters or more, it is bought at once for 10 SALT (`--no-buy` refuses to); a shorter one is sold by
   auction, in Saltix. Nothing is bought unless the account can pay for the name, the keeping and both fees.
4. **The record, and the keeping.** The name's record is set to the package, with 30 days of its keeping paid (`--days
   N` for more): 0.1 SALT a gibibyte in 30 days, a part of a mebibyte counted as a whole one — a page of 4 MiB is
   under two hundredths of a SALT a year. What the call must carry is the chain's own figure; an update inherits the
   days its predecessor had, less the day that one leaves on.
5. **The bytes.** The manifest, the icon and the bundle go through a relay to the nodes that keep the app, which
   fetch them and hold each piece to its hash; the command waits until all hold it (`--timeout` seconds, 240).
6. **The proof.** The app is opened back through another relay as a phone opens it — the record proven, every byte
   held to it. What the command calls published is what a phone can open.

Run again, `grain publish` reads where the chain stands and goes on from there: whatever a break left is finished,
nothing is paid twice, and with nothing changed it says "nothing to publish" and sends nothing. A change to `public/`
or `grain.json` is the next version (`npx grain publish`: the key file signs by itself for a name its account holds).
It exits 0 published, 1 when something is to do — said in one line, with nothing sent that could not be carried out —,
and 75 when only the network is waited for; every step is in `.grain/log.jsonl` by its reason.

**Nobody can switch it off, and here is why.** The record is its owner's alone to change; the bytes are held by nodes
nobody chose, each paid only for what it proves it holds; and **keeping is paid by the day by anyone who cares to**:

```sh
npx grain show                       # its owner, version and package; the day it is paid through; its keepers
npx grain fund --days 365            # a year more, paid by owner.key's account
npx grain fund --slug space_game     # 30 days more of anyone's app: yours to pay for, never yours to change
```

`grain doctor` says where the project stands at any time, and the exact next step
([its exit statuses](../README.md#grain-doctor-where-a-project-stands-and-its-exit-status)). A page you host yourself
at your own https origin is published the same way, its `entry` in `grain.json` naming `hosted`: the network then
keeps the record, the manifest and the icon, and no bundle.

## Building with a coding agent

Beside an app's pairing command — on New app's last step and on the app's page, **Servers** — Saltix (0.4.18 or later)
offers **Copy a prompt for an agent**. Paste it into Claude Code or another agent in an empty folder. It is everything
the agent needs to take an app you made in Saltix to a version that opens, in English, with one line asking it to answer
you in the language your Saltix is in. It holds no key — there is none to pass —, so it is safe in a chat. This is the
prompt of an app with no page yet on the test network; Saltix fills in the name, the app's name on the network and its
address (`my-shop.salt` for `my_shop`), the network's genesis and what the app is for:

```text
Brief for a coding agent: build the Saltix mini-app "{name}" ({address}).
Answer me in English: it is the language of my Saltix app.

Saltix is a wallet and messenger on its own blockchain network (https://saltix.io). A mini-app opens inside Saltix as a page of its own: HTML in Saltix's WebView, talking to Saltix through the @saltix/grain bridge. The network's nodes keep the page and hand it out, so it needs no domain, hosting or certificate. I made this app in my Saltix: it is my account's, and my account's key never leaves my phone. This computer proposes each version, and I confirm it in Saltix. It may have a program too, which answers the app's chat while it runs with this computer's key (docs/chats.md). Payments, and a page's requests to its program, are not on this network yet.

The app
- Name: {name}
- Its name on the network: {slug} (people open it at {address})
- Form: no page yet: its first one comes with the first version published from this computer
- Network: the Saltix test network (testnet kind: addresses tsalt1…, genesis {genesis}); it is reset now and then, and a key made before a reset stops working
- About: {what it is for}

SDK: https://github.com/corvise/saltix-grains (public). Read first: docs/how-it-works.md (what runs where, every step to a published app), then AGENTS.md and docs/first-app.md. To start:
  git clone https://github.com/corvise/saltix-grains.git && cd saltix-grains
  npm install && npm run build
  npx grain init ../{slug} --slug {slug} && cd ../{slug} && npm install
Its page: Saltix lays an app's page inside the safe area; full screen only with viewport-fit=cover: then pad by grain_info.safe_area, keep tappable content clear of grain_info.controls, test at 475×751, 704×932 and 932×704 dp in grain dev (saltix-grains AGENTS.md).

Then pair this computer with the app; no key ever passes through this chat. Run `npx grain status` first: it says what is connected and the next step. Then the pairing command from my Saltix, which names the app, its owner and the network and nothing secret: `npx grain pair --app {slug} --owner {owner} --genesis {genesis}` (or with `--no-wait`, then `npx grain pair` to wait). It makes this computer's key for the app, never printed, signs the key's proof for the app and its owner, and shows a QR code (also in .grain/pair.html) and a six-digit code. Show me the QR code and the code, then wait: I scan it with Saltix, compare the code and confirm, and the command ends once the network names the key. Never ask me to paste, type or send a key.

One app, one key: the key is {slug}'s alone. Never copy it into another project, and never use another app's key or name here.

Then build the page in public/ and show it with `npx grain dev`, as Saltix frames it. Ask me what the app should do. When a version is ready, run `npx grain publish`: it proposes the version to me one way, and says which. In the app's chat: tell me, and I open that chat in Saltix and tap Review and approve. Or by a QR code (also in .grain/publish.html): show it to me, and I scan it with Saltix. Either way wait: I read what the version changes and what its keeping costs, and confirm; the command then brings the files to the network by itself and says "published". The app then opens in my Saltix at {address}. Nothing is paid from this computer.

Stuck? `npx grain doctor` says where the project stands and the exact next step; then docs/first-app.md ("When it does not start") and docs/agents/app.md.
```

**What you do.** Paste the prompt and let the agent set up the checkout and the app's own project beside it
(`../{slug}`). Twice it waits for you:

1. **To pair the computer**: `grain pair` with the command's three facts from the prompt (the app, your address, the
   network) shows a QR code (in its output, or `.grain/pair.html` in a browser) and a 6-digit code. Scan it with Saltix
   (the phone's camera, or the app's page: **Servers → Scan**), check that Saltix shows the same code and confirm
   ([step 1](#1-a-project-paired-with-its-app-3-minutes) has the screens). The key is made on your computer and never
   goes through the agent's chat.
2. **To publish a version**: `grain publish` proposes it to you, one way at a time. In Saltix 0.4.19 or later the
   version arrives in the app's chat — the chat that came with the app —, as a card: tap **Review and approve**.
   Where that chat has not reached the computer yet (an older Saltix, too), the command shows a QR code (or
   `.grain/publish.html`): scan it with Saltix. Either way Saltix shows what the version changes, which paired
   computer proposes it and what its keeping costs, and one confirmation sets it ([Publish from a computer, confirm
   in Saltix](how-it-works.md#publish-from-a-computer-confirm-in-saltix)). The agent's command brings the files by
   itself, and the app opens in your Saltix by its name.

Nothing else is asked of you: the agent never needs a key, a token or an address the prompt did not give it, and
nothing is paid from the computer — the name and the keeping are your account's, confirmed on your phone.

**What the agent does.** It clones the SDK, reads [How a mini-app works](how-it-works.md) and
[AGENTS.md](../AGENTS.md#start-here-saltixs-brief-or-the-pairing-command), whose first section is for an agent given
the prompt or the pairing command, makes the app's own project with `grain init`, pairs it (`grain status`, `grain
pair`), builds the page and shows it in `grain dev`, asks you what the app should do, and publishes each version you
ask for with `grain publish`, telling you where it waits for you: the app's chat, or a code it shows you. `grain doctor` tells it where the project stands at any moment. It
never asks you for a key, a token or an address you did not give it.

**The first test.** Ask for a first page — a title and one button will do —, look at it in the simulator the agent
starts (`grain dev`), then let it publish: approve the version in the app's chat (or scan the code), confirm, and
open the app in Saltix (**Apps → My apps**, or
`@your_app` in Apps' field). A first change worth making is that page: edit it, publish again, and see Saltix show what
the new version changes before you confirm it.

**A key that leaked.** A paired key that went into a chat (the agent's too), a log, an issue or a commit is replaced,
not hidden: `npx grain pair --new` on the computer, then **Replace the other servers** in Saltix; no key travels. The
old key speaks for the app no more once the network keeps the change: a version it proposes is refused by every wallet.
Nothing else changes: the app, its name, its members and what was paid for its keeping stay. A key in git's history
stays there: replacing it is the fix, not rewriting the history.

## When something fails, you hear of it

Your chat with your own app is its console. When a handler throws, the user gets "failed", and you and your developers
get a report in the console: the error, where it happened, the command and request, your app's version, the time in UTC
and the stack. Try it with **Fail on purpose** in the example.

To fix it with a coding agent: long-press the report → **Copy for an AI agent** → paste it into Claude Code (or
another agent) in your app's folder, with "fix this". The copy carries the app, the message's id and the time, and never
a secret: the SDK scrubs keys out of every report.

```js
const chat = await ChatServer.start({ appKey, spec, store: fileChatStore("chat.store.json"), version: "1.0.3" });
await chat.notifyTeam(card().text("Someone asked for a feature: dark dice"));   // feedback, digests, alerts
await chat.report(error, { context: { command: "/roll" } });                    // an error you caught yourself
```

Your app reaches you from the start, without you writing to it: your Saltix says **hello** to your own app when you make
it, when you join its team and when you open it, with a proof of who you are, and the server keeps where your console is
and welcomes it (an older Saltix does not say hello: write to the app once). Each of your requests carries the same
proof. The same error is reported once an hour, with a count; the team gets at most 100 such messages a day. More in
[docs/chats.md](chats.md#the-teams-wallets-say-hello).

## Designing for Saltix

An app with a screen of its own (a page: `grain init`, then `grain dev`) opens as a full app, with Saltix's controls
`⌄ | ⋯` floating in its top right corner (`⋯ | ✕` on a draft), and its page laid out as browsers lay out a web page (Saltix [12-grains §7](protocol/grains.md#7-security-of-the-container)):
**safe by default; full screen only with viewport-fit=cover and the insets.** One line says it, the one Saltix ends
**Copy for an AI agent** with:

> Saltix lays an app's page inside the safe area; full screen only with viewport-fit=cover: then pad by grain_info.safe_area, keep tappable content clear of grain_info.controls, test at 475×751, 704×932 and 932×704 dp in grain dev (saltix-grains AGENTS.md).

- **Inside the safe area, by default.** A page that says nothing about insets is drawn below the status bar, the cutout
  and a band that holds the controls, above the navigation bar or gesture area and the keyboard. Nothing is ever over
  it; the band takes your page's colour. Such a page needs no work at all.
- **Edge to edge, when you ask**: `<meta name="viewport" content="width=device-width, initial-scale=1,
  viewport-fit=cover">` (`grain init`'s page does). The page then runs under the system's bars: keep text and controls
  inside the safe area by `--saltix-safe-top`, `--saltix-safe-bottom`, `--saltix-safe-left` and `--saltix-safe-right`,
  which Saltix sets on `:root` in pixels and keeps current as the phone turns or unfolds (`grain.layout()`, from
  `@saltix/grain`, sets them where Saltix does not, below Saltix's own values, and takes them away on `stop()`). Never
  write them into `:root`'s inline style: an inline value beats Saltix's and goes stale when the phone turns.
  Backgrounds may run under the bars.
- **The wallet's controls `⌄ | ⋯` float in the top right corner** (`⋯ | ✕` on a draft, in the same box): over an
  edge-to-edge page, a 96 × 48 box, 8 px from
  the right inset and 4 px below the top one, which `grain_info.controls` and `--saltix-controls-top`, `-right`,
  `-width` and `-height` give. Never put anything tappable under it. A top bar's title stops short of it, or the bar
  starts below it.
- **No close button of your own.** ⌄ minimizes the app; **Close** is the first row of ⋯'s sheet, the wallet's own (with
  its chat, manage, share, reload, permissions); a draft shows ✕ instead of ⌄ and closes by it. The system's Back goes
  through your page's history first, then minimizes the app (a draft: closes it).
- **Your app keeps running until it is closed.** Minimized or left, the page runs on, told `visibility {visible:
  false}`, drawn nowhere, its camera and microphone ended, what it asks of the person waiting; shown again, it is told
  `visibility {visible: true}` and is as it was, never loaded anew. Pause what needs the screen on the first and resume
  on the second; a voice note or a call pauses its sound.
- **Name the colour at the top of your page** with `grain.setHeader("#rrggbb")`: the wallet draws its band, the status
  bar's icons and its controls to contrast with it, until your next call. Without it, Saltix takes the page's
  `theme-color` (the first whose `media` matches and which is an opaque colour), else its background, and reads it again
  when the head changes, once the page has loaded and when the theme changes (not when a script changes the body's
  background alone). The simulator does the same, in the same order.
- **Saltix's splash** (your app's icon and name) shows while the page loads and goes once it has loaded:
  `grain.ready()` neither holds nor hides it. A page that checks who signed in first shows a splash of its own.
- **Your design is your own.** Saltix gives a page no colours, fonts or spacing (no design tokens), only `grain_info`
  (its `theme`, `dark` or `light`, and `language`) and the eight variables above. Draw both themes and switch by
  `grain_info.theme` and the `theme` event. Nor does Saltix give anyone's name: a user is a key of their own in your
  app, so let people type the name your app shows ([AGENTS.md](../AGENTS.md#naming-apps-and-people)).
- **Test at 475×751, 704×932 and 932×704** (the Galaxy Z Fold's sizes; CSS px equal dp), on a 360×780 phone and on the
  iPhone-like screen in the simulator `grain dev` prints, light and dark: it frames the page as Saltix does, inside the
  safe area or edge to edge by your meta, draws the bars, the cutout and the controls where a phone and Saltix do, and
  its ⌄, ⋯'s **Close** and **Back** do what the phone's do. `grain dev --check` goes through every one of them headless and
  says what is under the controls, what threw, and what scrolls sideways, with a screenshot of each; `--tap` then taps
  each button once and says which throws, asks Saltix for what it refuses, or changes nothing. `grain lint` warns about a page that declares `viewport-fit=cover` and reads no inset
  (`cover-without-insets`), and about a bar pinned to the top of such a page that keeps clear of nothing
  (`full-screen-top-bar`).

A top bar that keeps clear on an edge-to-edge page, as `grain init`'s page has it:

```css
header {
  position: sticky; top: 0;
  padding-top: max(var(--saltix-safe-top), var(--saltix-controls-top));   /* level with the controls */
  padding-left: calc(16px + var(--saltix-safe-left));
  padding-right: max(calc(16px + var(--saltix-safe-right)), calc(var(--saltix-controls-right) + var(--saltix-controls-width) + 8px));
}
header h1 { min-height: max(48px, var(--saltix-controls-height)); display: flex; align-items: center; }
main { padding-bottom: calc(16px + var(--saltix-safe-bottom)); }
```

Outside Saltix the variables fall back by themselves: an older Saltix (bridge 1–2, and 0.1.53) draws its header above
the page, so they are 0; a plain browser gives its own insets (`env(safe-area-inset-*)`). A chat-only app has no page:
Saltix draws its home itself. A page for some people only (its team, a private circle) shows a splash until its
sign-in decides, then the app or a refusal page
([check first, then render](agents/app.md#a-page-for-some-people-only-check-first-then-render)), as `grain init`'s page
does. Every project `grain init` makes has an `AGENTS.md` with these rules, and a `CLAUDE.md` that points to it, so a
coding agent follows them too.

## What the server does for you

- **Checks every request** as the protocol says: from its key's address, signed, alive, fitting the spec; a private
  app's from its owner and members only, judged by the app's own record and the accounts' current keys.
- **Signs every card** with your key, answers each request once, keeps answers in the user's mailbox while the phone is
  offline, and takes requests that came while it was down.
- **Watches the app's record**: it starts only when the app names the key, and stops — saying so in its log — once the
  key is replaced or revoked.
- **Reports its numbers** (to a registry: an app's numbers wait for their part of the chain): users of the last day and 30 days and the requests, signed hourly and handed to its relay,
  which gossips them to every node; the marketplace and the explorer show them as "reported by the app". A private
  app reports none (its log says `stats_not_reported`) until it is public. It keeps nothing about a user longer than 30
  days for them.
- **Tells your team** what goes wrong: handlers' errors as reports in the console, folded within an hour and scrubbed of
  secrets.
- **Welcomes your team's wallets**: a team member's Saltix says hello to the app by itself, and the server keeps where
  their console is, so updates and reports reach them before anyone writes. Nobody else gets an answer to a hello.

## When it does not start

| It says | Do |
|---|---|
| `no key: this server is not paired with an app` | `npx grain pair` with the command from the app's page in Saltix, and scan its QR code |
| `this server's key is not paired with an app yet` | `npx grain pair` again: it shows the offer and waits until the app names the key |
| `warning: this server runs on a developer key made in Saltix…` | It runs. Pair a server in its place: `npx grain pair --new`, scan, then remove the old key on the app's page in Saltix |
| `app.key: readable by others` | `chmod 600 app.key` |
| `the app @your_app does not name this server key: the app's owner named other server keys in this one's place` (or `the app's documents name no server key`) | `npx grain pair --new` and pair the new key, or run the server that holds the one the app names |
| `…: the app is retired` | The name carries no app: make it anew in Saltix (Apps → Create → Mini-app) and pair this computer with it |
| `…: the name carries no app the network keeps` | Make the app in Saltix, or publish it from its project (`npx grain publish`), then pair this computer |
| `the server key is for testnet 7e70a4e3…, but this release of the SDK is of testnet …` | The test network began again: update the SDK (`git pull && npm install && npm run build` in its checkout), then `npx grain pair --new` |
| `the relays answer for another network than this release of the SDK was made for` (exit 78) | The same: update the SDK, then pair this computer again |
| `not a developer key` / `a malformed developer key` (`app.key` is not a key file the server reads) | `npx grain pair --new` |
| `no relay of the network answered` | The network is out of reach from here: `npx grain doctor` says the same. Where only the release's relays are blocked, name others in `SALTIX_RELAYS`, each `wss://host:port/#<the SHA-256 of its certificate>` |

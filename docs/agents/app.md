# Building an app, for a coding agent

You were asked to build an app (a grain), maybe with Saltix's brief for a coding agent, that answers in its chat in
Saltix, shows a page, or both. [How a mini-app works](../how-it-works.md) comes first: what runs where, whether the app
needs a program at all (a page alone needs none), and the lifecycle as one checklist. This page is the whole path, the
rules every app follows, and what to do with an error report.

**A page alone** (a game, a tool) needs no program. **Of an app its owner made in Saltix it is published by this
computer's paired key**, each version confirmed on the owner's phone: `npx grain status` says `unpaired` until the
computer is paired ([Start here](#start-here-pair-the-server-never-ask-for-a-key), below), then `grain publish`
proposes the version to the owner — in the app's chat in their Saltix, or by a QR code — and brings the files once
they confirm. With no phone, on a test network, a key file of this
computer's own owns the app: no key and no pairing, `npx grain status` says `not_needed`, and the
path is `grain dev --check` (and `--tap`), `grain icon`, `grain lint`, `grain doctor`, `grain publish`, as
[AGENTS.md's quick path](../../AGENTS.md#quick-path-a-page-only-app) lists them (`grain dev` without `--check` is a
server that runs until Ctrl-C, for a person: in the background, if at all); then
[Publish a page, and its icon](#publish-a-page-and-its-icon) below, and the rules of an app's page. The sections on the
server's key, the chat spec, handlers, tests and shipping are for an app with a program.

## Start here: pair the server, never ask for a key

The app's server speaks with a server key that the app's registry record names. **That key is made on the computer where
the server runs and never leaves it** (Saltix 24-app-studio [§3a](../protocol/app-studio.md#3a-pairing-a-server-by-qr-code)): `grain pair` makes it, and the
app's owner pairs it from Saltix by scanning a QR code. Never ask the user to paste, type or send a key, and never take
one in a chat when pairing can be done. **Never ask the person for a key, a token or an address they did not give
you**: the app's page in Saltix shows the whole pairing command, and Saltix's brief carries its three facts.

1. **`npx grain status`, at the start of every session.** `paired`: go on. `not_needed`: a page alone that a key file here publishes, nothing to pair
   (it names `grain doctor` next). `waiting`, `unpaired`, `revoked`, `replaced`, `unregistered`, `other_network`: it
   prints the command to run next (`grain pair` with the fields it knows, or `grain pair --new` for a key that stopped
   working). `--json` gives the same for a program. Exit 0 when paired or not needed. **The paired
   key is all the app's program needs**: started with it (`npm start`), `server.mjs` reaches the network by itself and
   answers the app's chat, its users' and its team's, for as long as it runs.
2. **`npx grain pair --app <slug> --owner <address> --genesis <16 hex>`**: the command from the app's page in Saltix
   (the manage page's **Servers**), three public facts of the app. The person pastes it to you, or the brief holds
   them; a project paired once keeps them, so `npx grain pair` alone does there, and in the app's own project the
   owner is read from the chain. It reads the name's record and the app's documents first, proven (nobody's name,
   another account's, or one with no app under it: refused before a key is made or anything is shown, saying so),
   makes the key, signs its word for the app, and prints a QR code (a terminal's, with the colours set; off a
   terminal, plain half blocks drawn for a dark background), writes it to `.grain/pair.html` (open it in a browser
   when the terminal's will not scan), and prints the link and a **6-digit code**. Show the QR code to the user and
   tell them: scan it with Saltix (the phone's camera, or the app's page there: Servers → Scan), check that Saltix
   shows the same code, and confirm. **An app is paired once it exists**: a name that carries none is created first —
   by the person in Saltix (Apps → Create → Mini-app), or by `npx grain publish` from its project. When a field is
   missing, say which and where it is (the app's page in Saltix); never guess an address.
3. **It waits for the app's documents**: no relay session, no message from the phone; it reads them by the chain's
   own client through the network's relays, with a short backoff, until the document of server keys names the key,
   renewing the offer when it expires with nobody having scanned it (a line says so: no second command). Then it
   writes `app.key` (owner-only) and `app.json` (the app, its owner, the network, the key's public half; nothing
   secret), and adds `app.key`, `*.key` and `.grain/` to `.gitignore`. **It then takes the app's own words into
   the project where the project has none**: `grain.json`'s name and description, and `icon.png`, as the app's
   owner gave them in Saltix — with the template's left in, the first version would rename the owner's app to its
   slug and take away the icon chosen on the phone. Words you wrote yourself are left as they are, and `npx grain
   doctor` (`words`) says what the next version would change of them: the owner is told the same before confirming.
   **Last, the key greets the network** — it registers at a relay as the app's server, once —, so that the owner's
   Saltix, which says hello to a computer it has just paired, reaches it in the app's chat (where the owner's account signs with a PIN or a signing device, they tap **Introduce this phone** in the app's chat once — until they have, a version comes as a QR code): `grain pair` says whether
   it has, and `grain publish` proposes each version there from then on (a project paired before the app's chat
   was on the network: `npx grain pair` once more — it says "nothing to do", and greets). A command you cannot leave running while you
   talk to the user: `npx grain pair --no-wait` prints the offer and returns at once; show it, then run
   `npx grain pair` to wait (the same offer while it lives, 30 minutes). Or run `grain pair` in the background and
   read its output; `--timeout S` stops it after S seconds. `app.key` serves one app: another app's server is a
   project of its own.
4. **`npx grain doctor`** checks the rest (the key, `.gitignore`, `chat.json`'s version, `npm install`, the bundle, what
   the registry holds, the Connect profile) and names the exact next step. It exits 0 when nothing is left, 1 when
   something is to do, and 75 while it only waits for the network (a transaction on its way: ask again in a minute)
   ([its exit statuses](../../README.md#grain-doctor-where-a-project-stands-and-its-exit-status)).

A wait that ended (`--timeout`, Ctrl-C, or a managed account's call that waits its delay) is resumed by `grain pair`
again: the same key, the same offer while it lives. `grain pair --new` pairs a new key, to rotate one or to replace one
that stopped working; the old `app.key` is kept in `.grain/`.

Every command run in the project appends its steps to `.grain/log.jsonl`: codes and timings, never a key, an address or
anything typed ([docs/devex.md](../devex.md#the-steps-log)). Attach it to a report about the tools.

## A developer key made before pairing is a secret, and retired

Pairing makes no developer key to copy, and Saltix makes no new ones (Saltix 24-app-studio
[§3](../protocol/app-studio.md#3-the-developer-key), retired 2026-10-28): a host where no command runs is where the
program's own first start runs `grain pair` once. One made before keeps working until its owner pairs a server in its
place: the server says so at start (`warning: this server runs on a developer key made in Saltix…`), and `grain status`
too. `app.key` holds a paired key in the same form, `salarium-app:1:<hrp>:<genesis>:<slug>:<secret>`: the network's
address prefix (`tsalt` on the test network), the first 8 bytes of its genesis hash, the app's slug, and the server
key's Ed25519 secret. Whoever holds it speaks for the app until the owner replaces it.

- Keep it in `app.key`, owner-only, in `SALTIX_APP_KEY` from a secret store, or in a file `SALTIX_APP_KEY_FILE` names
  (a systemd credential). If the person pastes one to you anyway, write it
  with `(umask 077 && cat > app.key)` or an editor, never repeat it back, and say that pairing (`grain pair --new`) keeps
  keys off the chat.
- Saltix's **Copy a prompt for an agent** gives you the app's name, its name on the network, its form, its network and
  the whole way — the project, the pairing, the page, each version published by its owner's confirmation —, never a
  key ([the brief](../first-app.md#building-with-a-coding-agent)).
- **One app, one key, one program.** The key is one app's, and one program runs with it: that app's own project. Never
  run the SDK's example (`npm run example`) or another program with the key of an app that already has one, and never
  reuse another app's key or slug: two programs on one key both answer in its chat.
- Never put it on a command line (shells keep their history), in a log, a test, a commit, an issue, a chat or an error
  report. `.gitignore` keeps every `*.key` out of git; check `git status` before committing anyway.
- `npx grain app-key --file app.key` prints its public parts (network, genesis, slug, public key, address) and whether
  the registry names it, through the network's relays. It never prints the secret.

## Set up

```sh
git clone https://github.com/corvise/saltix-grains.git && cd saltix-grains
npm install && npm run build
npx grain init ../<slug> --chat --slug <slug>    # grain.json, chat.json, connect.json, chat.mjs, server.mjs, test/, AGENTS.md…
                                                 # an app with a page already: npx grain init . --chat in its project
cd ../<slug> && npm install                      # the SDK and the grain command, from the checkout: not on npm yet
npx grain status                                 # unpaired: it names the command to run
npx grain pair --app <slug> --owner <address> --genesis <16 hex>   # the command from the app's page (above); waits, writes app.key
npm start
```

`npm start` logs one JSON line per event. `{"event":"ready","slug":…,"address":…,"network":"testnet","spec":4}` means
the app answers. It exits with **78** when it has no key (not paired yet: `chat_unpaired`, run `grain pair`), when
`app.key` is readable by others (`chat_key_exposed`), when the key cannot work (another network's, replaced, revoked,
the app retired) or when `chat.json` changed under a version it served (`setupCannotWork`: an `AppKeyError` or a
`ChatSetupError`): restarting does not help, the log says what does. It exits with **1** for anything else (a network
down), which a restart may fix.
`owner.key`, which `grain init` also makes, is the key file of the account that owns the app's name once `grain
publish --key owner.key` bought it: it signs a first publish only when the command names it, and every later version
by itself, since its account then holds the name. **An app its owner made in Saltix has no `owner.key`**: its
account's key stays on the phone, and `npx grain publish` in the paired project proposes each version to the owner —
a card in the app's chat in their Saltix, or a QR code they scan — for them to confirm
([Publish from a computer, confirm in Saltix](../how-it-works.md#publish-from-a-computer-confirm-in-saltix)) —
never make a key file for such an app, and never ask its owner for one. `npx grain retire` takes an app a key file
owns off the network (`--release`: the name too) — **an app you published to test something is taken off once the
test is done**, since what is public on a network is what its people see; an app its owner made in Saltix is taken
off there. The registry's calls (`rate`, `profile`, `bind`, `app-key`) are being moved onto the network: each says so
when run, and makes or signs nothing.

`grain dev` listens on this computer alone (`127.0.0.1`; the Android emulator reaches it at `10.0.2.2`, the host's
loopback): it signs with `owner.key` and takes writes to its development registry. `--host 0.0.0.0` on purpose, for a
phone on the same network. A key file, a chat's store or `app.json` left under `public/` is served by nothing and goes
into no bundle: `grain lint` reports it, `grain bundle` and `grain publish` refuse it (a bundle is uploaded before the
owner signs and served by the network to anyone by its hash).

Every command takes `--help` and runs nothing then: `npx grain <command> --help`.

**No node needed.** `grain publish`, `grain fund`, `grain show`, `grain doctor` and `grain faucet` (test SALT for
`owner.key`'s account: 100 SALT an address in an hour) read the Salarium chain through the network's relays by the
chain's own client, which holds every answer to its proof, so no relay's word is taken; nothing to configure. If a
command says that this release of the SDK is behind the network — a test network begins again under a new genesis,
with new relays —, update the SDK (`git pull && npm install && npm run build` in its checkout) and run the command
again. `--relay wss://…#<sha256>` names a relay of your own choosing, always with its pin; `--relay SALARIUM-RELAY:…`
takes an access code somebody who reaches the network handed over (Saltix shows one in its network settings), once —
its relay is kept in `.grain/chain.json` —, for a computer whose network blocks the release's relays. Never write a relay's
address into the app's code, docs or configuration: the SDK carries no list of relays.

## The chat spec: `chat.json`

What users can send, declared ahead; the wallet draws each command's form and checks it before anything leaves the phone
(the full table: [docs/chats.md](../chats.md#the-spec)).

```json
{
  "slug": "<slug>", "version": 2,
  "intro": { "en": "Plans a workout for you." },
  "commands": [
    { "name": "plan", "title": { "en": "Plan" }, "help": { "en": "A workout plan" },
      "params": [
        { "name": "minutes", "title": { "en": "Minutes" }, "required": true, "kind": { "number": { "min": 5, "max": 120 } } },
        { "name": "level", "title": { "en": "Level" }, "required": true,
          "kind": { "choice": { "options": [{ "value": "easy", "title": { "en": "Easy" } }, { "value": "hard", "title": { "en": "Hard" } }] } } },
        { "name": "outdoor", "title": { "en": "Outdoors" }, "kind": "flag" }
      ] }
  ],
  "keeps": 0, "ai": false
}
```

- **Raise `version` with every change.** Saltix takes a spec only when its version is higher than the one it holds; an
  app made in Saltix starts at 1, so your server serves 2 or more (from its registered key it refuses to start on 1,
  `chat_spec_version_starter`, exit 78). A spec changed under the same version reaches nobody, and nothing says so.
- `keeps` (days you keep what users send) and `ai` (whether a language model answers) are shown to users before their
  first action: they must be true.
- At most 32 commands of at most 8 parameters; names `[a-z0-9_]`, a command's starting with a letter; every text has
  `en`; unknown fields are refused. The server signs the spec with its key at start, which it may while every price is 0.

## The Connect profile: `connect.json`

The first time someone opens your app, Saltix shows its **Connect sheet** (Saltix 19-connect [§12](../protocol/connect.md#12-the-connect-sheet)): "Saltix
Connect" on top, your app's icon, name and owner, then **In its own words**: your profile. Below it, "To continue, sign
in" with a row for each permission the manifest asks for, and Continue. `connect.json` is that profile: the JSON form's
`profile` object without `owner` and `revision`, which are filled in when it is set.

Two rows are on every sheet, whatever the manifest asks for: **Recognise you** (the app's pseudonymous ID for the user)
and **Payments and contacts** (Saltix 19-connect [§12.1](../protocol/connect.md#121-what-it-shows-top-to-bottom)):
any app may ask the user to pay or to pick a contact, and the user confirms each in Saltix's own sheet (or by quick pay
within their daily limit). No permission bit turns it on or off, so it is not something your manifest asks for and
there is nothing to drop; `grain lint` never warns of it. The owner is named by a username, else a short address
(`tsalt1qabcd…uvwxyz`, `shortAddress` in `@saltix/grain`), as `grain dev`'s preview shows it.

```json
{
  "version": 1,
  "subject": { "grain": { "slug": "<slug>" } },
  "texts": {
    "en": {
      "tagline": "Split a bill with friends in two taps",
      "about": "Add what everyone paid, and Split Bill works out who owes whom.\nSettle up in SALT from the chat.",
      "highlights": ["Invoices you confirm in Saltix", "No sign-up, no password", "Groups of up to 20"],
      "privacy": "Keeps the bills you add for 90 days, under the ID it sees for you. It never sees your address unless you share it."
    },
    "ru": { "tagline": "Разделите счёт с друзьями в два касания", "about": "…", "highlights": ["…"], "privacy": "…" }
  },
  "website": "https://splitbill.example/about",
  "support": "@splitbill_help",
  "terms": "https://splitbill.example/terms"
}
```

How to write a good one:

- **The tagline says what the app is**, in one line of at most 80 characters: "Split a bill with friends in two taps",
  not "The best app ever". It is shown under the name, and in lists.
- **About says what it does** (at most 600 characters, line breaks allowed): what a user does in it and what they get.
- **Highlights are facts, not slogans** (at most 4 of 60 characters): "Invoices you confirm in Saltix", "Works in groups
  of up to 20". A user should be able to check each one.
- **Privacy says what is kept and for how long** (one line of at most 300 characters): which data, where, how long, and
  whether the app sees the address. It is required when `grain.json` asks for `address` or `storage`. The address is
  not secret data: what is on chain is public, and the address links it to the user, so the sheet words it as "it can
  follow your activity on the blockchain".
- **English and Russian.** `en` is required; a reader sees their own language, else English.
- **Links**: `website` and `terms` are `https://` links; `support` is an `https://` link, a `mailto:` address, a
  Saltix username (`@name`) or, from protocol version 9, a Saltix address (below). Anything else is refused, so the
  sheet never opens a link a profile could turn against its user; so is a link to a host reserved for examples
  (`splitbill.example` above, `example.com`, `.test`), which leads nowhere: the app's own links, or `null` for none
  (`grain init` writes `null`).
- **Support: who answers users.** Set it with `npx grain support <contact>`, which writes `connect.json` and checks it
  as the network will, then `grain profile`. A username bound to the app (`grain bind --handle @name --slug <slug>`)
  opens the app's chat, where its program answers, and every user reaches it; another username, the person who holds
  it, once the user's messenger is activated. An address (`"version": 2`) is the owner's own, or carries its holder's
  consent (`support_consent`: `npx grain support <address> --consent support-consent.json`, the file the holder's
  `SALTIX_SUPPORT_KEY=… npx grain support consent --slug <slug>` wrote), and every user reaches it before activating the
  messenger too. A program that answers support is `examples/support-agent` (the app's notes, a language model whose
  key is in the environment, then a person's `@name`): [docs/support.md](../support.md).
- **Ask only for what you use.** Every permission is a row on the sheet, and `address` and `notifications` are switches
  users may leave off. `grain.json`'s `permissions` is the sum of their bits: 1 storage (`grain.storage`), 2 relay
  (`grain.relay`), 4 notifications, 8 camera, 16 microphone, 32 location, 64 address (`grain.requestAddress`); `grain
  init`'s page asks for 1. `grain lint` warns about a permission nothing in the app's sources uses.

`grain lint` checks every rule of the format with the field and its limit, the privacy summary, the icon file
(`icon.png` or `public/icon.png`: a 512 × 512 PNG whose hash `grain.json` names) and the link's length for a QR code.
`grain init`'s `connect.json` describes the counter it makes: rewrite it for your app, as `grain lint` says until you do
(`connect-template`); `grain profile` refuses those words. `grain profile` sets it once the app is registered: a QR code
the owner's Saltix scans (it fills in its account and the registry's revision and one, shows the profile as the sheet
will, and signs after the PIN), or, on the test network, the key file that owns the app signs it by itself. The owner
may also write it in Saltix's app studio (My apps → the app → Connect profile). `grain show` prints the registry's
profile and whether a wallet takes it. `grain dev`'s simulator shows a preview of the sheet from `connect.json` and the
manifest, with the project's icon, before the app opens (**Show it again** after a change); `grain dev --check` reports
a profile a wallet would refuse.

## Handlers and cards: `server.mjs`

One handler for each command:

```js
chat.command("plan", (ask) => {
  const minutes = Number(ask.args.minutes);                   // a number arrives as a bigint
  const sets = Math.max(1, Math.floor(minutes / (ask.args.level === "hard" ? 5 : 10)));
  return card()
    .status("done")                                           // the card's title: a status comes first
    .fields({ Minutes: String(minutes), Sets: String(sets), Where: ask.args.outdoor ? "outdoors" : "indoors" })
    .run("Again", "plan", { minutes: ask.args.minutes, level: ask.args.level });
});
chat.text((ask) => card().text("Pick Plan below."));
```

- **Arguments**, typed by the spec: text and choice a `string`; number a `bigint` in units of 10^-decimals; duration a
  `number` of seconds; date `"YYYY-MM-DD"`; file a `FileRef`; flag a `boolean`. An optional one the user left out is
  `undefined`.
- **The asker**: `ask.lang` (answer in it when you can, else English), `ask.key` (the user's key in your app, the same
  as the page's `grain.login`), `ask.member` and `ask.fromTeam` (only for a private app's members and your own team:
  a public app never learns who its users are), `ask.request.id`.
- **Cards**: 1–16 blocks (`text`, `fields`, `secret`, `file`, `invoice`, `status`, `code`, `poll`) and 0–8 actions
  (`run`, `open`, `reply`, `publish`), designed by the card standard: [cards.md](cards.md) (a status first, at most 6
  blocks and 6 actions, labels of at most 18 characters, the first `run` primary, destructive commands named so). Check
  each card with `assertCardStandard(card, spec)` in the tests. A poll's vote and a card whose buttons change are
  answered with `ask.update(card)`, in place of the card tapped. A frame holds 48 000 bytes: send more as a file
  (`await chat.upload(bytes, {name, mime})`, then `.file(ref, {format})`). Slow work: `await ask.working("…")` first;
  the answer replaces it.
- **Refuse** with `throw new ChatRefusal(text)` (a `refused` status, in the user's language). Any other error answers
  `failed` and is reported to your team's console.
- **Payments** (`chat.invoice`, `chat.paymentOf`): `const inv = chat.invoice({ amount: "2.5", memo: "Premium, 1 month" })`, then
  `card().text(…).invoice(inv)`. A registered key's invoice (the paired key's) pays the app's owner only. Keep `inv.invoice` with what
  the user asked for, and deliver once `await chat.paymentOf(inv.invoice)` has the confirmations you need — one on
  Consensus 2, the test network's, where a block the node shows is final ([../payments.md](../payments.md)).

## A page for some people only: check first, then render

A public app for a limited circle shows strangers a refusal page without any of its UI; a private app's page never even
loads for them (Saltix reads the registry first and shows only that the app is private). Saltix 12-grains
[§5.1a](../protocol/grains.md#51a-the-teams-sign-in-check-first-render-after). On a first open Saltix Connect's sheet comes first; then your page loads, and its gate follows:

1. **The HTML shows a splash and nothing else**: the app's icon and name in an element marked `data-grain-splash`,
   the app's UI `hidden` (or not drawn yet). Never a skeleton of the UI: its layout already says what the app does.
2. **Sign in with `grain.signIn({ url })`** (`@saltix/grain`). It posts to your server's `<url>challenge` and
   `<url>session`; Saltix's login carries the account's member proof when it is on the app's team (its owner,
   developers and viewers) or a private app's member, and `null` for anyone else.
3. **Your server** answers both routes with `SignIns` (`SignIns.of(chat)` reads the registry through your chat
   server) and `signInAnswer`: `const r = await signIns.check(body)` checks the challenge, the grain key's login and the
   proof, and gives `r.signedIn.rights`: `owner`, `developer`, `viewer`, `user` or `none`. Give a session to those the
   app is for only, and check its rights again on every request: the page's gate decides what people see,
   never what they may do. `check` throws `ChatMemberUnchecked` when the node did not answer (for the registry record or
   the account's keys): answer it with 503, so that the page shows "try again" (`failed`), never a refusal and never a
   500.
4. **`gateOf(signIn, TEAM)`** says what to draw: `open` the app; `refused` a page that says whom the app is for and that
   its owner can invite them, with none of the app's UI; `update` "update Saltix" (Saltix 0.1.53 and older send no
   proof, so `none` may be a member: never tell them the app is not for them; ask them to update Saltix);
   `declined` a sign-in button; `failed` try again; `outside` open it in Saltix.

```js
import { TEAM, gateOf, grain } from "./grain.js";
const gate = await grain.signIn({ url: "https://api.example.com/my-app/" }).then((s) => gateOf(s, TEAM), (e) => gateOf(e, TEAM));
document.querySelector("[data-grain-splash]").remove();
if (gate === "open") drawApp(); else drawRefusal(gate);
```

`grain lint` warns (`render-before-sign-in`) about a page that signs in and shows anything in its HTML outside its
splash, or marks no splash. `grain init --sign-in` makes a page that does all of this (`SIGN_IN`, `FOR` in
`public/app.js`); `grain init` alone makes a page that works on its own, with no gate.

Saltix's own splash (the app's icon and name) covers the page only while it loads; `grain.ready()` neither holds nor
hides it (Saltix ignores it today, and so does the simulator). From then on the page's `data-grain-splash` is all a user
sees until the gate decides.

## What a page gets from Saltix

All of it, in full: [AGENTS.md](../../AGENTS.md#building-an-app-what-a-page-gets-from-saltix-and-what-it-does-not).

- `grain.info()`: `slug`, `version`, `form`, `listing`, `host`, `host_version`, `bridge` (3), `language`, `theme`
  (`dark` or `light`), `safe_area`, `controls`, `network`, `start`. Events: `theme`, `visibility`, `insets`, `relay`.
- Limits: a tap within 5 seconds before a payment, the chat, the app's page (its team only) and asking again for the
  address or notifications; the manifest's permissions (4100); a rate per method (4290); storage's 128-byte keys,
  60 KiB values and 1 MiB an app; 64 KiB of JSON an answer (else error 5000) or an event (else dropped): a relay frame
  over about 32 KB never reaches a page. `grain dev`'s simulator holds you to them.
- Eight CSS variables on `:root`, in `px`: `--saltix-safe-top|right|bottom|left` and
  `--saltix-controls-top|right|width|height`. Saltix's win over the page's stylesheets and over `grain.layout()`'s,
  which fills them in only where Saltix sets none and takes them away on `stop()`. Never write them into `:root`'s
  inline style: an inline value beats Saltix's and stays stale when the phone turns.
- **No design tokens**: no palette, accent, fonts, corners or spacing. Bring your own, light and dark, and switch by
  `grain_info.theme` and the `theme` event (`prefers-color-scheme` need not match the theme chosen in Saltix).
- **Saltix takes its colours from the page**: its band, the status bar's icons and its controls follow
  `grain.setHeader`'s colour (until the next call), else the page's own: its `theme-color` (the first whose `media`
  matches and which is an opaque colour), else its background, which the room around the page and the navigation bar's
  icons follow too. Give opaque colours. Saltix reads them again when the head changes, once the page has loaded and
  when the theme changes, not when a script changes the body's background alone: change the `theme-color` with it, or
  call `grain.setHeader`. The simulator in `grain dev` follows the same order at the same moments.
- **No one's name**: a user is a grain key ([the rules](#the-rules-every-app-follows), *People's names*).

## The rules every app follows

- **Each person's data is the person's, in their own cloud** (Saltix [12-grains §5.3](../protocol/grains.md#53-storage)):
  what the app keeps of one person — records, files, progress, a game's tickets — goes in `grain.storage` (records,
  1 MiB), `grain.files` (files up to 2 GiB in the app's folder of the person's cloud) or `grain.db` (a database of the
  person's own: collections, indexes, queries, `watch`, synced across their devices), sealed under their keys and never
  on the app's server: its owner holds none of it. What people share is no one's database — what all must agree on is
  the chain's, live play goes by `grain.relay`, and what only the app's owner must hold is its server's, holding only
  what a person chose to send. A sealed app with no `connect` origin and no `relay` permission is told to its users as
  keeping their data theirs alone. 100 MiB an app with nothing asked; past it `grain.files.allow`, from a tap.
- **Connect profile**: every app ships a complete one (`connect.json`: tagline, about, highlights, privacy, in English
  and Russian) and asks only for what it uses ([above](#the-connect-profile-connectjson)). `grain lint` fails without
  it.
- **Check first, then render**: a page for some people only shows a splash until `grain.signIn` and `gateOf` decide,
  then the app or a refusal page with none of its UI; a public app for a limited circle shows strangers that refusal
  page ([above](#a-page-for-some-people-only-check-first-then-render)). The server checks the session's rights on every
  request.
- **People's names**: Saltix gives an app nobody's name, neither the profile name an account sets for itself (Saltix
  [09-relay §1.5](../protocol/basics.md#peoples-names)) nor its username. A user is their grain key, a pseudonym of this app alone (`ask.key`, the page's
  `grain.login`); only the team and a private app's members are known as accounts (`ask.member`, `SignIns`), and a
  page gets an address only from `grain.requestAddress` (the `address` permission) or `grain.pickContact`.
  Never show a key as a name. To show people to each other, show the name each typed in the app (its own data: say so
  in `connect.json`'s privacy) or a shared address, shortened; a typed name is never proof of who someone is.
- **An app is written by its address, an account by its name** ([sites §3](../protocol/sites.md#3-the-address)): what
  people read, type and copy of the app is its address — `my-shop.salt` for the slug `my_shop`, `appAddress(slug)` in
  the page (`@saltix/grain`) and in the server —, in the page, a card, a message, a README. Where no Saltix may be — a
  page of the internet, a post, a letter — give the link that carries it, `https://saltix.io/open#my-shop.salt`
  (`appLink(slug)`): the app where Saltix is, and where it is not a page that shows the address and says where Saltix
  is had; the link's text is the address. Never write the app as `@my_shop`: `@name` says an account, whoever holds
  the name, and one name is both. A `salt:grain/…` link is what one program hands another — `slugLink`, a chat's link,
  an invitation —, never text for a person (rule 13 of the project's `AGENTS.md`).
- **Secrets**: never log, print, commit or report a key (`app.key`'s, `owner.key`, `server.key`, `sponsor.key`)
  or a token. The SDK scrubs developer keys, long hex and the server secret from reports and its own log; name anything
  else in `redact`.
- **Logs** carry event names and numbers: never what users wrote, their arguments, keys or addresses.
- **Unasked messages**: `chat.notify` and `chat.notification` count against **10 per user in any 24 hours** (100 to a
  member of your team), and throw `ChatBudgetSpent` past it. Answer requests; never use the budget for promotion.
- **Language**: answer in `ask.lang` when you can, else in English.
- **State**: pass a store that survives restarts (`fileChatStore("chat.store.json")`, or your database through
  `ChatStore`): the default keeps answered requests and your team's consoles in memory only.
- **Versions**: raise `chat.json`'s `version` with every change of it, and the program's own version (`version`, which
  `server.mjs` takes from `package.json`) with every release, so error reports name it.
- **Tests**: test every command end to end with `testChat` (`@saltix/grain-server/testing`), never with a real
  key and never against the live network; a new command comes with its test.
- **One spec a version**: the server keeps the spec it served in its store and refuses to start (78,
  `chat_spec_changed_under_version`) on a `chat.json` changed under that version; never delete `chat.store.json` to get
  past it, raise `version`.
- **Pages: safe by default; full screen only with viewport-fit=cover and the insets.** Saltix lays a page out inside the
  safe area, below the band that holds its controls (`⌄ | ⋯`, the capsule; `⋯ | ✕` on a draft): a page that says nothing
  needs nothing.
  Draw edge to edge only by declaring `viewport-fit=cover` in the viewport meta, and then keep text inside
  `--saltix-safe-*` and nothing tappable under `--saltix-controls-*` (Saltix sets them on `:root`). The rules in full
  are in `AGENTS.md`; `grain lint` warns about a page that declares it and reads no inset. Never write those variables
  into `:root`'s inline style: it beats Saltix's own values. Saltix gives no colours or other design tokens: bring your
  own for both themes and switch by `grain_info.theme` and the `theme` event.
- **Cards** follow the card design standard ([cards.md](cards.md)): a status first (build the card with it first, even
  when its text depends on what comes after), at most 6 actions, labels of at most 18 characters, the first `run`
  primary, destructive commands named so. Check each with `assertCardStandard(card, spec)` in the tests.
- **Bundles**: `grain bundle` makes the same bytes from the same files on any computer (files stored, never deflated,
  at most 16 MiB for the network to keep it): rebuild it in CI and fail when `grain.json` changes
  (`git diff --exit-code grain.json`); never edit `entry.sealed` by hand.
- **Formats**: never build a protocol message by hand. The SDK makes and checks every one, byte for byte the network's.
- **Money**: never deliver on the page's or the user's word: only on `chat.paymentOf` (or `findPayment`) with enough
  confirmations. Never put another payee in an invoice: a registered key's invoice pays the owner, and wallets refuse
  anything else (`payee`). Say in the card what to do if the payment sheet does not open (Saltix 0.1.54 pays a
  registered key's invoice, 0.1.53 and older refuse it: update Saltix).

## Test

- **A handler** is a function that returns a card: call it with an `ask`-shaped object and read `card.blocks` (and
  `card.actions(commandOf)`). Fast, and enough for most logic. `assertCardStandard(card, spec)` there too.
- **End to end** (`npm test`; `grain init --chat` writes `test/chat.test.mjs`): `testChat` from
  `@saltix/grain-server/testing` starts your handlers (`chat.mjs`) on a development relay and registry with a
  development key, nothing real, and asks as a wallet does: arguments typed by the spec, the reply checked as Saltix
  checks a card and read for you (`text`, `fields`, `status`, `secrets`, `actions`, the `working` statuses it
  replaced).

  ```js
  import { testChat } from "@saltix/grain-server/testing";
  import { handlers } from "../chat.mjs";
  const t = await testChat({ spec: new URL("../chat.json", import.meta.url), setup: handlers, access: "private", members: { ann: ["user"] } });
  const reply = await t.as("ann").ask("plan", { minutes: 30n, level: "hard" }, { lang: "ru" });
  assert.deepEqual(reply.fields, { Minutes: "30", Sets: "6", Where: "indoors" });
  assertCardStandard(reply.message, t.chat.spec);                                               // the card standard
  assert.equal((await t.ask("plan", { minutes: 30n, level: "hard" })).status.state, "refused");  // a stranger
  await t.as("owner").hello();                         // the owner's console, before anyone writes
  await t.close();
  ```

  `t.as("owner")` and the `members` you name carry their accounts' proofs; any other name is a user with none.
  `t.chat` is the `ChatServer`, `t.registry` the development registry (`setAccess`, `setServers`, `retire`, then
  `await t.chat.checkRegistry()`), `user.unasked()` waits for `notify` and the team's cards, `t.logs` holds the server's
  log. A request the spec does not allow is refused in the test itself; a card a wallet would not show fails it.
- **In Saltix**: run the server with the real paired key and use the app from the owner's phone: its chat is the
  app's console. Your own chat does not run in the simulator yet (it runs `examples/hello-grain`).

## Publish a page, and its icon

A page needs no server and no hosting ([apps on the nodes](../protocol/apps.md)): `npx grain publish` seals
`public/`, has the chain's own code make the app's package and check it as every node will, buys the app's name where
it is free, sets the name's record to the package with its keeping paid, brings the bytes to the nodes that keep them
and opens the app back as a phone opens it. Never set up a host, a CDN, a domain or a certificate for it, and never
ask the user for one.

1. `npx grain icon <picture> --out icon.png`: a 512 × 512 icon to the standard from any PNG or JPEG ([icons](../icons.md));
   it names it in `grain.json`. No picture yet: `npx grain icon --monogram <letter>`, a letter or two on a colour. Look
   at `.grain/icon-preview.png` (the icon in Saltix's rounded square at 24 to 96 dp): if the mark does not read at 24 dp,
   make it bolder. Never draw rounded corners, transparency or a border.
2. `npx grain dev --check --tap`: the page in the simulator, headless, at every size and in both themes, then each
   button tapped once (a tap that throws or asks Saltix for what it refuses is an error); fix its errors first.
3. `npx grain lint`, then `npx grain doctor`. Lint takes the network's own word with nothing asked of it: an `error:
   package: the network would not keep this app: …` names the rule to fix. Doctor says where the project stands on
   the network and, before the first publish, what it takes — the name's price, 30 days of keeping, what the key
   file's account holds — and the next command.
4. `npx grain faucet --wait` where the account holds too little (the test network), then `npx grain publish --key
   owner.key`: it says which account will own the app before anything is signed, and prints each step — `name`,
   `keeping`, `bytes`, `keepers`, `opened` — and `published` once every keeper holds the app and it opened back
   whole. About twenty seconds for a small page; no QR code, nothing to scan. Every next version is `npx grain
   publish`: the key file signs by itself for a name its account holds.

It exits 0 published, 1 when something is to do — said in one line, with nothing sent that could not be carried out:
act on that line, never work around it —, and 75 when only the network is waited for: run it again, it goes on where
the chain stands and pays nothing twice. Run again with nothing changed, it says "nothing to publish" and sends
nothing; a change to `public/` or `grain.json` is the next version, and `grain publish` writes the `version` the
chain counts into `grain.json` — never raise it by hand.

**Say what the user gets, as it is.** The app is in the network at its name's address (`my-shop.salt` for the slug
`my_shop`; `grain publish` prints it, and the link that opens it from anywhere), owned by the key file's account: keep `owner.key` safe, since whoever holds it owns the app. Its keeping is paid for 30 days (`--days N` for
more), and **anyone may pay for it** — `npx grain fund` for 30 days more, `npx grain fund --slug <name> --days N` for
anyone's app —, which is why nobody can switch a published app off; `npx grain show` says the day it is paid through.
Never promise that an app is kept for good: it is kept while somebody pays for it, and a week past its last paid day.
The user opens it in Saltix at that address — in the field of Apps or of the browser, or by the link —; `grain show` and
`grain doctor` say what the chain holds of it.

### No phone, test network

[No phone, test network](../how-it-works.md#no-phone-test-network) is the whole way, and today the one way: `grain
doctor`, `grain faucet --wait`, `grain publish --key owner.key`, `grain show`. What an agent adds to it:

- **The slug is the app's name**, bought by the first publish: 8 characters or more of `a-z`, `0-9` and `_`, a letter
  first, to be bought at once for 10 SALT. Choose it with the user before publishing — a name is not renamed.
- **The faucet gives 100 SALT an address in an hour**, and ten grants an hour for one computer's network: enough for
  a name, its app's keeping and the fees. A refusal says when to ask again; never ask the user for coins it gives.
- **A command that waits exits 75**: run it again, or `grain doctor`, which names the next step.

## Ship

- **Run it** where it stays up, under a supervisor that does not restart on exit 78. With systemd, as Saltix runs its
  own apps: the key as a credential, never in an environment file.

  ```ini
  [Service]
  ExecStart=/usr/bin/node /opt/<slug>/server.mjs
  # The key, root's 0600 file, readable by this service alone; server.mjs reads the file SALTIX_APP_KEY_FILE names.
  LoadCredential=app-key:/etc/credstore/<slug>.app-key
  Environment=SALTIX_APP_KEY_FILE=%d/app-key
  # The chat store, and what the server keeps of the chain, survive restarts in /var/lib/<slug> (STATE_DIRECTORY).
  StateDirectory=<slug>
  DynamicUser=yes
  Restart=on-failure
  RestartPreventExitStatus=78
  ```

  `server.mjs` reads `chat.json` and its version from beside itself, so it runs from any directory, without npm. It
  needs the project's `node_modules`, which link the SDK from the checkout beside it (`../saltix-grains`) while the SDK
  is not on npm: put both on the server side by side, as on your computer. It talks only outbound, to the relays: no
  domain, open port or certificate ([run the program](../how-it-works.md#run-the-program)). One program per key: stop
  the one on your computer first.
- **A new command or text**: change `chat.json`, raise `version`, restart. Each user gets the new spec before their
  next answer.
- **A new name, icon or screen** is a new package: `npx grain publish` (above) sets it in the old one's place, the
  app's next version, which inherits the days of keeping its predecessor had. `grain publish` in the paired project proposes it to the app's owner ([publish from a computer, confirm in
  Saltix](../how-it-works.md#publish-from-a-computer-confirm-in-saltix)).
- **Public**: an app published on the network opens to whoever types its name, and its files are served to anyone by
  their hashes — never publish what must stay private, and never put a secret under `public/`. Who may use an app —
  anyone, or its owner and members with their roles — is the app's own word (`grain access`: a document its key
  signs, [apps §5](../protocol/apps.md#5-documents)): its server holds every sign-in to it, and refuses anyone the
  app does not count. The files stay public bytes whoever may use the app.

## An agent that keeps your program

Where its owner's agent built the app on their computer (Saltix 48-agents §17), the agent keeps the app's program running
there: started with the agent and again when it falls, ended with it, its standard error and other output its log. The
program may tell it things, serve it tools and hand it what people write in the app's chat (Saltix 48-agents §18–§20),
all as JSON-RPC lines on its standard output and input — the Model Context Protocol's own transport —, so whose output a
line is says who speaks: no port, no address, no secret. The agent says it keeps a program by `SALTIX_AGENT_PROGRAM`,
the program's name, which the SDK takes out of the environment as it loads: a program yours starts is kept by none,
and one run in a terminal, by a service or under a test serves nothing and is told so at once.

- **News** — `agentNews(text)`, 1 to 2 000 characters — is what the owner should read: it comes to their chat with the
  agent as a card, quoted. No model runs for it, since a user of the app may have written what the program passes on;
  the card's *Look into it* asks the agent to read the program's log.
- **Tools** — `agentTools(tools, { name, version })` — are what the app can do, for the owner's own session and, where a
  tool says `guests: true`, for whoever the owner lets talk to the agent: another person, or another business's agent.
  A tool's name is `[a-z][a-z0-9_]{0,19}`, its description 1 to 1 000 characters, its `inputSchema` a JSON Schema object
  of at most 8 KiB; at most 32 tools. `agentTools` checks them as they are given, so the agent never leaves one out;
  `changed(tools)` serves another list.
- **Who asks** is `run`'s second argument: `{ kind: "owner" }`, `{ kind: "guest", address, agent }` — the address a
  relay proved the guest by, and whether an agent wrote —, or `{ kind: "app_user", program, user }` — a person of the
  app's chat the agent answers for the app (below), by their key in the app. It is the agent's word, carried beside the
  call, never the arguments', which are the model's: **check them as anything a stranger sent**, and keep what a guest
  or a person asked for under their address or key, never under a name the model wrote. Anyone but the owner calling a
  tool not marked for guests is refused before `run`.
- **What a tool answers** is text: what the model reads back, at most 64 000 characters of it; `{ text, isError: true }`
  or a throw is a failure the model reads as one.
- **The app's chat answered by the agent** — `agentAnswer({ text, user, lang })` — hands a person's words that no
  command fits (`chat.text`) to the agent, which answers them **as the app**: a conversation of its own with that person
  (the last 20 messages), the app's tools for guests with the person as `app_user`, the owner's limits for guests, and
  nothing of the owner's in reach. Only where its owner lets the agent answer anyone; the person is their key in the
  app (`ask.key`), never an account. It resolves with `{ kind: "answer", text }` — send it as the app's card, marked as
  an AI's — or `{ kind: "refused", why }`: `owner_only` (the owner lets the agent answer nobody but them), `limited` (the
  day's share is spent: say the app answers later), `late` (no answer in 90 seconds), `no_agent` (no agent keeps the
  program, or it answers no app's chat), `failed`. A person's request always gets an answer, so the refusals answer as a
  chat without an agent does. It never throws for the agent's sake and waits at most 100 seconds: show
  `ask.working()` first, which the answer replaces. A chat that does this says `"ai": true` in `chat.json` (its
  `version` raised), so people know before they write that a model may answer.

```js
import { agentNews, agentTools } from "@saltix/grain-server";

const orders = []; // the app's own store, in practice
agentTools([
  {
    name: "list_orders", description: "Today's orders, newest first.",
    inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true },
    run: () => orders.map((o) => `${o.item} for ${o.by}`).join("\n") || "No orders today.",
  },
  {
    name: "place_order", description: "Order one item from the shop.", guests: true,
    inputSchema: { type: "object", properties: { item: { type: "string" } }, required: ["item"] },
    run: (args, asker) => {
      if (typeof args.item !== "string" || args.item.length > 100) return { text: "Say which item, in words.", isError: true };
      const by = asker.kind === "guest" ? asker.address : "the owner";
      orders.push({ item: args.item, by });
      agentNews(`New order: ${args.item}`);
      return `Ordered: ${args.item}.`;
    },
  },
], { name: "bakery", version: "1.0.0" });
```

And the app's chat, answered by the agent where a command does not fit (`chat.mjs`; `chat.json` says `"ai": true`):

```js
import { agentAnswer, card } from "@saltix/grain-server";

export function handlers(chat) {
  // …the commands, as before…
  chat.text(async (ask) => {
    const ru = ask.lang === "ru";
    await ask.working(); // the agent may take a while: the person sees the app at work
    const said = await agentAnswer({ text: ask.text, user: ask.key, lang: ask.lang });
    if (said.kind === "answer") {
      return card().text(said.text).fields({ [ru ? "Ответил" : "Answered by"]: ru ? "ИИ-агент приложения" : "the app's AI agent" });
    }
    const later = said.why === "limited" || said.why === "late";
    return card()
      .text(later ? (ru ? "Ответим позже. А пока — команды ниже." : "We'll answer later. Meanwhile, the commands below.")
        : (ru ? "Выберите команду ниже." : "Pick a command below."))
      .reply(ru ? "Заказать" : "Order", "order");
  });
}
```

## An error report from the console

The owner long-presses a report in the app's console in Saltix and copies it **for an AI agent**. It reads:

```text
Saltix app console · <slug> · message <id> · <UTC time> · app version <the registry's manifest version>
from <slug>, verified
[failed] Error · TypeError
App: <slug>
Error: TypeError
Message: Cannot read properties of undefined (reading 'length')
Where: <the top frame: file:line:column>
Command: /<command>
Request: <request id>
App version: <your program's version>
Chat spec: v<version>
Time (UTC): <time>
<the rest of the context you passed, then the stack>
Saltix lays an app's page inside the safe area; full screen only with viewport-fit=cover: then pad by grain_info.safe_area, keep tappable content clear of grain_info.controls, test at 475×751, 704×932 and 932×704 dp in grain dev (saltix-grains AGENTS.md).
```

1. The first line is only a title (60 characters at most): **Error** and **Message** are the error in full. Find the
   handler of **Command** and the line of **Where**; the stack is under the fields. The last line, the same in
   every copy, is the rule of an app's page ([AGENTS.md](../../AGENTS.md)): keep to it in any page you touch.
2. The report never carries the user's arguments or text. Reproduce with a test over the arguments that could get
   there; add to `chat.report`'s `context` (or a `ChatRefusal` check) what the next report should say.
3. Fix it, raise the program's version, run the tests, restart the server.
4. **Occurrences** says how often it happened since the last report; one error is reported at most once an hour.

## When it does not start

| It says | Do |
|---|---|
| `no key: this server is not paired with an app` (`chat_unpaired`) | `npx grain pair` with the command from the app's page, and show the user its QR code |
| `this server's key is not paired with an app yet` | `npx grain pair` again: it shows the offer and waits until the app names the key |
| `warning: this server runs on a developer key made in Saltix…` | It runs; pair a server in its place: `npx grain pair --new`, show the QR code, then the owner removes the old key on the app's page |
| `app.key: readable by others` (`chat_key_exposed`) | `chmod 600 app.key` |
| `not a developer key` / `a malformed developer key` (`app.key` is not a key file the server reads) | `npx grain pair --new` |
| `the app <address> does not name this server key: the app's owner named other server keys in this one's place` (or `the app's documents name no server key`) | `npx grain pair --new` and pair the new key, or run the server that holds the one the app names |
| it runs, and the app's chat says nothing: `chat_not_first_key` in its log | The app names another computer first, and Saltix 0.4.66 or earlier writes to that one alone: the person updates Saltix, or removes the other computer (the app's page in Saltix, **Servers**) |
| `…: the app is retired` | The name carries no app: make it anew in Saltix (Apps → Create → Mini-app) and pair this computer with it |
| `…: the name carries no app the network keeps` | Make the app in Saltix, or publish it from its project (`npx grain publish`), then pair this computer |
| `the server key is for testnet 7e70a4e3…, but this release of the SDK is of testnet …` | The test network began again: update the SDK (`git pull && npm install && npm run build` in its checkout), then `npx grain pair --new` |
| `the relays answer for another network than this release of the SDK was made for` (exit 78) | The same: update the SDK, then pair this computer again |
| `chat.json changed but keeps version N` / `…below version N this server already served` | Raise `version` in `chat.json` above N and start again |
| `no relay of the network answered` | The network is out of reach from here: `npx grain doctor` says the same. Where only the release's relays are blocked, give `SALTIX_RELAYS` an access code somebody who reaches the network handed over (`SALARIUM-RELAY:…`; Saltix shows one in its network settings), or name relays of your own, each `wss://host:port/#<the SHA-256 of its certificate>` |
| `relays (SALTIX_RELAYS): relay N given: …` (`chat_relay_refused`, exit 78) | That value cannot be a relay: not `wss://host:port/#<pin>` and no access code, or a code that is none to use — the line ends with why (`encoding`, `signature`: cut short or mistyped; `network`: another network's; `endpoint`, `private`: no address this computer may dial; `pinned`: a relay that is asked already). Fix `SALTIX_RELAYS` or remove it |

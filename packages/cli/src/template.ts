// What `grain init` makes: a page that runs in a wallet and in `grain dev`, drawn edge to edge (it declares
// viewport-fit=cover and keeps inside the insets, 12-grains §7): a page that works on its own by default, or, with
// `--sign-in`, one for some people only that checks first and renders after (its splash until its gate decides, 12-grains
// §5.1a); and the rules a coding agent follows (AGENTS.md, which CLAUDE.md points to), a page's first.
import { saltHost } from "@saltix/grain-server";

/** The one line Saltix ends "Copy for an AI agent" with (24-app-studio §4), word for word. */
export const FULL_SCREEN_RULE =
  "Saltix lays an app's page inside the safe area; full screen only with viewport-fit=cover: then pad by grain_info.safe_area, keep tappable content clear of grain_info.controls, test at 475×751, 704×932 and 932×704 dp in grain dev (saltix-grains AGENTS.md).";

/** The SDK's page to read first: what runs where, whether an app needs a server, the lifecycle as one checklist. */
export const HOW_IT_WORKS = "https://github.com/corvise/saltix-grains/blob/main/docs/how-it-works.md";

/** What `grain.json`'s `permissions` holds, beside it in every project's README and AGENTS.md (JSON takes no comment):
 *  the bits of 12-grains §6, as `PERMISSIONS` has them. */
export const PERMISSIONS_LINE = "`grain.json`'s `permissions` is the sum of what the app asks Saltix for: 1 storage " +
  "(`grain.storage`), 2 relay (`grain.relay`), 4 notifications, 8 camera, 16 microphone, 32 location, 64 address " +
  "(`grain.requestAddress`); each is a row on the Connect sheet, and `grain lint` warns about one nothing uses.";
/** Where the SDK's page for a coding agent building an app is: a project has no copy of it. */
export const APP_GUIDE = "https://github.com/corvise/saltix-grains/blob/main/docs/agents/app.md";
/** The card design standard's rules for a coding agent, by its address. */
export const CARDS_GUIDE = "https://github.com/corvise/saltix-grains/blob/main/docs/agents/cards.md";
/** The SDK's pages on the Saltix protocol, as an app needs it (the protocol's own repository is not public). */
export const PROTOCOL_DOCS = "https://github.com/corvise/saltix-grains/blob/main/docs/protocol";
/** Who answers an app's users, on GitHub: a project has no copy of the SDK's docs. */
export const SUPPORT_GUIDE = "https://github.com/corvise/saltix-grains/blob/main/docs/support.md";

/** Every project's AGENTS.md section on its support contact (19-connect §11.1): the four forms, setting it, the
 *  consent, the support agent, what a user sees; the SDK's AGENTS.md has the same, longer. */
export const supportSection = `## Support for your app

\`connect.json\`'s \`support\` names who answers the app's users; Saltix shows it on the Connect sheet and the app's card.
Four forms: an \`https://\` link or a \`mailto:\` address (opened outside Saltix); a username \`@name\` (a chat: one bound
to this app, \`npx grain bind --handle @name --slug <slug>\`, opens the app's chat, where its program answers and every user
reaches it; another, the person who holds it, once the user's messenger is activated); or, from protocol version 9, a
Saltix address (a chat every user reaches, before activating the messenger too: the owner's own, or one whose holder
signed its consent for this app, owner and network).

- \`npx grain support <contact>\` writes it into \`connect.json\` and checks it as the network will (a username somebody
  holds; an address of this network, the owner's own or with \`--consent F\`, the file its holder's
  \`SALTIX_SUPPORT_KEY=… npx grain support consent --slug <slug>\` wrote: the key from the environment, never a file);
  then \`npx grain profile\` sets it.
- A program that answers support is the SDK's \`examples/support-agent\`: the app's notes first, a language model whose
  key is in the environment (\`chat.json\` then says \`"ai": true\`), a person's \`@name\` when neither can answer or the
  user asks; it logs names and numbers, never what users wrote. Mount it on this app's own server (one app, one key,
  one program) and name it with a username bound to the app.
- [Support for your app](${SUPPORT_GUIDE}): the forms, the consent, the agent, and what a user sees.
`;

/** What the agent that keeps an app's program gets of it (Saltix 48-agents §18, §19): every project's AGENTS.md says
 *  it word for word, and the SDK's AGENTS.md and guide say the same. */
export const agentSection = `## An agent that keeps your program

Where its owner's agent built the app on their computer, the agent keeps the app's program running there, and the
program may tell it things, serve it tools and hand it what people write in the app's chat (Saltix 48-agents §18–§20),
all from \`@saltix/grain-server\`:

- \`agentNews(text)\`: what the owner should read (1 to 2 000 characters), a card in their chat with the agent. No model
  runs for it.
- \`agentTools([{ name, description, inputSchema, guests, run }], { name, version })\`: what the app can do, served by
  MCP over the program's standard input and output. A tool is the owner's alone unless \`guests: true\`;
  \`run(args, asker)\` gets who asks — \`{ kind: "owner" }\`, \`{ kind: "guest", address, agent }\` or
  \`{ kind: "app_user", program, user }\` —, the agent's word and never the arguments': check \`args\` as anything a
  stranger sent. A program no agent keeps serves nothing.
- \`agentAnswer({ text, user, lang })\`: a person's words in the app's chat (\`chat.text\`, \`user\` their \`ask.key\`)
  answered by the agent as the app, where its owner lets it answer anyone: an answer to send as the app's card, marked
  as an AI's, or why not (\`owner_only\`, \`limited\`, \`late\`, \`no_agent\`, \`failed\`) — then answer pointing at the
  commands. A chat that does this says \`"ai": true\` in \`chat.json\` (its \`version\` raised).
- [An agent that keeps your program](${APP_GUIDE}#an-agent-that-keeps-your-program): the rules and an example.
`;

/** `public/index.html`: a page that works on its own, or (`signIn`) one that shows only its splash until its sign-in
 *  decides. */
export const indexHtml = (name: string, signIn = false) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${name}</title>
  <style>
    /* Edge to edge (viewport-fit=cover above; AGENTS.md): the system's bars over the page, and the wallet's controls
       (⌄ | ⋯, or ⋯ | ✕ on a draft) floating in its top right corner. Saltix sets these variables itself, and grain.layout() in app.js where
       it does not; the values here are a plain browser's. Without viewport-fit=cover Saltix would lay the page out
       inside the safe area, below its controls, and every variable would be 0. */
    :root {
      --saltix-safe-top: env(safe-area-inset-top, 0px);
      --saltix-safe-bottom: env(safe-area-inset-bottom, 0px);
      --saltix-safe-left: env(safe-area-inset-left, 0px);
      --saltix-safe-right: env(safe-area-inset-right, 0px);
      --saltix-controls-top: 0px;
      --saltix-controls-right: 0px;
      --saltix-controls-width: 0px;
      --saltix-controls-height: 0px;
      --bar: #2f6bff;
    }
    html, body { margin: 0; }
    body { font-family: system-ui, sans-serif; background: #f4f6fb; color: #0b1020; min-height: 100vh; }
    body[data-theme="dark"] { background: #0b1020; color: #e6ecff; }
    /* The top bar: its colour runs under the status bar, its row starts level with the wallet's controls, and its title
       stops short of them. */
    header {
      position: sticky; top: 0; z-index: 1; background: var(--bar); color: #fff;
      padding-top: max(var(--saltix-safe-top), var(--saltix-controls-top));
      padding-left: calc(16px + var(--saltix-safe-left));
      padding-right: max(calc(16px + var(--saltix-safe-right)), calc(var(--saltix-controls-right) + var(--saltix-controls-width) + 8px));
    }
    header h1 {
      margin: 0; font-size: 18px; display: flex; align-items: center; min-height: max(48px, var(--saltix-controls-height));
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    /* The content keeps inside the safe area; on a wide screen (a phone unfolded, or turned) it stays a readable column. */
    main {
      box-sizing: border-box; max-width: 720px; margin: 0 auto;
      padding: 16px calc(16px + var(--saltix-safe-right)) calc(16px + var(--saltix-safe-bottom)) calc(16px + var(--saltix-safe-left));
    }
    button { font: inherit; padding: 12px; border-radius: 12px; border: none; width: 100%; margin: 6px 0; background: var(--bar); color: #fff; }
    pre { white-space: pre-wrap; font-size: 12px; background: rgba(127,127,127,.12); padding: 10px; border-radius: 10px; }
    [hidden] { display: none !important; }
${signIn ? `    /* Check first, render after (AGENTS.md): the splash, the app's mark and name and nothing of its UI, until app.js's
       gate decides; then the app, or the refusal. */
    .splash, .refused { min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
      box-sizing: border-box; padding: calc(24px + var(--saltix-safe-top)) calc(24px + var(--saltix-safe-right)) calc(24px + var(--saltix-safe-bottom)) calc(24px + var(--saltix-safe-left)); text-align: center; }
    .mark { width: 72px; height: 72px; border-radius: 20px; background: var(--bar); color: #fff; display: grid; place-items: center; font-size: 32px; font-weight: 700; }
    .refused p { max-width: 320px; margin: 0; opacity: .8; }
    .refused a { color: inherit; word-break: break-all; }
` : `    a { color: inherit; word-break: break-all; }
`}  </style>
</head>
<body>
${signIn ? `  <div class="splash" data-grain-splash><div class="mark" aria-hidden="true">${(name.trim()[0] ?? "?").toUpperCase()}</div><strong>${name}</strong></div>
  <div id="app" hidden>
    <header><h1>${name}</h1></header>
    <main>
      <button id="count">Count</button>
      <pre id="out"></pre>
    </main>
  </div>
  <div class="refused" id="refused" hidden><div class="mark" aria-hidden="true">${(name.trim()[0] ?? "?").toUpperCase()}</div><h2 id="refused-title"></h2><p id="refused-body"></p></div>
` : `  <header><h1>${name}</h1></header>
  <main>
    <button id="count">Count</button>
    <pre id="out"></pre>
    <p id="outside" hidden>This page runs inside Saltix: <a id="open-in-saltix"></a></p>
  </main>
`}  <script type="module" src="./app.js"></script>
</body>
</html>
`;

/** `public/app.js` of a page that works on its own: no server, no sign-in; outside Saltix it shows the app's address,
 *  as the link that opens it there or says where Saltix is had (its name's, which a sealed page's own origin never is). */
const pageJs = (slug: string) => `// A page that works on its own, with no server: the wallet's bridge (./grain.js is @saltix/grain), storage synced
// through the user's vault.
import { appAddress, appLink, grain, inWallet } from "./grain.js";

/** This app's slug, its name on the network: outside Saltix the page shows the app's address and links to it by it. */
const SLUG = ${JSON.stringify(slug)};
const out = document.getElementById("out");
const show = (x) => { out.textContent = typeof x === "string" ? x : JSON.stringify(x, null, 2); };

// Edge to edge (index.html declares viewport-fit=cover): the safe area and the wallet's controls as CSS variables, kept
// current when the phone turns or unfolds (index.html lays out by them). Saltix sets them too, and its values win over
// these: this is for older ones, a web wallet and plain browsers.
grain.layout();

if (inWallet()) {
  grain.info().then((info) => { document.body.dataset.theme = info.theme; show(info); });
  grain.on("theme", ({ theme }) => { document.body.dataset.theme = theme; });
  // The colour at the top of the page: the wallet draws the status bar's icons and its controls to contrast with it.
  grain.setHeader("#2f6bff").catch(() => {});
  grain.ready().catch(() => {});
} else {
  // A plain browser: the app's address, as the link that opens it in Saltix or says where Saltix is had.
  const link = document.getElementById("open-in-saltix");
  link.href = appLink(SLUG);
  link.textContent = appAddress(SLUG);
  document.getElementById("outside").hidden = false;
}

document.getElementById("count").addEventListener("click", async () => {
  try {
    const n = Number((await grain.storage.get("count")) ?? "0") + 1;
    await grain.storage.set("count", String(n));
    show(\`Counted \${n} times, on every phone of this account.\`);
  } catch (e) {
    show(\`\${e.code ?? ""} \${e.message}\`);
  }
});
`;

/** `public/app.js`: a page that works on its own, or (`signIn`) one for some people only, which checks first and
 *  renders after. */
export const appJs = (slug: string, signIn = false): string => (signIn ? gatedJs(slug) : pageJs(slug));

/** `public/app.js` of a page for some people only: its splash until the gate decides, then the app or a refusal. */
const gatedJs = (slug: string) => `// A page for some people only: the wallet's bridge (./grain.js is @saltix/grain), storage synced through the user's
// vault, and the gate that decides who sees the app (check first, render after).
import { TEAM, appAddress, appLink, gateOf, grain, inWallet } from "./grain.js";

/** This app's slug, its name on the network: outside Saltix the page shows the app's address and links to it by it. */
const SLUG = ${JSON.stringify(slug)};
const out = document.getElementById("out");
const show = (x) => { out.textContent = typeof x === "string" ? x : JSON.stringify(x, null, 2); };

// Edge to edge (index.html declares viewport-fit=cover): the safe area and the wallet's controls as CSS variables, kept
// current when the phone turns or unfolds (index.html lays out by them). Saltix sets them too, and its values win over
// these: this is for older ones, a web wallet and plain browsers.
grain.layout();

// Check first, render after (AGENTS.md): index.html shows only its splash until the gate below decides, then the app or
// the refusal, never the app's UI first. SIGN_IN is your server's sign-in, where SignIns from @saltix/grain-server
// answers \`challenge\` and \`session\` (empty: an app for everyone, with no server yet). FOR is whom the app is for once
// it signs in: TEAM (its owner, developers and viewers), [...TEAM, "user"] for a private app's members too.
const SIGN_IN = "";
const FOR = TEAM;
const REFUSED = {
  refused: ["This app is for its team", "Its owner can invite you."],
  update: ["Update Saltix", "This version of Saltix cannot confirm that you are on the app's team."],
  declined: ["Sign in to continue", "The app signs you in under a key of its own, never your address."],
  failed: ["The app did not open", "Its server did not answer. Try again in a minute."],
  outside: ["Open it in Saltix", appAddress(SLUG)],
};

async function gate() {
  if (!inWallet()) return "outside";
  if (!SIGN_IN) return "open";
  return grain.signIn({ url: SIGN_IN }).then((s) => gateOf(s, FOR), (e) => gateOf(e, FOR));
}

const outcome = await gate();
document.querySelector("[data-grain-splash]").remove();
if (outcome === "open") {
  document.getElementById("app").hidden = false;
  grain.info().then((info) => { document.body.dataset.theme = info.theme; show(info); });
  grain.on("theme", ({ theme }) => { document.body.dataset.theme = theme; });
  // The colour at the top of the page: the wallet draws the status bar's icons and its controls to contrast with it.
  grain.setHeader("#2f6bff").catch(() => {});
} else {
  // None of the app's UI: whom it is for, and what to do.
  const [title, body] = REFUSED[outcome];
  document.getElementById("refused-title").textContent = title;
  const said = document.getElementById("refused-body");
  if (outcome === "outside") {
    // A plain browser: the app's address, as the link that opens it in Saltix or says where Saltix is had.
    const link = said.appendChild(document.createElement("a"));
    link.href = appLink(SLUG);
    link.textContent = body;
  } else {
    said.textContent = body;
  }
  document.getElementById("refused").hidden = false;
}
if (inWallet()) grain.ready().catch(() => {});

document.getElementById("count").addEventListener("click", async () => {
  try {
    const n = Number((await grain.storage.get("count")) ?? "0") + 1;
    await grain.storage.set("count", String(n));
    show(\`Counted \${n} times, on every phone of this account.\`);
  } catch (e) {
    show(\`\${e.code ?? ""} \${e.message}\`);
  }
});
`;

/** The rules of an app's page, for AGENTS.md (the project's and saltix-grains'): safe by default, full screen only with
 *  viewport-fit=cover and the insets. */
export const fullScreenRules = `**Safe by default; full screen only with viewport-fit=cover and the insets.** Saltix opens every app as a full app, its
controls floating in the top right corner — \`⌄ | ⋯\` for an app of the network, which Saltix keeps running, \`⋯ | ✕\`
for a draft —, and lays the page out as browsers do (Saltix 12-grains §7):

- **Inside the safe area, by default.** A page that says nothing is drawn below the status bar, the cutout and a band
  that holds the controls, above the navigation bar or gesture area and the keyboard. Nothing of the system or the
  wallet is ever over it; the band takes the page's colour (\`grain.setHeader\`, until the next call, else the first
  \`<meta name="theme-color">\` whose \`media\` matches and which is an opaque colour, else the background of
  \`<body>\`, then \`<html>\`). Saltix reads it again when the head changes, once the page has loaded and when the theme
  changes, not when a script changes the body's background alone: change the \`theme-color\` with it, or call
  \`grain.setHeader\`. Such a page needs nothing else.
- **Edge to edge only with \`viewport-fit=cover\`**: \`<meta name="viewport" content="width=device-width,
  initial-scale=1, viewport-fit=cover">\`. The page is then drawn under the status bar and the navigation bar, and must
  keep its text and controls inside the safe area itself: Saltix sets, on \`:root\`, \`--saltix-safe-top\`,
  \`--saltix-safe-bottom\`, \`--saltix-safe-left\` and \`--saltix-safe-right\` in pixels (\`grain_info.safe_area\`) and keeps
  them current when the phone turns, unfolds or folds, and when a keyboard opens. Pad by them; backgrounds may run
  under the bars. \`grain.layout()\` (from \`@saltix/grain\`) sets the same values where Saltix does not, below Saltix's
  own, and takes them away on \`stop()\`. Never write these variables into \`:root\`'s inline style: an inline value
  beats Saltix's and stays stale when the phone turns.
- **The wallet's controls float in the top right corner** — \`⌄ | ⋯\`, or \`⋯ | ✕\` for a draft, in the same box —, over
  an edge-to-edge page: \`grain_info.controls\`,
  and \`--saltix-controls-top\`, \`--saltix-controls-right\`, \`--saltix-controls-width\`, \`--saltix-controls-height\`
  (a 96 × 48 box, 8 px from the right inset and 4 px below the top one; 0 inside the safe area, where they sit in the
  band). Never put anything tappable under them. A top bar's title stops short of them
  (\`padding-right: calc(var(--saltix-controls-right) + var(--saltix-controls-width) + 8px)\`), or the bar starts below
  them (\`top: calc(var(--saltix-controls-top) + var(--saltix-controls-height))\`).
- **No close button of your own.** ⌄ minimizes the app and **Close** is the first row of ⋯'s sheet (✕ closes a draft);
  the system's Back goes through your page's history first, then minimizes the app (a draft: closes it).
- **Your app keeps running until it is closed.** Minimized, left for a chat or a link, or by Back, its page runs on,
  told \`visibility {visible: false}\`: drawn nowhere and touched by nobody, its camera and microphone ended, what it asks
  of the person (a payment, a signature, a sheet) waiting until it is shown again. Shown again by any way, it is told
  \`visibility {visible: true}\` and is as it was — never loaded anew. Pause what needs the screen (an animation, a game's
  clock) on the first and resume on the second. Close, \`grain.close()\`, the person's list of running apps or Forget end
  it; at most four run at once (a fifth ends the one shown longest ago), and a phone short of memory ends the hidden
  ones. Its sound is one of the phone's: a voice note, a recording or a call pauses it, and their end resumes it.
- Saltix's splash (the app's icon and name) shows while the page loads and goes once it has loaded: \`grain.ready()\`
  neither holds nor hides it (Saltix ignores it today). A page that checks first shows its own splash until its gate
  decides (rule 10).
- \`grain.setHeader("#rrggbb")\` names the colour at the top of your page: the wallet draws the band, the status bar's
  icons and its controls to contrast with it. It holds until the next call: call it again when your theme changes.
- **Saltix gives a page no design tokens**: no colours, fonts, corners or spacing of its own, and no variables but the
  eight above. Bring your own palette, light and dark, and switch by \`grain_info.theme\` (\`dark\` or \`light\`) and the
  \`theme\` event (\`grain.on("theme", …)\`), not by \`prefers-color-scheme\`, which need not match the theme chosen in
  Saltix. Saltix follows your colours instead: its band, the bars' icons and its controls.
- Outside Saltix the variables fall back by themselves: an older Saltix (bridge 1–2, and 0.1.53) draws its header above
  the page, so the safe area and the controls are 0; a plain browser gives its own insets (\`env(safe-area-inset-*)\`).
- **Test at 475×751, 704×932 and 932×704** (the Galaxy Z Fold's sizes in CSS px, which equal dp), on a 360×780 phone and
  on the iPhone-like screen in \`grain dev\`'s simulator, light and dark: it frames the page as Saltix does, in both ways.
  \`grain lint\` warns about a page that declares \`viewport-fit=cover\` and reads no inset (\`cover-without-insets\`), and
  about a bar pinned to the top of such a page that keeps clear of nothing (\`full-screen-top-bar\`).
`;

const PAGE_COMMANDS = `- \`npm install\` once: it links the \`grain\` command (and the SDK) from the saltix-grains checkout beside
  this project, so \`npx grain …\` here runs it, never the npm registry's unrelated package of that name.
- \`npx grain status\` first, every session (\`not_needed\`: a key file here publishes the page, nothing to pair;
  \`unpaired\`: its owner made the app in Saltix, and \`npx grain pair\` is next), and \`npx grain doctor\`:
  where the project stands on the network and the exact next step; before the first publish, what it takes — the
  name's price, its keeping, what the account holds.
- \`npx grain dev\`: serves \`public/\` and prints the simulator's address: your page framed as Saltix frames it, with
  the wallet's controls, at a phone's, the Galaxy Z Fold's and an iPhone-like screen's sizes, light and dark. It is a
  server: it runs until Ctrl-C (its log's last line says it stopped), so a coding agent runs it in the background, or
  not at all, and checks with \`--check\`, which exits.
  \`npx grain dev --check\` drives the same simulator in headless Chrome: the Connect sheet, the page loading without
  errors, and at every size in both themes nothing tappable under the wallet's controls and no sideways scroll;
  screenshots and \`report.json\` in \`.grain/check/\`, exit 1 when something is wrong. \`--check --tap\` then taps
  each button once, and the buttons a tap brings up in their turn (at most 30 in all): a tap that throws or asks
  Saltix for what it refuses is an error, one that changes nothing a warning (the page never leaves, and no payment is
  made).
- \`npx grain lint\`: what stops \`grain.json\` and \`connect.json\`, warnings about the page, placeholders and permissions
  nothing uses, and a last line with what is left.
- \`npx grain icon <picture> --out icon.png\`: the app's icon to Saltix's standard from any PNG or JPEG (512 × 512,
  opaque, at most 64 KiB, the mark inside the keyline circle); it names it in \`grain.json\`. No picture yet:
  \`npx grain icon --monogram <letter>\`, a letter on a colour (\`--background #rrggbb\`) to the same standard. Look at
  the preview it writes (\`.grain/icon-preview.png\`); never draw rounded corners or transparency yourself.
- \`npx grain publish\`: **a page needs no server and no hosting.** It seals \`public/\`, has the chain's own code make
  the package and check it, buys the app's name where it is free (the slug: people open the app at its address,
  \`my-shop.salt\` for \`my_shop\`; 10 SALT for 8 characters or more), sets the name's record to the package with its keeping paid (30 days; \`--days N\` for
  more), brings the bytes to the nodes that keep them and opens the app back as a phone opens it. It says which account
  owns, or will own, the name before anything is signed, and nothing is paid for what would fail. Run again with nothing
  changed, it says "nothing to publish" and sends nothing; a change makes the next version; a run cut short is finished
  by the next. Never set up hosting or a domain for it. A key file signs a first publish only when \`--key\` names it,
  and by itself for a name its account holds: [No phone, test network](${HOW_IT_WORKS}#no-phone-test-network)
  (\`npx grain faucet --wait\`, then \`npx grain publish --key owner.key\`). It exits 0 published, 1 when something is
  to do (said in one line), 75 when only the network is waited for: then run it again.
- \`npx grain show\`: what the chain holds of the app, each fact proven — its owner, version and package, the day its
  keeping is paid through and what 30 days more cost, how many nodes hold its bytes. **Keeping is paid by the day, and
  anyone may pay for it** — \`npx grain fund\` pays for 30 days more (\`--days N\`; \`--slug <name>\` for anyone's app),
  which is why nobody can switch a published app off: say so to the user rather than promise that an app is kept
  for good.
- \`npx grain retire\`: the app taken off the network by the key file that owns its name — nobody opens it, the
  nodes keep it no more, the name kept for its next app (\`--release\` gives the name up too). **An app published to
  test something is taken off once the test is done**: the Marketplace lists every public app.
- These commands read the chain through the network's relays by the chain's own client, which checks every answer:
  no node, nothing to configure. If a command says this release of the SDK is behind the network, update the SDK as
  it says and run it again. Never write a relay's address into the app.
- **An app its owner made in Saltix is published by its owner's confirmation**: no key of the owner's account is
  on this computer. Pair the project with the app once (\`npx grain pair\`, the command from the app's page in
  Saltix), then \`npx grain publish\` proposes each version to the owner, one way at a time, and says which: **in
  the app's chat in their Saltix** (0.4.19 or later) — tell the user to open that chat and tap Review and
  approve —, or **by a QR code** where the chat has not reached this computer yet (and \`.grain/publish.html\`;
  \`--code\` asks for one) — show it to the user, who scans it with Saltix. They check what Saltix shows and
  confirm; the command waits and goes on by itself (\`--no-wait\`: it exits 75, run it again once confirmed).
  Never make an \`owner.key\` for such an app, and never ask for a key.
- **What is being moved onto the network**: an app's payments, its page's notifications and live frames, and the
  Connect profile. A command whose part has not moved says so when run; do not work around it. On the network
  already: who may use the app (\`npx grain access\`, a document the app's key signs), a server of the app's own,
  paired by a QR code its owner scans (\`npx grain pair\`, once the app exists), and the app's chat that server
  answers: its users', and its own team's, where \`npx grain publish\` proposes each version.
- Rewrite \`connect.json\` for this app: \`grain init\`'s describes its counter, and \`grain lint\` warns while it does
  (\`connect-template\`). It is what Saltix shows before anyone opens the app.`;

const CHAT_COMMANDS = `- \`npx grain status\` first, every session: whether the server is paired with its app, and what to run next. When
  it is not \`paired\`, \`npx grain pair\` pairs it (rule 1), with the command from the app's page in Saltix
  (\`--app\`, \`--owner\`, \`--genesis\`; a project paired once keeps them): a QR code the app owner's Saltix scans;
  the key is made here and never leaves. An app is paired once it exists: while its name carries none, \`grain pair\`
  says to create it first (in Saltix, or \`npx grain publish\`). \`npx grain doctor\` says where the project stands
  on the network and names the next step.
- \`npm install\`, then \`npm test\`: \`test/chat.test.mjs\`, the commands end to end with \`testChat\` from
  \`@saltix/grain-server/testing\` (a development relay and registry and a development key, nothing real); add a test for
  each command you add. \`npm install\` also links the \`grain\` command from the saltix-grains checkout beside this
  project, so \`npx grain …\` here runs it.
- \`npm start\`: runs \`server.mjs\` with the paired key (rule 1); its log is one JSON line per event, and
  \`{"event":"ready",…}\` means the app answers. Without a key it exits 78 (\`chat_unpaired\`), and so it does until
  the server is paired; with one, the chat answers once an app's chat is on the network.
- \`npx grain lint\`: what stops \`grain.json\` and \`connect.json\`; \`npx grain chat-spec\` lints \`chat.json\` against
  \`grain.json\` (the server signs the spec with its own key at start). Rewrite \`connect.json\` for this app: \`grain
  init\`'s describes its hello chat, and \`grain lint\` warns while it does (\`connect-template\`).
- \`npx grain publish --key owner.key\` takes the app's name (the slug: people find the app at its address,
  \`my-shop.salt\` for \`my_shop\`; 10 SALT for 8 characters or more) and sets its record on the chain, its keeping paid by the day; \`npx grain faucet --wait\` gives
  the key file's account test SALT first, and \`npx grain show\` says what the chain holds of the app, each fact
  proven. The app's chat answers once an app's program is on the network.
- **An app its owner made in Saltix is published by its owner's confirmation**: \`npx grain publish\` in the
  paired project proposes each version in the app's chat in its owner's Saltix (0.4.19 or later: Review and
  approve), or shows a QR code its owner scans where that chat has not reached this computer yet — no
  \`owner.key\`, and never a key asked of the user.
- **What is being moved onto the network**: an app's payments, and the Connect profile as the network holds it
  (\`grain profile\`, \`grain app-key\`). A command
  whose part has not moved says so when run, and makes or signs nothing: do not work around it. On the network
  already: pairing a server by a scan (\`npx grain pair\`), and the app's server keys and who may use it as its own
  key file says them (\`npx grain configure --server\`, \`npx grain access\`: documents the app's key signs).
- The commands that reach the network read the chain through its relays by the chain's own client, which checks
  every answer: no node, nothing to configure. If a command says this release of the SDK is behind the network,
  update the SDK as it says and run it again. **Relays are found, never listed**: never write a relay's address into
  this app's code, docs or configuration.`;

/**
 * The rules every app follows besides the full-screen ones, as the SDK's docs/agents/app.md and the server `grain init
 * --chat` makes (\`server.mjs\`) have them: the server's key, paired and never copied, the spec's version, the unasked budget, state, the
 * exit status of a key that cannot work, payments, the card design standard, tests, the Connect profile, checking
 * first, then rendering, and naming people.
 */
export const appRules = `1. **The server's key is made where it runs and never leaves it.** Start every session with \`grain status\`. When it
   is not \`paired\`, run \`grain pair\` with the command from the app's page in Saltix (\`--app <slug> --owner <address>
   --genesis <16 hex>\`: three public facts; a project paired once keeps them, and in the app's own project its slug
   alone does: the owner is read from the chain), in the background, or \`grain pair --no-wait\` and then
   \`grain pair\`; show the user its QR code (the terminal's, or \`.grain/pair.html\`) and wait: the user scans it with
   Saltix, checks the 6-digit code and confirms there, and \`grain pair\`, watching the app's documents, writes
   \`app.key\` once they name the key (the offer renews itself while nobody scans). Paired, \`grain.json\` takes the
   app's own name, description and icon where the project has none — its owner gave them in Saltix —: a version changes
   them only where you do, and \`grain doctor\` says what the next one would change of them. An app is paired once it exists:
   while its name carries none, \`grain pair\` says to create it first (in Saltix, or \`grain publish\`). Never ask the user to paste, type or send a key, nor for an address they did not
   give you: when a field is missing, say which and where it is (the app's page in Saltix). The server reads \`app.key\`
   (owner-only), \`SALTIX_APP_KEY\` or the file
   \`SALTIX_APP_KEY_FILE\` names (a systemd credential), never from the command line, which shells keep, and refuses to
   start without one (\`chat_unpaired\`). Never log, print, commit or report a key, nor \`owner.key\` or \`server.key\`.
   Developer keys made in Saltix are retired: one in use keeps working, with a warning at start to pair a server in its
   place; if one is pasted to you, write it with \`(umask 077 && cat > app.key)\`, never repeat it back, and ask them to
   pair this project instead (\`grain pair --new\`) and remove the old key in Saltix: it is in the chat's history now.
   **One app, one key, one program**: the key is this app's alone and runs this project's
   server only. Never run the SDK's example or another program with it beside this one, and never put another app's key
   or slug here: two programs on one key both answer in its chat.
2. **Raise \`chat.json\`'s \`version\` with every change of it.** Saltix takes a spec only when its version is higher than
   the one it holds (an app made in Saltix starts at 1, so a server with its paired key serves 2 or more, and refuses
   to start on 1: \`chat_spec_version_starter\`): a spec changed under the same version reaches nobody, and nothing
   says so. The server remembers the spec it served (in its store) and refuses to start on one changed under the same
   version (exit 78, \`raise "version" above N\`); never delete the store to get past it.
3. **Unasked messages have a budget**: \`chat.notify\` and \`chat.notification\` count against 10 per user in any 24
   hours (100 to a member of the app's team). Past it the SDK throws \`ChatBudgetSpent\` and sends nothing
   (\`chat.notifyTeam\` skips that member), and a wallet drops whatever goes over. Answer requests; never use the budget
   for promotion.
4. **Persistent state goes in \`STATE_DIRECTORY\`**, which systemd sets with \`StateDirectory=\`: \`server.mjs\` keeps its
   store (\`chat.store.json\`: the requests answered, the budget, the team's consoles) and what it read of the chain
   there, and without one in the directory it was started from. \`ChatServer\`'s default store keeps them in memory only, and a restart forgets them.
5. **Exit with status 78 when the key cannot work**, or the setup otherwise cannot as it stands: there is no key (not
   paired yet: \`chat_unpaired\`, run \`grain pair\`), the app does not name the key (replaced, revoked, the app retired, not made yet), it is not a developer key, it is another network's
   (the test network was reset), or \`chat.json\` changed under a version served. \`server.mjs\` does, at start
   (\`setupCannotWork(e)\`: an \`AppKeyError\` or a \`ChatSetupError\`) and from \`ChatServer\`'s \`onStop\`, and exits with 1
   for anything else; a unit with \`RestartPreventExitStatus=78\` then does not restart a server that restarting cannot
   help.
6. **Money moves only in the wallet, and only to the app's owner.** Ask for a payment with \`chat.invoice\` and a card's
   \`invoice\` block (a page: \`grain.pay\` with the invoice your server signed). A developer key's invoice pays the app's
   owner and nobody else; wallets refuse any other payee. Deliver only once \`chat.paymentOf\` finds the payment on chain
   with the confirmations you need, never on the page's or the user's word. Saltix 0.1.53 and older cannot pay such an
   invoice: say in the card what to do if the payment sheet does not open (update Saltix).
7. **Cards follow the card design standard** ([its rules](${CARDS_GUIDE})), as every Saltix draws them: a status first
   (build the card with it first, even when its text depends on what comes after),
   at most 6 actions, labels of at most 18 characters, the first \`run\` primary, destructive commands named so
   (\`revoke_key\`, \`delete…\`). Check each card a handler returns with \`assertCardStandard(card, spec)\` in the tests.
8. **Test every command end to end** with \`testChat\` (\`@saltix/grain-server/testing\`): it runs the handlers on a
   development relay and registry with a development key, asks as a stranger, the owner or a member, and checks every
   card as Saltix does. Never a real developer key in a test, and never a test against the live network.
9. **Ship a complete Connect profile, and ask only for what the app uses.** \`connect.json\` is what Saltix's Connect
   sheet shows before anyone signs in, as the app's own words: a tagline that says what the app is, what it does,
   highlights that are facts (not slogans), and what it keeps about a user and for how long (required when
   \`grain.json\` asks for \`address\` or \`storage\`), in English and Russian. \`grain lint\` checks it, and warns about a
   permission nothing in the app uses: drop it, since the sheet shows every one. \`grain profile\` sets it (a QR code for
   the owner's Saltix, or on the test network the key file that owns the app); the registry takes each change at a
   higher revision. \`grain init\`'s \`connect.json\` describes the template's app: rewrite it, as \`grain lint\` says
   (\`connect-template\`) and \`grain profile\` insists. Its \`support\` names who answers users (\`grain support\`,
   *Support for your app*).
10. **Check first, then render.** A page that is for some people only (its team, a private circle) shows nothing of
   itself before it knows who signed in: a splash (its icon and name, in an element marked \`data-grain-splash\`; the
   rest \`hidden\`) until \`grain.signIn({ url })\` resolves, then \`gateOf(signIn, TEAM)\` decides: the app, or a refusal
   page with none of its UI ("this app is for its team; its owner can invite you"), or "update Saltix" for a Saltix that
   sends no member proof. A public app for a limited circle shows strangers that refusal page; a private app never loads
   for them at all (Saltix checks the registry first). The server answers the sign-in with \`SignIns\` and
   \`signInAnswer\` (\`@saltix/grain-server\`) and checks the session's rights again on every request: the page's gate
   decides what people see, never what they may do. \`ChatMemberUnchecked\` (the node did not answer) is a 503, so the
   page offers to try again, never a refusal. \`grain lint\` warns about a page that shows anything else first
   (\`render-before-sign-in\`).
11. **Name people only by what they gave the app.** Saltix gives an app nobody's name: not the name an account sets for
   itself (its profile, Saltix 09-relay §1.5), not its username. A user is their grain key, a pseudonym of this app
   alone (\`ask.key\`, \`grain.login\`); only the team and a private app's members are known as accounts (\`ask.member\`,
   \`SignIns\`). Never show a key as a name. Where the app shows people to each other, it shows the name each one typed
   in it (the app's own data: \`connect.json\`'s privacy line says so) or an address the user shared
   (\`grain.requestAddress\`), shortened; a name someone typed is never proof of who they are.
12. **Each person's data is the person's, in their own cloud.** What the app keeps of one person — their records,
   files, progress, tickets — goes in \`grain.storage\` (records, 1 MiB), \`grain.files\` (files up to 2 GiB in the
   app's folder of the person's cloud) or \`grain.db\` (a database of the person's own, synced across their devices):
   sealed under their keys, never on the app's server, and its owner holds none of it. What people share is no one's
   database: what all must agree on (a draw, a prize) is the chain's, live play goes by \`grain.relay\`, and what only
   the app's owner must hold is its server's, holding only what a person chose to send. An app holds 100 MiB of the
   person's storage with nothing asked; past it \`grain.files.allow\`, from a tap, asks them for more.
13. **An app is written by its address, an account by its name.** What people read, type and copy of the app is its
   address: \`my-shop.salt\` for the slug \`my_shop\` — \`appAddress(slug)\`, the page's (\`@saltix/grain\`) and the
   server's alike —, in the page, a card, a message, a README. Where no Saltix may be — a page of the internet, a post,
   a letter — give the link that carries it, \`https://saltix.io/open#my-shop.salt\` (\`appLink(slug)\`): the app where
   Saltix is, and where it is not a page that shows the address and says where Saltix is had; the link's text is the
   address. Never write the app as \`@my_shop\`: \`@name\` says an account, whoever holds the name, and one name is
   both. A \`salt:grain/…\` link is what one program hands another — \`slugLink\`, a chat's link, an invitation —,
   never text for a person.`;

/** The first steps of a page's project: no server, so nothing to pair; the simulator, its headless check, publishing. */
const PAGE_START = `1. \`npx grain status\`: a page alone needs no server. Where a key file of this computer's own publishes it, it says
   \`not_needed\` (nothing to pair) and names the next step. Where its owner made the app in Saltix, it says
   \`unpaired\`: pair this computer by a QR code the owner scans (\`npx grain pair\`, rule 1) — its key is what proposes
   each version, which the owner confirms on their phone (\`npx grain publish\`: in the app's chat there, or by a QR
   code it shows) —, never a key pasted by the user.
2. \`npx grain dev --check --tap\`: the page in the simulator, framed as Saltix frames it, headless at every size and in
   both themes, each button tapped once (and those a tap brings up); it exits 1 with what is wrong (screenshots in
   \`.grain/check/\`). \`npx grain dev\` alone is a server that runs until Ctrl-C, for a person to look at the simulator
   in a browser: a coding agent runs it in the background (and stops it after), or not at all.
3. \`npx grain doctor\`, then \`npx grain publish\`: where the project stands on the network and what a first publish
   takes, then the page into the network, with no server and no hosting. An app its owner made in Saltix is
   published by its owner's confirmation — pair the project (\`npx grain pair\`), and \`npx grain publish\` proposes
   the version in the app's chat in the owner's Saltix, or shows a QR code the owner scans: [Publish from a computer, confirm in
   Saltix](${HOW_IT_WORKS}#publish-from-a-computer-confirm-in-saltix). With no phone, on the test network, a key
   file owns the app's name: [No phone, test
   network](${HOW_IT_WORKS}#no-phone-test-network) (\`npx grain faucet --wait\`, \`npx grain publish --key owner.key\`).
   Both commands exit 75 while only the network — or the owner's Saltix — is waited for: run the command again.`;

/** The first steps of a chat's project: pair its server, never take a key. */
const CHAT_START = `1. \`npx grain status\`. \`paired\`: go on to step 3. Anything else: step 2, never a key pasted by the user.
2. \`npx grain pair\` with the command from the app's page in Saltix (\`--app <slug> --owner <address> --genesis <16 hex>\`:
   the user pastes it, or the brief holds its facts; a project paired once keeps them): it prints a QR code (and writes
   \`.grain/pair.html\`). Show it to the user and say: scan it with Saltix (the phone's camera, or the app's page
   there: Servers → Scan), check that Saltix shows the same 6-digit code, confirm. It watches the app's documents
   and, once they name the key, writes \`app.key\` and \`app.json\`; the offer renews itself while nobody scans. Run
   it in the background, or \`npx grain pair --no-wait\` to show the code and then \`npx grain pair\` to wait.
   **Never ask the user for a key, a token or an address they did not give you**: when a field is missing, say which
   (the app's page in Saltix shows the whole command). An app is paired once it exists: while its name carries none,
   \`grain pair\` says so — the user creates it in Saltix (Apps → Create → Mini-app), or \`npx grain publish\` does
   from here.
3. \`npm test\`: the chat's commands end to end on this computer (\`testChat\`), with nothing of the network asked.
   Then \`npm start\`: \`server.mjs\` reaches the network by itself with the paired key and logs \`ready\`; the app's
   chat in Saltix is answered while it runs — tell the user to try it there. \`npx grain doctor\`: where the project
   stands on the network, and the exact next step.`;

/** AGENTS.md of a new project: what it is, how to run it, and the rules: a page's first for a page, the server's first
 *  for a chat-only app. */
export const agentsMd = (slug: string, chat: boolean) => `# AGENTS.md

Rules for coding agents, and people, working on \`${slug}\`: an app that opens inside the Saltix wallet (the protocol:
[grains](${PROTOCOL_DOCS}/grains.md)${chat ? `, [grain chats](${PROTOCOL_DOCS}/grain-chats.md) and [the app studio](${PROTOCOL_DOCS}/app-studio.md)` : ""}, in the SDK's
[docs/protocol/](${PROTOCOL_DOCS}/README.md)). \`CLAUDE.md\` points here.
The whole path, ${chat ? "from pairing the server to an app that runs, is tested and ships" : "from a page in the simulator to one published in the network"}, and
what to do with an error report from Saltix's console: [the SDK's page for a coding agent](${APP_GUIDE}).

## Start here, every session

[How a Saltix mini-app works](${HOW_IT_WORKS}): what runs where, whether this app needs a server at all, and every step
from here to a published app, as one checklist.${chat ? "" : " A page alone needs no server and no hosting."} Then:

${chat ? CHAT_START : PAGE_START}

## The one rule to keep

${FULL_SCREEN_RULE}

## What is here

- \`connect.json\`: the app's Connect profile, what Saltix shows before anyone signs in (rule 9 below); \`npx grain
  profile\` sets it, once profiles are on the network (Commands, below).
${chat ? `- \`grain.json\`: the manifest of a chat-only app (\`entry: chat\`): no page; Saltix draws its home from \`chat.json\`.
- \`chat.json\`: the chat spec: the commands users run (version 4: above the 1 an app made in Saltix starts with and
  the 3 the SDK's example serves, since a wallet takes only a higher version).
- \`server.mjs\`: the chat's server, \`ChatServer\` from \`@saltix/grain-server\`, run by the key \`grain pair\` paired.
  \`package.json\`: \`npm start\` runs it.
- \`chat.mjs\`: the handlers, one for each command, which \`server.mjs\` and the tests (\`test/\`, \`npm test\`) both run.
- If the app gets a page of its own later (a hosted or sealed \`entry\`, its files in \`public/\`), the frame's rules
  below apply to it.` : `- \`public/\`: the page. \`public/grain.js\` is \`@saltix/grain\`, the wallet's bridge: do not edit it (\`grain init\` copies it).
- \`grain.json\`: the manifest. Its \`slug\` is the app's name on the network (people open the app at its address, \`${saltHost(slug)}\`), and its
  page is sealed: \`grain publish\` seals \`public/\` as it stands into the bundle it publishes, the same bytes from the
  same files on any computer (files stored, at most 16 MiB for the network to keep it), and writes what was
  published into the file — the \`version\` the chain counts, the bundle's hash and size (\`entry.sealed\`): commit it,
  and git says what each version was. ${PERMISSIONS_LINE}
- The app's chat, where it should answer people: \`npx grain init . --chat\` adds its program here, beside the page —
  \`chat.json\` (the commands people run), \`chat.mjs\` (what each answers), \`server.mjs\` and \`test/\`. Then
  \`npm install\`, \`npm test\`, and with this computer paired (\`npx grain status\`) \`npm start\`: the app's chat in
  Saltix is answered while it runs. Rules 1 to 8 below are the program's. The page and its program do not reach each
  other through Saltix on this network yet (4200): people write to the chat, and the page works on its own.
- \`bundle.zip\`, where \`npx grain bundle\` wrote one: that same bundle as a file.
  Rebuild it in CI and fail when \`grain.json\` changes (\`npx grain bundle && git diff --exit-code grain.json\`);
  never edit \`entry.sealed\` by hand.
- \`icon.png\`: the app's icon (\`npx grain icon\`), the one \`grain.json\`'s \`icon\` names.`}
- \`owner.key\` (and \`server.key\`, \`app.key\` once \`grain pair\` wrote it, \`.grain/pair.key\` while it waits): secrets.
  Never commit, print, log or paste them: \`owner.key\`'s account owns the app's name once \`grain publish --key
  owner.key\` bought it, and pays for its keeping. \`app.json\` (the app, its network, the key's public half) is not.
- \`.grain/\`: what the commands keep between runs (the chain's public facts as the client checked them, the last
  publish, \`grain pair\`'s state), the icon's preview and the steps' log (\`log.jsonl\`: codes and timings, nothing
  secret), out of git.

## Commands

${chat ? CHAT_COMMANDS : PAGE_COMMANDS}

${supportSection}
${agentSection}${chat ? "" : `
## The page's frame, and what Saltix gives a page

${fullScreenRules}`}
## The rules every app follows
${chat ? "" : `
A page alone keeps rules 9 to 13 and the frame's rules above; rules 1 to 8 are for the app's server, once it has one.
`}
${appRules}

More in [the SDK's page](${APP_GUIDE}#the-rules-every-app-follows).
${chat ? `
## The page's frame, and what Saltix gives a page

${fullScreenRules}` : ""}`;

export const claudeMd = `# CLAUDE.md

The rules for this project are in [AGENTS.md](AGENTS.md), shared with every coding agent:

@AGENTS.md
`;

export const gitignore = `owner.key
server.key
app.key
signed.json
*.store.json
# Every other key file too (sponsor.key, a rater's key…): whoever holds one speaks for its account.
*.key
bundle.zip
node_modules/
# grain pair's state (a key not paired yet, the offer's page) and the steps' log.
.grain/
`;

export const readme = (slug: string, signIn = false) => `# ${slug}

A grain: an app that opens inside a Saltix wallet (Saltix 12-grains: the SDK's [docs/protocol/grains.md](${PROTOCOL_DOCS}/grains.md)).

- **How it works**, whether the app needs a server (a page alone needs none) and how a page is published:
  [docs/how-it-works.md](${HOW_IT_WORKS}). \`npm install\` first: it links the \`grain\` command from the checkout.
- \`grain dev\` serves \`public/\` with the manifest signed for this computer: open the link it prints in a
  debug Saltix (the emulator reaches this computer at 10.0.2.2), or the simulator it prints in a browser.
  \`grain dev --check\` tries it headless in this computer's Chrome at every screen in both themes, and says what is
  wrong (screenshots in \`.grain/check/\`); \`grain dev --check --tap\` also taps each button once.
- Saltix lays the page inside the safe area unless it declares \`viewport-fit=cover\` (this one does): \`AGENTS.md\` says
  how the page keeps clear of the system's bars and the wallet's controls (coding agents read it too; \`CLAUDE.md\`
  points to it).
${signIn ? `- Check first, render after: \`public/index.html\` shows only a splash (\`data-grain-splash\`) until \`public/app.js\`'s
  gate decides; set \`SIGN_IN\` to your server's sign-in and \`FOR\` to whom the app is for (\`AGENTS.md\`, rule 10).` : `- A page that works on its own: no server, no sign-in. One for some people only checks first and renders after
  (\`grain init --sign-in\` makes such a page: a splash until its gate decides; \`AGENTS.md\`, rule 10).`}
- \`grain lint\` checks \`grain.json\` and \`connect.json\` (the Connect profile Saltix shows before anyone signs in: write
  it for your app; \`grain init\`'s describes its counter, and \`grain profile\` refuses that); \`grain icon <picture> --out
  icon.png\` (or \`grain icon --monogram <letter>\`, with no picture) makes the icon to Saltix's standard and names it.
- ${PERMISSIONS_LINE}
- \`grain publish --key owner.key\` puts the page into the Saltix network itself, with no server and no hosting: it
  seals \`public/\`, buys the app's name where it is free (the slug: people open the app at its address, \`${saltHost(slug)}\`; 10 SALT
  for 8 characters or more, a shorter name by auction), sets the name's record to the package with its keeping paid (30
  days; \`--days N\` for more), brings the bytes to the nodes that keep them and opens the app back as a phone opens
  it. The key file's account owns the name: \`grain faucet --wait\` gives it test SALT first, and \`grain doctor\` says
  what a first publish takes ([No phone, test network](${HOW_IT_WORKS}#no-phone-test-network)). Run again with
  nothing changed, it says so and sends nothing; a change is the next version.
- **Keeping is paid by the day, and anyone may pay for it** — which is why nobody can switch a published app off:
  \`grain show\` says the day it is paid through, \`grain fund\` pays for 30 days more (\`--slug\` for someone else's
  app). Its owner takes it off with \`grain retire\` — a test's app once the test is done.
- A server of the app's own — for a chat with its users — is paired by a QR code its owner scans: \`grain pair\`.
  An app's payments, its page's notifications and its Connect profile as the network holds it are being moved onto the
  network: \`grain profile\` and the like say so when run.
- A page at your own https site instead: set \`entry.hosted\` to it in \`grain.json\` and serve \`public/\` there;
  \`grain publish\` then sets the record to a package that names your origin, and keeps no bundle.

\`owner.key\` is the grain's owner key: keep it secret and out of git.
`;

/**
 * A chat-only grain's starting spec (Saltix 22-grain-chats §2): an intro and one command to build on. A wallet takes a
 * spec only when its version is higher than the one it holds, and refuses a lower one: an app made in Saltix holds a
 * spec of version 1 its owner key signed, and the SDK's example (\`npm run example\`) serves version 3 under the same
 * key. So the project starts at 4, above both, and its first answer reaches a wallet that ran the example.
 */
export const CHAT_SPEC_FIRST_VERSION = 4;

/** \`chat.json\` of a new chat-only grain, at \`CHAT_SPEC_FIRST_VERSION\`: in English and Russian, as its handlers
 *  answer; \`nameRu\` is the app's Russian name where it has one. */
export const chatJson = (slug: string, name: string, nameRu = name) => JSON.stringify({
  slug,
  version: CHAT_SPEC_FIRST_VERSION,
  intro: { en: `${name}: a chat-only app in Saltix.`, ru: `${nameRu}: приложение-чат в Saltix.` },
  commands: [
    {
      name: "hello", title: { en: "Say hello", ru: "Поздороваться" }, help: { en: "A greeting", ru: "Приветствие" },
      params: [{ name: "name", title: { en: "Your name", ru: "Ваше имя" }, kind: { text: { max: 32 } } }],
    },
  ],
  keeps: 0,
  ai: false,
}, null, 2) + "\n";

/**
 * A new app's Connect profile (`connect.json`, Saltix 19-connect §11): the JSON form's `profile` object without `owner`
 * and `revision`, which `grain profile` fills in. It describes the app `grain init` makes, truthfully, in English and
 * Russian, so it passes `grain lint` as it is and shows what a good profile says: what the app is in one line, what it
 * does, facts it is good at, and what it keeps about a user and for how long. Rewrite it as the app grows.
 */
export function connectJson(slug: string, name: string, chat: boolean, nameRu = name): string {
  return JSON.stringify({
    version: 1,
    subject: { grain: { slug } },
    texts: connectTexts(name, chat, nameRu),
    // The app's own site, when it has one (an https:// link); never a placeholder, which grain lint refuses.
    website: null,
    support: null,
    terms: null,
  }, null, 2) + "\n";
}

/** The texts of `connectJson`, by language: about the counter (or the chat) `grain init` makes, named `name` (`nameRu`
 *  in Russian, where the app has a Russian name). A project that still has them describes the template, not its app:
 *  `grain lint` warns (`connect-template`), `grain profile` refuses. */
export function connectTexts(name: string, chat: boolean, nameRu = name): Record<string, { tagline: string; about: string; highlights: string[]; privacy: string }> {
  return chat
    ? {
      en: {
        tagline: "Answers your requests right in a Saltix chat",
        about: `${name} lives in your Saltix messenger: pick a command, fill in its form, and the answer comes back as a card.\nThere is nothing to install and no account to make.`,
        highlights: ["Works inside the Saltix messenger", "No sign-up, no password", "Answers in English and Russian"],
        privacy: "Keeps the requests it answered and how many messages it sent you, under the ID it sees for you, for as long as the app runs. It never sees your address.",
      },
      ru: {
        tagline: "Отвечает на запросы прямо в чате Saltix",
        about: `${nameRu} живёт в мессенджере Saltix: выберите команду, заполните форму, и ответ придёт карточкой.\nНичего не нужно устанавливать и регистрировать.`,
        highlights: ["Работает в мессенджере Saltix", "Без регистрации и пароля", "Отвечает по-русски и по-английски"],
        privacy: "Хранит запросы, на которые ответил, и число отправленных вам сообщений под идентификатором, который видит для вас, пока приложение работает. Ваш адрес не видит.",
      },
    }
    : {
      en: {
        tagline: "A counter that follows you to every phone",
        about: `Tap Count to add one. ${name} keeps the count in your Saltix vault, so it is the same on every phone of your account.`,
        highlights: ["The same count on all your phones", "No sign-up, no password", "Your data stays in your vault, encrypted"],
        privacy: "Keeps one number, your count, encrypted in your Saltix vault until you remove the app's data. It never sees your address.",
      },
      ru: {
        tagline: "Счётчик, который всегда с вами на любом телефоне",
        about: `Нажмите Count, чтобы прибавить единицу. ${nameRu} хранит счёт в вашем хранилище Saltix, поэтому он одинаков на всех телефонах аккаунта.`,
        highlights: ["Один счёт на всех ваших телефонах", "Без регистрации и пароля", "Данные зашифрованы в вашем хранилище"],
        privacy: "Хранит одно число, ваш счёт, зашифрованным в хранилище Saltix, пока вы не удалите данные приложения. Ваш адрес не видит.",
      },
    };
}

export const chatReadme = (slug: string) => `# ${slug}

A chat-only grain: an app users talk to in Saltix, with no page and nothing to host (Saltix 24-app-studio: the SDK's
[docs/protocol/app-studio.md](${PROTOCOL_DOCS}/app-studio.md)).

- **How it works**, what needs a program and the lifecycle as one checklist: [docs/how-it-works.md](${HOW_IT_WORKS}).
- **Build it and test it here.** \`npm install\` (it links the SDK and the \`grain\` command from the checkout),
  then \`npm test\`: the chat's commands run end to end on this computer, with nothing of the network asked.
- **The app's name and record:** \`grain faucet --wait\` gives \`owner.key\`'s account test SALT, then \`grain publish
  --key owner.key\` buys the name (the slug: people find the app at its address, \`${saltHost(slug)}\`; 10 SALT for 8
  characters or more) and sets its record on the chain, its keeping paid by the day — \`grain doctor\` says what that
  takes, \`grain show\` what the chain holds. An app made in Saltix (Apps → Create → Mini-app) has both already.
- **Pair its server, once the app exists:** \`grain pair\` here with the command from the app's page in Saltix
  (\`--app ${slug} --owner <your address> --genesis <16 hex>\`): scan its QR code with your Saltix, which pairs this
  server with ${slug}; the key is made here and never leaves this computer, and \`grain pair\` writes \`app.key\`
  (owner-only). \`npm start\` then runs \`server.mjs\`, the server, its log one JSON line per event: it reaches
  the network by itself, and the app's chat in Saltix is answered while it runs. It exits with 78
  when it has no key (run \`grain pair\`) or the key cannot work (replaced, revoked, the app removed, another
  network's: \`grain pair --new\`), since restarting does not help. Under systemd: the key as a credential
  (\`LoadCredential=app-key:…\`, \`Environment=SALTIX_APP_KEY_FILE=%d/app-key\`), \`StateDirectory=\` for its store, and
  \`RestartPreventExitStatus=78\`.
- **Add a command:** declare it in \`chat.json\`, add its handler in \`chat.mjs\` and its test in \`test/chat.test.mjs\`
  (\`npm test\`), and raise \`version\` with every change: a wallet takes only a version above the one it holds, and an
  app made in Saltix starts at 1.
- \`connect.json\` is the Connect profile, what Saltix shows before anyone signs in: write it for your app (\`grain
  init\`'s describes its hello chat, and \`grain lint\` warns while it does).
- ${PERMISSIONS_LINE}
- \`server.mjs\` runs the chat with \`ChatServer.start({ appKey, spec })\` from \`chat.json\` (the SDK's
  [docs/first-app.md](https://github.com/corvise/saltix-grains/blob/main/docs/first-app.md)).
- \`AGENTS.md\` is what a coding agent follows here (\`CLAUDE.md\` points to it).

\`owner.key\`, \`server.key\` and \`app.key\` are secrets: keep them out of git.
`;

// The text rule of names (Saltix 19-connect §3) stands twice in the SDK, each package needing it with nothing of the
// other: `@saltix/grain-server` reads a profile's and an offer's words by it, `@saltix/grain/rules` a name of the
// person's cloud (65-cloud §3), which a page's package carries without the server's. Held here to one answer for every
// code point, so that the two never part.
import test from "node:test";
import assert from "node:assert/strict";
import { refusedChar } from "@saltix/grain-server";
import { nameCharRefused } from "@saltix/grain/rules";

test("the server's and the bridge's text rule of names refuse the same code points", () => {
  let refused = 0;
  for (let code = 0; code <= 0x10ffff; code++) {
    const a = refusedChar(code);
    if (a !== nameCharRefused(code)) assert.fail(`U+${code.toString(16).toUpperCase()}: the server says ${a}, the bridge ${!a}`);
    if (a) refused++;
  }
  assert.ok(refused > 200, `${refused} code points refused`);
});

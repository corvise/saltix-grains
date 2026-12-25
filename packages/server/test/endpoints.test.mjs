// A relay's endpoint as the SDK holds one (Saltix 41-transport §18.5, §18.7): its text read, and whether its host is one
// a relay serves the public from — the node's own rule, at the edges of every range it leaves out. That a name is
// looked up within a deadline and dialed where it was found is held by found.test.mjs, where the directory vets what
// it keeps.
import test from "node:test";
import assert from "node:assert/strict";
import { endpointOf, publicHost } from "../dist/index.js";

test("an endpoint reads from its pinned line, or a name behind a CA's certificate; anything else is none", () => {
  const pin = "AB".repeat(32);
  assert.deepEqual(endpointOf(` wss://relay.example.net:30335/#${pin} `), { url: "wss://relay.example.net:30335/", cert_sha256: pin.toLowerCase() });
  assert.deepEqual(endpointOf("wss://relay.example.net/"), { url: "wss://relay.example.net/", cert_sha256: null });
  // Plain ws:// is a development relay's on this computer, which a connection may dial; a line given names none.
  for (const none of ["", "relay.example.net", "ws://relay.example.net:30335/", "ws://127.0.0.1:30335/", "https://relay.example.net/", `wss://a b/#${pin}`,
    "wss://relay.example.net:30335/#abc", `wss://relay.example.net:30335/#${"zz".repeat(32)}`, `wss://#${pin}`]) {
    assert.equal(endpointOf(none), null, none);
  }
});

test("public hosts as the node judges them: no loopback, private, link-local, CGNAT, documentation or multicast address, of IPv6 only what is given out, nor a name for none", () => {
  // Public IPv4 addresses built from their numbers, at the edges of the ranges that are not: no address of anyone's stands
  // in this text (no-relay-list.test.mjs).
  const v4 = (...octets) => octets.join(".");
  for (const host of [v4(100, 63, 255, 255), v4(100, 128, 0, 0), v4(172, 15, 255, 255), v4(172, 32, 0, 1), v4(223, 255, 255, 255),
    "[2a00:1450:4001::1]", "2001:4860:4860::8888", "::ffff:808:808", `::ffff:${v4(8, 8, 4, 4)}`, "64:ff9b::808:808", "2002:808:808::1",
    // The edges of what IPv6's registry gives out, and of the IETF's and the documentation's parts of it.
    "2000::1", "2001:200::1", "2001:db7:ffff::1", "2001:db9::1", "3ffe:ffff::1", "3fff:1000::1",
    "relay.example.net", "relay.salarium.io."]) {
    assert.ok(publicHost(host), host);
  }
  for (const host of ["0.1.2.3", "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "192.0.0.8", "192.0.2.1",
    "198.51.100.7", "203.0.113.9", "198.18.0.1", "224.0.0.1", "239.255.255.250", "240.0.0.1", "255.255.255.255", "::", "::1", "[::1]",
    "fc00::1", "fd12:3456::1", "fe80::1", "fec0::1", "ff02::1", "2001:db8::1", "100::1", "::ffff:127.0.0.1", "::ffff:7f00:1",
    "::10.1.2.3", "64:ff9b::a00:1", "2002:a00:1::1",
    // What no list of exceptions names: a translator's local prefix, an address of its translated form, Teredo, a
    // benchmark's, an identifier, the documentation's second part, a segment's, and what has no meaning yet.
    "64:ff9b:1::a00:1", "::ffff:0:a00:1", "2001::1", "2001:2::1", "2001:20::1", "2001:1ff:ffff::1", "3fff::1", "3fff:fff:ffff::1",
    "5f00::1", "1fff:ffff::1", "4000::1", "e000::1",
    // A zone's mark, and a character a parser decodes.
    "fe80::1%eth0.5", "relay.example.net%", "relay%2eexample.net",
    "localhost", "relay.localhost", "nas.local", "intranet", "router.home.arpa",
    "relay.internal", "relay.test", "relay.example", "relay.invalid"]) {
    assert.ok(!publicHost(host), host);
  }
});

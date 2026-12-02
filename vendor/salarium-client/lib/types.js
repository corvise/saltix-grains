/**
 * The forms the client's interface and the node's interface speak (specs/58-node-interface.md §3–§5; the crate
 * salarium-client's `forms` and `api`). Bytes are `0x` and their lower-case hex; a chain's item is the hex of its one
 * Borsh encoding; an integer wider than 32 bits that a reader must not round — wei, gas, a nonce — is its decimal digits.
 */
export {};

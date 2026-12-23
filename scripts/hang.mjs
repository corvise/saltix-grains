// How long a test waits for a command that ends by itself before it says the command hangs. A bound on a hang, never on
// how quick the machine is: with a computer's memory full a start alone took over twenty seconds, and four tests that
// gave it ten failed for nothing of theirs (2026-12-23).
export const HANG_MS = 120_000;

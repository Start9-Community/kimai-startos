# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

## This repo

- **Keep `versions/v2.70.1_3.ts` registered in `versions/index.ts`** — its `up` is the account repair for data older than `2.70.1:3`, which older restores need before Kimai can connect over TCP.
- **`TRUSTED_HOSTS` reaches PHP only through the Apache drop-in the `kimai` daemon writes before `exec /entrypoint.sh`.** The image's vhost `PassEnv`s a fixed list that does not include it, and `sdk.useEntrypoint()` can only append arguments, so it cannot add the line. Emit anchored, unescaped hostnames joined with `|`; Kimai's processor splits on `|` and treats anything else as a raw regex. An empty list must stay empty.

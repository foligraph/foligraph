---
id: "19ebd97a-fa9c-4a2e-8b62-aa5ed2b2fc2b"
type: "fitness-fn"
label: "No stale copies kept"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

A rule over the code fails the build when any file of packages/*/src or apps/*/(app|lib|components) imports a cache library or cache server client (ioredis, redis, Valkey, memcached, lru-cache, quick-lru, node-cache, keyv, cache-manager, ttlcache, cacache) or any package.json depends on one: a cache would arrive without superseding the decision. Tests of the SDK switch a new Publication in under a client that has read the old one (pointerTtl 50 ms): before the TTL every read comes from the old Publication, after it from the new one (never a mix), refresh() shows it at once, and an object the client holds is not fetched again.

Threshold: 0 cache libraries; a new Publication seen within pointerTtl; 0 reads mixing two Publications.

Tool: Vitest (scripts/test/runtime-rules.test.ts, packages/sdk/test/sdk.test.ts).

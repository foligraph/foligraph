---
id: "3a07343f-19f7-4909-9142-e1ab9c5e5681"
type: "scenario"
label: "Test refused past loopback"
given: "the Vitest setup scripts/vitest/loopback-only.ts and a server listening on 127.0.0.1"
then: "the first two fail with ERR_TEST_NETWORK_REFUSED before anything is sent, and the loopback server answers both of the others"
when: "a test fetches http://192.0.2.1/ or opens a socket to registry.npmjs.org, and fetches from the server on 127.0.0.1 and on localhost"
---

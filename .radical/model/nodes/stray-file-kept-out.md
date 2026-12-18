---
id: "5dcf9521-6c19-4936-baa6-405f71d6b784"
type: "scenario"
label: "Stray file kept out"
given: "a package @ws/pkg whose files name dist and src, with a postinstall script and the command ./dist/bin.js"
then: "the tarball check names src, postinstall, src/index.ts, test/pkg.test.ts and ./dist/bin.js; and @foligraph/cli, @foligraph/core, @foligraph/mcp-server, @foligraph/sdk and @foligraph/studio-helper pack with dist and schemas only and no install script"
when: "its tarball holds src/index.ts and test/pkg.test.ts but not dist/bin.js"
---

---
id: "7937a4ef-3d0c-42ab-97a2-25f4d40336f6"
type: "fitness-fn"
label: "Builds name their version"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

There is no server and no deploy to ask, so each build names its own version. The foligraph command (packages/cli) reads the version from its package.json and prints it for --version and -v; the Studio's next.config.mjs puts the version of apps/studio/package.json (and the commit, from GITHUB_SHA or git, when there is one) into the build, and every exported page carries it in its generator meta tag (Foligraph Studio <version>) and in the data-version and data-commit attributes of its html element. The Vitest test bound here runs the built command; the Playwright test opens the exported Studio and compares the page with apps/studio/package.json and .release-please-manifest.json. Both run on every pull request.

Threshold: the command and every exported Studio page name the version they were released as.

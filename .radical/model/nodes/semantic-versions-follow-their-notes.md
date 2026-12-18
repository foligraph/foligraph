---
id: "26bac80b-95b4-4981-b043-94b0337f079f"
type: "fitness-fn"
label: "Semantic versions follow their notes"
cadence: "triggered"
characteristic: "compatibility"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

scripts/check-release.mjs checks every package release-please-config.json releases: its version in package.json and .release-please-manifest.json is a valid Semantic Versioning 2.0.0 version (the regular expression semver.org publishes) and the same for all of them (the linked-versions group); its CHANGELOG.md has a section for that version listing changes; no version has two sections; each section's number is the one its notes call for after the version before (a BREAKING CHANGES heading calls for MAJOR, MINOR while MAJOR is 0; Features for MINOR; anything else for PATCH); and, once there are release tags, each is <component>-v<semantic version> of a known component and no version is tagged twice. It runs in the job checks of ci.yml on every pull request and in the job pack of release.yml; the tests bound here run it on wrong changelogs and tags and on this repository. That GitHub releases are immutable is a repository setting, seen only on GitHub.

Threshold: 0 versions that are not valid semantic versions, 0 versions released twice, 0 numbers other than the one their notes call for.

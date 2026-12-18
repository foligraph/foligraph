# Changelog

Written by release-please from the Conventional Commits that touch this package (release-please-config.json); nobody edits the generated entries.

## [0.1.1](https://github.com/foligraph/foligraph/compare/studio-helper-v0.1.0...studio-helper-v0.1.1) (2026-12-18)


### Bug Fixes

* the 14 CodeQL alerts ([#3](https://github.com/foligraph/foligraph/issues/3)) ([94a46ed](https://github.com/foligraph/foligraph/commit/94a46ed29a25c9c0eed4655dbf5b2c00e1270f2f))
* the 14 CodeQL alerts: slash trimming in linear time, no-break spaces in edits ([94a46ed](https://github.com/foligraph/foligraph/commit/94a46ed29a25c9c0eed4655dbf5b2c00e1270f2f))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @foligraph/core bumped to 0.1.1

## 0.1.0 (2026-12-18)

The first version, released with the other Foligraph packages under the same number.

### Features

* the local helper of the Studio, on loopback only: files of the working copy, git with the editor's own credentials
* review requests and asset uploads on GitHub and GitLab
* the browser entry (`@foligraph/studio-helper/browser`) for the Studio without the helper, over the GitHub and GitLab APIs

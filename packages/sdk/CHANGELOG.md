# Changelog

Written by release-please from the Conventional Commits that touch this package (release-please-config.json); nobody edits the generated entries.

## [0.1.1](https://github.com/foligraph/foligraph/compare/sdk-v0.1.0...sdk-v0.1.1) (2026-12-18)


### Bug Fixes

* the 14 CodeQL alerts ([#3](https://github.com/foligraph/foligraph/issues/3)) ([94a46ed](https://github.com/foligraph/foligraph/commit/94a46ed29a25c9c0eed4655dbf5b2c00e1270f2f))
* the 14 CodeQL alerts: slash trimming in linear time, no-break spaces in edits ([94a46ed](https://github.com/foligraph/foligraph/commit/94a46ed29a25c9c0eed4655dbf5b2c00e1270f2f))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @foligraph/cli bumped to 0.1.1
    * @foligraph/core bumped to 0.1.1

## 0.1.0 (2026-12-18)

The first version, released with the other Foligraph packages under the same number.

### Features

* a client that reads published views from a static server, with a client-side cache and retries (at most 10 kB min+gzip)
* typed reads with the types `foligraph types` generates

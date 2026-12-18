# Changelog

Written by release-please from the Conventional Commits that touch this package (release-please-config.json); nobody edits the generated entries.

## [0.1.1](https://github.com/foligraph/foligraph/compare/core-v0.1.0...core-v0.1.1) (2026-12-18)


### Bug Fixes

* the 14 CodeQL alerts ([#3](https://github.com/foligraph/foligraph/issues/3)) ([94a46ed](https://github.com/foligraph/foligraph/commit/94a46ed29a25c9c0eed4655dbf5b2c00e1270f2f))
* the 14 CodeQL alerts: slash trimming in linear time, no-break spaces in edits ([94a46ed](https://github.com/foligraph/foligraph/commit/94a46ed29a25c9c0eed4655dbf5b2c00e1270f2f))

## 0.1.0 (2026-12-18)

The first version, released with the other Foligraph packages under the same number.

### Features

* the content folder format, with the JSON Schemas of the metamodel and of the view definitions (schemas/)
* validation of content against its metamodel, links and asset references
* view resolution into variants, fragments and manifests, and incremental publication planning
* migration planning of the metamodel (relation types)

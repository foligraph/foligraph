# @foligraph/cli — `foligraph`

The command line and the CI pipeline's engine. Run it in a content repository or pass `--root`.

| Command | |
|---|---|
| `foligraph check [--format text\|json\|github] [--report file]` | The Check Run. Exits with 1 when there are errors. With `--format github` the findings appear on the pull request. |
| `foligraph publish [--target s3://bucket/prefix] [--branch b] [--commit sha] [--full]` | Builds the views incrementally and publishes them under `main` or `preview/<change>`, with an atomic switch of `current.json`. |
| `foligraph preview remove <change>` | Deletes a change's preview Publication. |
| `foligraph types [--out file]` | Generates the TypeScript types of the content types, their relations (inverse names and edge properties included) and the views, for the SDK. |
| `foligraph migrate relations [--dry-run]` | Converts the earlier format (reference fields, `children` lists) into relation types in `model/relations/`, the containment `contains`, and edges in each `meta.json`. Views that followed `children` then follow `contains`. Prints the plan; `--dry-run` writes nothing. |
| `foligraph assets gc [--dry-run] [--grace-days n]` | Deletes stored assets that no branch refers to, in fields or edge properties, and that are older than the grace period. |
| `foligraph studio [--port n]` | Starts the Studio helper on loopback and prints the Studio's URL. |

S3 access uses the default AWS credential chain. In CI that is OIDC; see `templates/`. `scripts/bench.mjs` is the 10,000-entry publish benchmark.

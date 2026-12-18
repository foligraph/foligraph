# @foligraph/studio-helper

The Studio helper is a small local process that `foligraph studio` starts. It serves the Studio's static build at `/` and the HTTP API from `src/api.ts` at `/api`. It does the work a browser cannot do: it reads and writes the files of the working copy, runs git, calls the git hosting's review-request API and uploads assets.

```ts
import { startHelper } from '@foligraph/studio-helper';

const helper = await startHelper({ root: process.cwd(), studioDir: 'apps/studio/out', port: 4600 });
console.log(`Open ${helper.url}`); // http://127.0.0.1:4600/#token=…
```

## Security

- It listens on loopback only. A non-loopback `host` is refused, and the helper checks the address it bound.
- Every `/api` request must carry `x-foligraph-token` with the session token. The token is 32 random bytes, and the helper passes it to the Studio in the URL fragment.
- It refuses a `Host` header other than `localhost`, `127.0.0.1` or `[::1]` (with the helper's port), which blocks DNS rebinding. It also refuses a foreign `Origin`.
- `/api/fs` paths must stay inside the working copy, including through symbolic links, and must never enter `.git`. Static files cannot escape the Studio build folder.

## No own authentication

- **git:** pushes use the editor's own git, through the SSH agent or credential helper. `GIT_TERMINAL_PROMPT=0` makes git fail instead of waiting for a password prompt. When a push is rejected, the error carries code `push-denied` and git's message as `detail`.
- **Hosting API:** the helper detects GitHub or GitLab from the `origin` URL (SSH or HTTPS). The token comes from the first of these that is set:
  1. `GH_TOKEN` or `GITHUB_TOKEN` (GitHub), or `GITLAB_TOKEN` (GitLab).
  2. `gh auth token --hostname <host>` (GitHub), or `glab auth token` and then `glab config get token --host <host>` (GitLab).

  For a self-hosted instance whose host name contains neither "github" nor "gitlab", set `FOLIGRAPH_GIT_HOSTING=github|gitlab`.
- **Assets:** uploads go to `foligraph.config.json` → `assets.store` (`s3://bucket/prefix`) with the AWS default provider chain (`AWS_PROFILE`, SSO and so on). The key is `<sha256>.<ext>`. If the store already holds that key, the upload is skipped.

## Components

| Module | Role |
| --- | --- |
| `git.ts`: `GitService` | Branches of changes, commit and push, merging main into a change. It turns git conflicts into field-level `Conflict`s and resolves them. |
| `hosting.ts`: `HostingClient` | GitHub pull requests and GitLab merge requests: open, find, reviews, comments, checks, missing approvals, merge, close, reopen. |
| `assets.ts`: `AssetUploader` | Content-hash upload to S3. |
| `workspace.ts`: `Workspace` | The operations of `api.ts`, independent of HTTP. The MCP server uses them too. |
| `server.ts`: `startHelper` | The `node:http` server. |

## Conflicts

When the helper merges main into a change, it compares each conflicting `meta.json` field by field (base, ours, theirs):

- A field changed on one side only is merged automatically.
- A field changed on both sides becomes a `Conflict` with `entry`, `field`, `ours` and `theirs`.
- A conflicting `index.md` becomes the field `"body"`. Any other file becomes the field `""` (the whole file).

`resolve` writes the picked values and commits the merge once no conflict is left. A `null` value removes the field, or deletes the file for `""` and `"body"`.

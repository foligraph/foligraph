/** The Studio helper: started by "foligraph studio"; also used by the MCP server. */
export * from './api.js';
export { HelperError, toApiError } from './errors.js';
export {
  GitService,
  validateChangeName,
  assertRepoPath,
  type GitOptions,
  type GitResult,
  type ChangeBranch,
  type MergeOutcome,
  type ResolveOutcome,
  type Resolution,
} from './git.js';
export { RELATION_KEY, mergeMeta, entryOf, autoMerge, conflictsOfFile, applyPicks, type Stages, type Pick } from './merge.js';
export {
  HostingClient,
  parseRemoteUrl,
  findHostingToken,
  parseCheckFindings,
  type HostingInfo,
  type HostingClientOptions,
  HostingApi,
  type HostingApiOptions,
  type FetchLike,
  type ExecLike,
  type ReviewRequestSummary,
} from './hosting.js';
export {
  AssetUploader,
  assetKey,
  assetExtension,
  contentTypeOf,
  parseAssetStore,
  type Assets,
  type AssetStore,
  type AssetUploaderOptions,
  type S3Like,
} from './assets.js';
export { AssetFolder } from './asset-folder.js';
export { Workspace, type WorkspaceOptions } from './workspace.js';
export { startHelper, isAllowedHost, isLoopbackAddress, type HelperOptions, type HelperHandle } from './server.js';

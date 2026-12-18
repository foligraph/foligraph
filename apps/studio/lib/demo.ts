/**
 * Dev-only demo mode (NEXT_PUBLIC_FOLIGRAPH_DEMO=1): the working copy comes from
 * public/demo-snapshot.json (written by scripts/snapshot.mjs) into core's
 * an in-memory FileSystem, and an in-memory stand-in of the helper simulates the
 * git and review operations, so every screen can be exercised headless.
 *
 * Simulated cases: the Change "spring-campaign" is in review with 1 approval,
 * 1 comment, a failed Check Run and a conflict on home / title; "old-promo"
 * was discarded (its branch is gone, reopen is refused); submitting a Change
 * whose name contains "denied" fails as a push denied by the git hosting.
 */
import { joinPath, META_FILE, readConfig, stableJson, type FileSystem } from '@foligraph/core';
import {
  HelperError,
  type AssetUploaded,
  type ChangeFiles,
  type ChangeSummary,
  type CommitRequest,
  type CommitResult,
  type Conflict,
  type HelperApi,
  type ResolveRequest,
  type ReviewRequest,
  type Session,
  type StartChange,
  type SubmitRequest,
} from './helper';
import { FolderedFiles } from './memory-fs';

export async function loadDemo(): Promise<{ fs: FolderedFiles; helper: DemoHelper }> {
  const res = await fetch('/demo-snapshot.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('No demo snapshot: run "node scripts/snapshot.mjs" in apps/studio');
  const files = (await res.json()) as Record<string, string>;
  const fs = new FolderedFiles(files);
  return { fs, helper: new DemoHelper(fs, files) };
}

const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const sha = () => Array.from({ length: 40 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');

export class DemoHelper implements HelperApi {
  readonly kind = 'demo' as const;
  private s: Session = {
    root: '~/work/acme-content (demo snapshot)',
    branch: 'change/spring-campaign',
    mainBranch: 'main',
    branchPrefix: 'change/',
    hosting: { kind: 'github', owner: 'acme', repo: 'acme-content', host: 'github.com' },
    hostingToken: true,
    assets: true,
    dirty: false,
  };
  private changes: ChangeSummary[] = [
    { name: 'spring-campaign', branch: 'change/spring-campaign', state: 'in-review', local: true, ahead: 3, reviewRequest: { number: 12, url: 'https://github.com/acme/acme-content/pull/12', state: 'open' } },
    { name: 'home-view', branch: 'change/home-view', state: 'draft', local: true, ahead: 1 },
    { name: 'access-denied', branch: 'change/access-denied', state: 'draft', local: true, ahead: 1 },
    { name: 'winter-sale', branch: 'change/winter-sale', state: 'closed', local: true, ahead: 2, reviewRequest: { number: 8, url: 'https://github.com/acme/acme-content/pull/8', state: 'closed' } },
    { name: 'old-promo', branch: 'change/old-promo', state: 'closed', local: false, ahead: 0, reviewRequest: { number: 9, url: 'https://github.com/acme/acme-content/pull/9', state: 'closed' } },
    { name: 'typo-fix', branch: 'change/typo-fix', state: 'merged', local: false, ahead: 0, reviewRequest: { number: 11, url: 'https://github.com/acme/acme-content/pull/11', state: 'merged' } },
  ];
  private reviews = new Map<string, ReviewRequest>([
    [
      'spring-campaign',
      {
        number: 12,
        url: 'https://github.com/acme/acme-content/pull/12',
        title: 'Spring campaign',
        state: 'open',
        missingApprovals: ['marketing-leads'],
        reviews: [{ author: 'alice', state: 'approved', submittedAt: '2026-12-09T10:12:00Z' }],
        comments: [{ author: 'bob', body: 'Can we shorten the second post title?', createdAt: '2026-12-09T11:30:00Z', path: 'content/home/blog/post-2/meta.json' }],
        checks: [
          { name: 'foligraph check', status: 'failure', findings: [{ entry: 'home/blog/post-2', field: 'title', message: 'the field "title" is required' }] },
          { name: 'foligraph preview', status: 'success' },
        ],
        mergeable: 'conflicts',
      },
    ],
    [
      'winter-sale',
      { number: 8, url: 'https://github.com/acme/acme-content/pull/8', title: 'Winter sale', state: 'closed', missingApprovals: [], reviews: [], comments: [], checks: [], mergeable: 'unknown' },
    ],
  ]);
  private conflictsOf = new Map<string, Conflict[]>([
    ['spring-campaign', [{ entry: 'home', field: 'title', file: 'content/home/meta.json', ours: 'Spring sale at Acme', theirs: 'Welcome to Acme' }]],
  ]);

  /** Pictures uploaded in this tab. */
  private uploads = new Map<string, ArrayBuffer>();

  constructor(
    private readonly fs: FileSystem,
    private readonly published: Record<string, string> = {},
  ) {}

  private change(name: string): ChangeSummary {
    const c = this.changes.find((x) => x.name === name);
    if (!c) throw new HelperError(404, { error: `There is no Change "${name}"`, code: 'not-found' });
    return c;
  }

  async session() {
    await wait();
    return { ...this.s };
  }
  async listChanges() {
    await wait(200);
    return this.changes.map((c) => ({ ...c }));
  }
  async startChange({ name }: StartChange) {
    await wait();
    if (this.changes.some((c) => c.name === name)) throw new HelperError(409, { error: `The branch change/${name} already exists`, code: 'exists' });
    const c: ChangeSummary = { name, branch: `change/${name}`, state: 'draft', local: true, ahead: 0 };
    this.changes.unshift(c);
    this.s.branch = c.branch;
    return { ...c };
  }
  async checkout(branch: string) {
    await wait();
    if (branch !== this.s.mainBranch) {
      const c = this.changes.find((x) => x.branch === branch);
      if (!c || !c.local) throw new HelperError(409, { error: `The branch ${branch} does not exist`, code: 'branch-gone' });
    }
    this.s.branch = branch;
    return { ...this.s };
  }
  async commit(_req: CommitRequest): Promise<CommitResult> {
    await wait(250);
    if (this.s.branch === this.s.mainBranch) throw new HelperError(409, { error: 'main is read-only: start a Change to edit', code: 'main-read-only' });
    const c = this.changes.find((x) => x.branch === this.s.branch);
    if (c) c.ahead++;
    return { commit: sha(), pushed: true };
  }
  async submit(name: string, req: SubmitRequest) {
    await wait(400);
    const c = this.change(name);
    if (name.includes('denied')) {
      throw new HelperError(403, {
        error: 'The git hosting rejected the push',
        code: 'push-denied',
        detail: `remote: Permission to acme/acme-content.git denied to editor.\nfatal: unable to access 'https://github.com/acme/acme-content.git/': The requested URL returned error: 403`,
      });
    }
    const number = 20 + this.reviews.size;
    const rr: ReviewRequest = {
      number,
      url: `https://github.com/acme/acme-content/pull/${number}`,
      title: req.title,
      state: 'open',
      missingApprovals: ['marketing-leads'],
      reviews: [],
      comments: [],
      checks: [{ name: 'foligraph check', status: 'in-progress' }],
      mergeable: 'blocked',
    };
    this.reviews.set(name, rr);
    c.state = 'in-review';
    c.reviewRequest = { number, url: rr.url, state: 'open' };
    return rr;
  }
  async review(name: string) {
    await wait(300);
    this.change(name);
    const rr = this.reviews.get(name);
    return rr ? structuredClone(rr) : null;
  }
  async merge(name: string) {
    await wait(400);
    const rr = this.reviews.get(name);
    if (!rr) throw new HelperError(404, { error: 'The Change has no Review Request', code: 'no-review' });
    if (rr.mergeable !== 'clean') throw new HelperError(405, { error: 'The git hosting refused to merge', code: 'not-mergeable', detail: 'Pull request is not mergeable: required status checks and reviews are not satisfied.' });
    rr.state = 'merged';
    const c = this.change(name);
    c.state = 'merged';
    c.local = false;
    if (c.reviewRequest) c.reviewRequest.state = 'merged';
    if (this.s.branch === c.branch) this.s.branch = this.s.mainBranch;
    return structuredClone(rr);
  }
  async discard(name: string) {
    await wait(300);
    const c = this.change(name);
    c.state = 'closed';
    c.local = false;
    if (c.reviewRequest) c.reviewRequest.state = 'closed';
    const rr = this.reviews.get(name);
    if (rr) rr.state = 'closed';
    if (this.s.branch === c.branch) this.s.branch = this.s.mainBranch;
    return { ok: true as const };
  }
  async reopen(name: string) {
    await wait(300);
    const c = this.change(name);
    if (!c.local) {
      throw new HelperError(409, {
        error: `The branch ${c.branch} no longer exists: a discarded Change cannot be reopened`,
        code: 'branch-gone',
      });
    }
    const rr = this.reviews.get(name);
    if (!rr) throw new HelperError(404, { error: 'The Change has no Review Request', code: 'no-review' });
    rr.state = 'open';
    c.state = 'in-review';
    if (c.reviewRequest) c.reviewRequest.state = 'open';
    return structuredClone(rr);
  }
  async update(name: string): Promise<CommitResult> {
    await wait(400);
    const conflicts = this.conflictsOf.get(name);
    if (conflicts?.length) return { commit: null, pushed: false, conflicts: structuredClone(conflicts) };
    return { commit: sha(), pushed: true };
  }
  /** The snapshot is what is published; a change other than the open one has another title on its first entry. */
  async changeFiles(name: string, at: 'base' | 'head'): Promise<ChangeFiles> {
    await wait(200);
    const c = this.change(name);
    if (!c.local) throw new HelperError(404, { error: `The branch ${c.branch} no longer exists: the change cannot be shown`, code: 'branch-gone' });
    const files = { ...this.published };
    const { contentDir } = await readConfig(new FolderedFiles(files));
    const first = Object.keys(files).find((f) => f.startsWith(`${contentDir}/`) && f.endsWith(`/${META_FILE}`));
    if (at === 'head' && first) {
      const meta = JSON.parse(files[first]!) as { fields: Record<string, unknown> };
      files[first] = stableJson({ ...meta, fields: { ...meta.fields, title: c.name.replace(/-/g, ' ') } });
    }
    return { files, other: [] };
  }
  async conflicts(name: string) {
    await wait(250);
    return structuredClone(this.conflictsOf.get(name) ?? []);
  }
  async resolve(name: string, req: ResolveRequest): Promise<CommitResult> {
    await wait(300);
    for (const r of req.resolutions) {
      if (r.field === 'body') {
        await this.fs.writeText(r.file.replace(/meta\.json$/, 'index.md'), String(r.value));
      } else if (r.file.endsWith('meta.json')) {
        const meta = JSON.parse(await this.fs.readText(r.file)) as { fields: Record<string, unknown> };
        meta.fields[r.field] = r.value;
        await this.fs.writeText(r.file, JSON.stringify(meta, null, 2) + '\n');
      }
    }
    this.conflictsOf.delete(name);
    const rr = this.reviews.get(name);
    if (rr) {
      rr.mergeable = 'clean';
      rr.checks = rr.checks.map((c) => (c.name === 'foligraph check' ? { name: c.name, status: 'in-progress' } : c));
    }
    return { commit: sha(), pushed: true };
  }
  async readAsset(key: string): Promise<ArrayBuffer> {
    const own = this.uploads.get(key);
    if (own) return own;
    const { store = '' } = (await readConfig(this.fs)).assets ?? {};
    return new TextEncoder().encode(await this.fs.readText(joinPath(store, key))).buffer as ArrayBuffer;
  }
  async uploadAsset(file: File): Promise<AssetUploaded> {
    const bytes = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '';
    await wait(300);
    this.uploads.set(hex + ext, bytes);
    return { key: hex + ext, size: file.size, contentType: file.type || 'application/octet-stream', existed: false };
  }
}

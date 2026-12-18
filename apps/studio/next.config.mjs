import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** The version and commit the Studio is built as, shown in every page it exports (ADR "Semantic versions"). */
const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
const commit = (() => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
})();

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_FOLIGRAPH_VERSION: version, NEXT_PUBLIC_FOLIGRAPH_COMMIT: commit },
  // Static export to out/, served by the Studio helper ("foligraph studio"): client-side only.
  output: 'export',
  // The end-to-end tests build the demo into a folder of their own, so out/ stays the Studio the helper serves.
  ...(process.env.FOLIGRAPH_STUDIO_DIST ? { distDir: process.env.FOLIGRAPH_STUDIO_DIST } : {}),
  // Every route is exported as <route>/index.html, which any static server serves for "/<route>/".
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  transpilePackages: ['@foligraph/core'],
};

export default nextConfig;

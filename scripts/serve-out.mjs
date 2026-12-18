// Serves an exported site on loopback as a static host does (gzip, 404.html), until it is stopped:
//   node scripts/serve-out.mjs <folder> <port>
// The website's end-to-end tests start it on apps/website/out (apps/website/playwright.config.ts).
import { resolve } from 'node:path';
import { serveStatic } from './sensors/fe-lib.mjs';

const [dir = '.', port = '0'] = process.argv.slice(2);
const { url } = await serveStatic(resolve(dir), Number(port));
console.log(`Serving ${resolve(dir)} on ${url}`);

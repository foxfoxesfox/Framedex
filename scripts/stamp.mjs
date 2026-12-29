// Adds a version to the site's own file names in index.html (app.js → app.js?v=3f9a1c20be), taken from what's in them.
// Browsers and Cloudflare keep app.js and style.css for up to 4 hours; a new name makes every update load whole.
// Runs in Cloudflare's build only (it sets CF_PAGES), so index.html doesn't show up as changed on your PC.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

if (process.env.CF_PAGES) {
  const at = p => new URL(`../public/${p}`, import.meta.url);
  let html = readFileSync(at('index.html'), 'utf8');
  for (const [attr, file] of [['href', 'style.css'], ['src', 'app.js']]) {
    const link = new RegExp(`${attr}="${file.replace('.', '\\.')}(\\?v=\\w+)?"`);
    if (!link.test(html)) throw new Error(`index.html no longer loads ${file}; update scripts/stamp.mjs`);
    const v = createHash('sha256').update(readFileSync(at(file))).digest('hex').slice(0, 10);
    html = html.replace(link, `${attr}="${file}?v=${v}"`);
    console.log(`${file}?v=${v}`);
  }
  writeFileSync(at('index.html'), html);
}

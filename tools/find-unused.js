#!/usr/bin/env node
/**
 * Lists source files that nothing reaches from the real entry points. Run from the repo root:
 *     node tools/find-unused.js
 * Follows require('./x'), import ... from './x', export ... from './x' and import('./x').
 * Package imports (axios, react ...) are ignored. Dynamic requires built from variables can't be seen,
 * so treat the output as "very likely unused" and check with git grep before deleting.
 * Scripts named migrate-*, seed-*, listUsers, resetPassword, clearAllUsers are CLI entry points: listed separately, not as dead code.
 */
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const BACKEND = ['backend'];
const FRONTEND = ['frontend/src'];
const ENTRIES = ['backend/server.js', 'frontend/src/main.jsx'];
const CLI_PATTERN = /(^|\/)(migrate[^/]*|seed[^/]*|listUsers|resetPassword|clearAllUsers)\.js$/;
const EXTS = ['', '.js', '.jsx', '.mjs', '.cjs', '/index.js', '/index.jsx'];
const IGNORE = /(node_modules|dist|build|\.git)(\/|$)/;

const walk = (dir) => {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (IGNORE.test(rel)) return [];
    return e.isDirectory() ? walk(rel) : /\.(js|jsx|mjs|cjs)$/.test(e.name) ? [rel] : [];
  });
};

const resolveFrom = (file, spec) => {
  if (!spec.startsWith('.')) return null;
  const base = path.join(path.dirname(file), spec);
  for (const ext of EXTS) {
    const cand = base + ext;
    if (fs.existsSync(path.join(ROOT, cand)) && fs.statSync(path.join(ROOT, cand)).isFile()) return cand;
  }
  return undefined; // relative but missing
};

const importsOf = (file) => {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*$/gm, '$1');
  const specs = new Set();
  const re = /(?:require\(\s*|import\s*\(\s*|from\s+|import\s+)['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(src))) specs.add(m[1]);
  return [...specs];
};

const all = [...BACKEND, ...FRONTEND].flatMap(walk);
const cli = all.filter((f) => CLI_PATTERN.test(f));
const seen = new Set();
const missing = [];
const queue = [...ENTRIES, ...cli].filter((f) => fs.existsSync(path.join(ROOT, f)));
if (!queue.length) { console.error('No entry points found. Run from the repo root (needs backend/server.js).'); process.exit(1); }

while (queue.length) {
  const f = queue.pop();
  if (seen.has(f)) continue;
  seen.add(f);
  for (const spec of importsOf(f)) {
    const r = resolveFrom(f, spec);
    if (r === undefined) missing.push(`${f} -> ${spec}`);
    else if (r) queue.push(r);
  }
}

const unused = all.filter((f) => !seen.has(f)).sort();
console.log(`\nScanned ${all.length} files from ${ENTRIES.join(' + ')} (+${cli.length} CLI scripts)\n`);
console.log('CLI scripts (run by hand, not imported):');
cli.sort().forEach((f) => console.log('  ' + f));
console.log(`\nNOT REACHED by any entry point (${unused.length}):`);
unused.forEach((f) => console.log('  ' + f));
if (missing.length) { console.log('\nBroken relative imports:'); missing.forEach((x) => console.log('  ' + x)); }
console.log('\nBefore deleting: git grep -n "<file name without extension>"');

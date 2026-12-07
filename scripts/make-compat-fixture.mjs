#!/usr/bin/env node
/**
 * Save the example game as a backward-compatibility fixture (tests/fixtures/compat/format-NN.json.gz).
 *
 *   node scripts/make-compat-fixture.mjs            # the example in the working tree
 *   node scripts/make-compat-fixture.mjs <commit>   # the example as saved at a git commit
 *
 * The fixture is the joined project (main file + nodes/*.json + .vne/editor.json), gzipped, named
 * after its formatVersion. tests/v2_3_2.test.mjs opens, checks, route-tests and re-saves every one.
 * Run `node scripts/build.mjs` first (the joiner comes from dist/test/vne.mjs).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const V = await import(pathToFileURL(path.join(repo, 'dist/test/vne.mjs')).href);
const game = 'examples/games/like-human';
const commit = process.argv[2];
const git = (...a) => execFileSync('git', a, { cwd: repo, maxBuffer: 1 << 28 }).toString();

const dir = mkdtempSync(path.join(os.tmpdir(), 'vne-fixture-'));
let subject = 'working tree';
if (commit) {
  subject = git('log', '-1', '--format=%h %s', commit).trim();
  writeFileSync(path.join(dir, 'project.vne.json'), git('show', `${commit}:${game}/project.vne.json`));
  const files = git('ls-tree', '-r', '--name-only', commit, `${game}/nodes`, `${game}/.vne`).trim().split('\n').filter(Boolean);
  for (const f of files) {
    const rel = f.slice(game.length + 1);
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), git('show', `${commit}:${f}`));
  }
} else {
  cpSync(path.join(repo, game, 'project.vne.json'), path.join(dir, 'project.vne.json'));
  try { cpSync(path.join(repo, game, 'nodes'), path.join(dir, 'nodes'), { recursive: true }); } catch { /* one-file project */ }
}
const { json } = await V.readProjectJson(dir);
const p = JSON.parse(json);
p.__source = { commit: subject.split(' ')[0], subject: subject.split(' ').slice(1).join(' ').slice(0, 80) };
const out = path.join(repo, `tests/fixtures/compat/format-${String(p.formatVersion).padStart(2, '0')}.json.gz`);
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, gzipSync(JSON.stringify(p), { level: 9 }));
console.log(`${path.relative(repo, out)} ← ${subject} (${Object.keys(p.nodes).length} nodes)`);


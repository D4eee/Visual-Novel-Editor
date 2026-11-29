#!/usr/bin/env node
/**
 * Checks and packages the community folder (run after `node scripts/build.mjs`):
 *  - every mod folder (community/mods/<category>/<name>/module.json) has a valid manifest
 *    and is packed into community/mods/<category>/<name>.vnemod (install it from the
 *    Modules window, or unzip it into a project's modules folder);
 *  - every effect preset (community/presets/effects/<category>/*.vnefx) parses and uses
 *    only built-in nodes (or nodes of a module it lists in "requires").
 * Usage: node scripts/build-community.mjs [--check]   (--check: verify only, write nothing)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const V = await import(path.join(root, 'dist/test/vne.mjs'));
const check = process.argv.includes('--check');
const engine = V.createEngine();
const problems = [];
const dirs = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []);

const mods = [];
const modsRoot = path.join(root, 'community/mods');
for (const cat of dirs(modsRoot)) {
  for (const name of dirs(path.join(modsRoot, cat))) {
    const dir = path.join(modsRoot, cat, name);
    const file = path.join(dir, 'module.json');
    if (!fs.existsSync(file)) { problems.push(`${cat}/${name}: no module.json`); continue; }
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const p of V.validateManifest(manifest)) problems.push(`${cat}/${name}: ${p.field}: ${p.message}`);
    mods.push({ cat, name, dir, manifest });
    if (!check) await V.zip.zipDir(dir, path.join(modsRoot, cat, `${name}.vnemod`));
  }
}

const presetsRoot = path.join(root, 'community/presets/effects');
let presetCount = 0;
for (const cat of dirs(presetsRoot)) {
  for (const f of fs.readdirSync(path.join(presetsRoot, cat)).filter((x) => x.endsWith('.vnefx')).sort()) {
    const where = `presets/effects/${cat}/${f}`;
    try {
      const p = V.parseEffectPreset(fs.readFileSync(path.join(presetsRoot, cat, f), 'utf8'));
      presetCount++;
      const byId = new Map(p.graph.nodes.map((n) => [n.id, n]));
      for (const n of p.graph.nodes) {
        const mod = n.type.includes('/') ? n.type.slice(0, n.type.lastIndexOf('/')) : null;
        if (mod) { if (!p.requires.includes(mod)) problems.push(`${where}: node ${n.type} needs "${mod}" in requires`); continue; }
        if (!engine.effectNodes.get(n.type)) problems.push(`${where}: unknown node ${n.type}`);
      }
      for (const e of p.graph.edges) {
        const a = byId.get(e.from.node), b = byId.get(e.to.node);
        const da = a && engine.effectNodes.get(a.type), db = b && engine.effectNodes.get(b.type);
        if (!a || !b) { problems.push(`${where}: edge ${e.id} points at a missing node`); continue; }
        if (da && !da.outputs.some((x) => x.id === e.from.port)) problems.push(`${where}: ${a.type} has no output ${e.from.port}`);
        if (db && !db.inputs.some((x) => x.id === e.to.port)) problems.push(`${where}: ${b.type} has no input ${e.to.port}`);
      }
      for (const n of p.graph.nodes) if (n.type === 'fx.param' && !p.graph.params.some((x) => x.id === n.values?.param)) problems.push(`${where}: parameter node reads an unknown parameter`);
    } catch (err) { problems.push(`${where}: ${err.message}`); }
  }
}

if (problems.length) { console.error(problems.map((p) => `✗ ${p}`).join('\n')); process.exit(1); }
console.log(`community: ${mods.length} mods${check ? '' : ' packed'}, ${presetCount} effect presets OK`);

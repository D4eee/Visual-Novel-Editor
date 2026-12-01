/**
 * Editor tools for the AI assistant.
 *
 * Each tool is described the way the Model Context Protocol (MCP) describes tools — a `name`,
 * a `description` and a JSON Schema `inputSchema` — and runs against the open project through
 * the same undoable updates as the editor's own buttons. Every change is one undo step labelled
 * "AI · …", so the user can step back through what the assistant did.
 */
import type { Block, Layer, Project, SceneData, StoryNode, VariableDef } from '@vne/core';
import {
  newId, createNode, createChapter, createLayer, createDialogueLine, createAnimation, nodePorts, connect, deleteNodes, hasSceneData,
  DIALOGUE_LAYER, CHOICE_LAYER, CHOICE_STYLE, choiceLayers, sceneLines, nextSceneNumber, syncSceneChoiceEdges, startNode,
} from '@vne/core';
import { normalizeTrack } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { newBlock } from '../script/BlockEditor';
import { ANIM_PRESETS, STYLE_PRESETS, applyAnimPreset, applyStyle } from '../scene/ElementTabs';
import { EFFECT_PRESETS } from '../effects/presets';
import { setParent, unlinkDeleted } from '../scene/sceneOps';
import { applyScript } from '../story/ImportScript';
import { TEXTBOX_KINDS } from '../scene/textboxKinds';
import { GEO_PRESETS, BONE_LAYER, bonesOf, boneMatrices } from '@vne/runtime';
import { teamOf, assigneesOf, TASK_STATUSES, HOST_PERSON } from '@vne/core';
import { addComment as teamAddComment, setStatus as teamSetStatus, setNote as teamSetNote, setAssignees as teamSetAssignees, personName } from '../team/teamOps';
import { sceneImage } from './snapshot';
import { addGeneratedImage, errorText, generateImages, useAsBackground } from '../assets/ImageGen';
import { parseScript, manuscriptOf, parseBlock, linkState, manuscriptStats, textToBlocks, sections, exploreRoutes, voiceLines, extrasOf, galleryAssets, musicAssets, replayScenes, endingNodes, choiceLayers as choicesOf } from '@vne/core';
import { generate as msGenerate, pushSection, pullSection, autoLink as msAutoLink } from '../manuscript/msOps';
import { getPrefs } from '../state/prefs';

/** An MCP tool definition. */
export interface McpTool { name: string; description: string; inputSchema: Record<string, any>; readOnly?: boolean }

export interface ToolResult { text: string; isError?: boolean; images?: { mediaType: string; data: string }[] }

/** A tool answer with pictures (for vision models). */
class WithImages { constructor(readonly value: string | object, readonly images: { mediaType: string; data: string }[]) {} }

type Run = (session: ProjectSession, input: any, label: (s: string) => string) => string | object | Promise<string | object>;

const S = {
  str: (description: string) => ({ type: 'string', description }),
  num: (description: string) => ({ type: 'number', description }),
  bool: (description: string) => ({ type: 'boolean', description }),
  obj: (properties: Record<string, any>, required: string[] = [], description?: string) => ({ type: 'object', properties, required, ...(description ? { description } : {}), additionalProperties: false }),
  arr: (items: any, description: string) => ({ type: 'array', items, description }),
  any: (description: string) => ({ description }),
};

class ToolError extends Error {}
const fail = (msg: string): never => { throw new ToolError(msg); };

/* ------------------------------------------------------------------ */
/* Lookups                                                              */
/* ------------------------------------------------------------------ */

function nodeOf(p: Project, id: string): StoryNode {
  const n = p.nodes[id] || Object.values(p.nodes).find((x) => x.name.toLowerCase() === String(id || '').toLowerCase());
  return n || fail(`No node "${id}". Use get_project_overview to see node ids.`);
}
function sceneNode(p: Project, id: string): StoryNode<SceneData> {
  const n = nodeOf(p, id);
  return hasSceneData(n) ? (n as StoryNode<SceneData>) : fail(`Node "${n.name}" (${n.type}) is not a scene.`);
}
function layerOf(scene: SceneData, id: string): Layer {
  const l = scene.layers.find((x) => x.id === id) || scene.layers.find((x) => x.name.toLowerCase() === String(id || '').toLowerCase());
  return l || fail(`No element "${id}" in this scene. Use get_scene to see element ids.`);
}
function characterId(p: Project, who: any): string | null {
  if (who == null || who === '' || /^(narrator|旁白|none|null)$/i.test(String(who))) return null;
  const c = p.characters.find((x) => x.id === who) || p.characters.find((x) => x.name.toLowerCase() === String(who).toLowerCase());
  return c ? c.id : fail(`No character "${who}". Add it with add_character first.`);
}
const round = (v: any) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
const short = (v: any, n = 80) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s && s.length > n ? `${s.slice(0, n)}…` : s; };

function chapterOf(p: Project, id?: string, fallback?: string) {
  if (!id) return p.chapters.find((c) => c.id === fallback) || p.chapters[0];
  return p.chapters.find((c) => c.id === id) || p.chapters.find((c) => c.name.toLowerCase() === id.toLowerCase()) || fail(`No chapter "${id}".`);
}

/** The scene's dialogue element, created when missing (inside a draft). */
function ensureDialogue(session: ProjectSession, draft: Project, scene: SceneData): Layer {
  let l = scene.layers.find((x) => x.type === DIALOGUE_LAYER);
  if (!l) {
    l = createLayer(session.engine, draft, DIALOGUE_LAYER, session.i18n.t('layer.dialogue'));
    l.props.lines = [];
    scene.layers.push(l);
  }
  if (!Array.isArray(l.props.lines)) l.props.lines = [];
  return l;
}

/** Validate a property patch against the element type; returns the clean patch. */
function cleanProps(session: ProjectSession, type: string, props: Record<string, any>): Record<string, any> {
  const defs = session.engine.layerProps(type);
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(props || {})) {
    const d = defs.find((x) => x.key === k);
    if (!d && !k.startsWith('fx.') && !k.startsWith('param.')) fail(`Element type ${type} has no property "${k}". Properties: ${defs.map((x) => x.key).join(', ')}`);
    out[k] = d?.type === 'number' && typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)) ? Number(v) : v;
    if (d?.type === 'textSteps') out[k] = normalizeSteps(v);
  }
  return out;
}

/** Text box steps from loose JSON: strings or { text, speaker, color, effect, speed, image: { asset, side }, event, sound }. */
function normalizeSteps(v: any): any[] {
  if (!Array.isArray(v)) fail('steps must be a list');
  return v.map((x: any) => {
    const o = typeof x === 'string' ? { text: x } : { ...(x || {}) };
    const img = o.image;
    if (img && typeof img === 'object') o.image = { assetId: img.assetId ?? img.asset ?? null, side: img.side === 'right' ? 'right' : 'left' };
    else if (img === null || img === 'none') o.image = { assetId: null };
    else delete o.image;
    return { id: typeof o.id === 'string' ? o.id : newId('stp'), text: String(o.text ?? ''), ...Object.fromEntries(Object.entries(o).filter(([k]) => !['id', 'text'].includes(k))) };
  });
}

/** Turn {type, args, body, else} JSON into blocks (defaults filled in). */
function buildBlocks(session: ProjectSession, list: any[]): Block[] {
  return (list || []).map((x: any) => {
    const def = session.engine.blocks.get(x?.type) || fail(`Unknown block "${x?.type}". Use list_blocks to see block ids.`);
    if (def.shape === 'hat') fail(`"${def.id}" is a trigger; put it in "trigger", not in the blocks list.`);
    const b = newBlock(def);
    for (const [k, v] of Object.entries(x.args || {})) {
      const a = def.args.find((y) => y.id === k) || fail(`Block ${def.id} has no argument "${k}". Arguments: ${def.args.map((y) => `${y.id}:${y.type}`).join(', ') || 'none'}`);
      b.args[a.id] = (a.type === 'expr' && (typeof v !== 'object' || v === null) ? { k: 'lit', v } : v) as any;
    }
    if (x.body) b.body = buildBlocks(session, x.body);
    if (x.else) b.else = buildBlocks(session, x.else);
    return b;
  });
}

/* ------------------------------------------------------------------ */
/* Tools                                                                */
/* ------------------------------------------------------------------ */

const TOOLS: (McpTool & { run: Run })[] = [
  {
    name: 'get_project_overview', readOnly: true,
    description: 'Read the open project: chapters, story nodes (scenes and logic) with their ids and connections, characters, variables, items, assets and what the user has open or selected. Call this first.',
    inputSchema: S.obj({}),
    run: (session) => {
      const p = session.project;
      const tab = session.ui.tabs[session.ui.active];
      return {
        name: p.name, resolution: p.settings.resolution, title: p.settings.title,
        start: startNode(p)?.id ?? null,
        chapters: p.chapters.map((c) => ({
          id: c.id, name: c.name,
          nodes: Object.values(p.nodes).filter((n) => n.chapterId === c.id).map((n) => ({
            id: n.id, type: n.type, name: n.name, ...(hasSceneData(n) ? { scene: (n.data as SceneData).number, lines: sceneLines(n.data as SceneData).length, choices: choiceLayers(n.data as SceneData).map((l) => l.props.text) } : {}),
            next: p.edges.filter((e) => e.from.node === n.id).map((e) => ({ port: e.from.port, to: e.to.node })),
          })),
        })),
        characters: p.characters.map((c) => ({ id: c.id, name: c.name, color: c.color })),
        variables: p.variables.map((v) => ({ id: v.id, name: v.name, type: v.type, initial: v.initial })),
        items: (p.items || []).map((i: any) => i.name),
        assets: p.assets.slice(0, 80).map((a: any) => ({ id: a.id, name: a.name, kind: a.kind })),
        open: tab?.kind === 'node' ? tab.nodeId : 'story graph',
        selectedNodes: session.ui.selection.nodes,
        selectedElements: tab?.kind === 'node' ? session.sceneUI(tab.nodeId).selectedLayers : [],
      };
    },
  },
  {
    name: 'get_scene', readOnly: true,
    description: 'Read one scene: its elements (id, type, name, main properties, parent link), dialogue lines, choices, animations with their keyframed properties, and interaction scripts.',
    inputSchema: S.obj({ node_id: S.str('Scene node id (or exact name)') }, ['node_id']),
    run: (session, i) => {
      const n = sceneNode(session.project, i.node_id);
      const s = n.data;
      return {
        id: n.id, name: n.name, number: s.number, background: s.background,
        elements: s.layers.map((l) => ({
          id: l.id, type: l.type, name: l.name, visible: l.visible, ...(l.parentId ? { group: l.parentId } : {}), ...(l.link ? { parent: l.link } : {}),
          props: Object.fromEntries(Object.entries(l.props).filter(([k]) => k !== 'lines').map(([k, v]) => [k, typeof v === 'object' ? short(v, 60) : round(v)])),
          ...(l.effect ? { effect: true } : {}),
          ...(l.geometry ? { geometry_nodes: l.geometry.nodes.map((g) => g.type) } : {}),
          ...(l.deform?.bind ? { bones_bound: true } : {}),
        })),
        dialogue: sceneLines(s).map((d) => ({ id: d.id, speaker: session.project.characters.find((c) => c.id === d.speakerId)?.name || 'narrator', text: d.text })),
        choices: choiceLayers(s).map((l) => ({ element: l.id, text: l.props.text, to: session.project.edges.find((e) => e.from.node === n.id && e.from.port.endsWith(l.id))?.to.node ?? null })),
        animations: s.animations.map((a) => ({ id: a.id, name: a.name, duration: a.duration, autoplay: a.autoplay, loop: a.loop, tracks: a.tracks.map((tr) => ({ element: tr.layerId, prop: tr.prop, keys: tr.keyframes.map((k) => [round(k.t), round(k.v), k.ease]) })) })),
        scripts: s.scripts.map((st) => ({ id: st.id, trigger: st.hat?.type, blocks: st.body.length, enabled: st.enabled })),
      };
    },
  },
  {
    name: 'view_scene', readOnly: true,
    description: 'Look at a scene: returns a picture of its stage (what players see, with the text box sketched in). Use it to check layout, overlaps, colors and readability after changes. Needs a model that accepts images.',
    inputSchema: S.obj({ node_id: S.str('Scene (default: the scene open in the editor)'), time: S.num('Seconds into the scene\'s first animation (default 0)') }),
    run: async (session, i) => {
      const id = i.node_id ? sceneNode(session.project, i.node_id).id : session.currentNodeId;
      if (!id || !hasSceneData(session.project.nodes[id])) fail('No scene is open; pass node_id.');
      const img = await sceneImage(session, id!, { time: typeof i.time === 'number' ? i.time : 0 });
      return new WithImages({ node_id: id, name: session.project.nodes[id!].name, width: img.width, height: img.height, stage: session.project.settings.resolution }, [img]);
    },
  },
  {
    name: 'list_element_types', readOnly: true,
    description: 'Element (layer) types that can be added to scenes, or the full property list of one type (key, type, default, options) when "type" is given.',
    inputSchema: S.obj({ type: S.str('Optional element type id, e.g. core.text') }),
    run: (session, i) => {
      if (i.type) {
        const def = session.engine.layerTypes.get(i.type) || fail(`Unknown element type ${i.type}`);
        return { type: def.id, visual: def.visual !== false, props: session.engine.layerProps(def.id).map((p) => ({ key: p.key, type: p.type, default: p.default, ...(p.options ? { options: p.options.map((o: any) => o.value) } : {}), ...(p.animatable ? { animatable: true } : {}) })) };
      }
      return session.engine.layerTypes.list().map((d) => ({ type: d.id, label: session.i18n.t(d.label), visual: d.visual !== false }));
    },
  },
  {
    name: 'list_blocks', readOnly: true,
    description: 'Interaction blocks (Scratch-style) for add_script: id, category, shape (hat = trigger, statement, c = has a body, cap = ends the script, reporter/boolean = values) and arguments.',
    inputSchema: S.obj({ category: S.str('Optional category: events, control, looks, sound, sensing, variables, story, operators, game, elements') }),
    run: (session, i) => session.engine.blocks.list().filter((b) => !i.category || b.category === i.category).map((b) => ({ id: b.id, category: b.category, shape: b.shape, label: session.i18n.t(b.label), args: b.args.map((a) => `${a.id}:${a.type}`) })),
  },
  {
    name: 'create_scene',
    description: 'Add a scene to the story. Optionally connect it after another node (from that node\'s first free output, or the given port). Returns the new node id.',
    inputSchema: S.obj({
      name: S.str('Scene name'), chapter_id: S.str('Chapter id or name (default: the chapter shown)'), after_node_id: S.str('Connect this node to the new scene'),
      after_port: S.str('Output port of after_node_id (default: its first output)'), background: S.str('Background color, e.g. #1b1d2a'), x: S.num('Graph x'), y: S.num('Graph y'),
    }, ['name']),
    run: (session, i, label) => {
      let id = '';
      session.update(label(`create scene ${i.name}`), (d) => {
        const ch = chapterOf(d, i.chapter_id, session.ui.chapterId);
        const prev = i.after_node_id ? nodeOf(d, i.after_node_id) : null;
        const n = createNode(session.engine, d, 'core.scene', ch.id, Math.round(i.x ?? (prev ? prev.x + 320 : 120)), Math.round(i.y ?? (prev ? prev.y : 120)), i.name);
        (n.data as SceneData).number = nextSceneNumber(d);
        if (i.background) (n.data as SceneData).background = i.background;
        d.nodes[n.id] = n;
        id = n.id;
        if (prev) {
          const outs = nodePorts(session.engine, d, prev).outputs;
          const port = i.after_port ? outs.find((o) => o.id === i.after_port || o.label === i.after_port) : outs.find((o) => !d.edges.some((e) => e.from.node === prev.id && e.from.port === o.id)) || outs[0];
          const inp = nodePorts(session.engine, d, n).inputs[0];
          if (port && inp) connect(session.engine, d, { node: prev.id, port: port.id }, { node: n.id, port: inp.id });
        }
      });
      return { node_id: id };
    },
  },
  {
    name: 'connect_nodes',
    description: 'Connect an output of one story node to an input of another (choices are outputs of their scene, "c:<choice element id>").',
    inputSchema: S.obj({ from_node_id: S.str('From node'), to_node_id: S.str('To node'), from_port: S.str('Output port id (default: first output)'), to_port: S.str('Input port id (default: first input)') }, ['from_node_id', 'to_node_id']),
    run: (session, i, label) => {
      let edge: string | null = null;
      session.update(label('connect nodes'), (d) => {
        const a = nodeOf(d, i.from_node_id), b = nodeOf(d, i.to_node_id);
        const outs = nodePorts(session.engine, d, a).outputs, ins = nodePorts(session.engine, d, b).inputs;
        const op = i.from_port ? outs.find((o) => o.id === i.from_port || o.label === i.from_port) : outs[0];
        const ip = i.to_port ? ins.find((o) => o.id === i.to_port) : ins[0];
        if (!op || !ip) fail(`Ports not found. Outputs: ${outs.map((o) => o.id).join(', ')}; inputs: ${ins.map((o) => o.id).join(', ')}`);
        edge = connect(session.engine, d, { node: a.id, port: op!.id }, { node: b.id, port: ip!.id });
      });
      return edge ? { edge_id: edge } : fail('These ports cannot be connected.');
    },
  },
  {
    name: 'update_node',
    description: 'Rename or move a story node, or change a scene\'s background color.',
    inputSchema: S.obj({ node_id: S.str('Node'), name: S.str('New name'), x: S.num('Graph x'), y: S.num('Graph y'), background: S.str('Scene background color') }, ['node_id']),
    run: (session, i, label) => {
      session.update(label('edit node'), (d) => {
        const n = nodeOf(d, i.node_id);
        if (i.name) n.name = i.name;
        if (typeof i.x === 'number') n.x = i.x;
        if (typeof i.y === 'number') n.y = i.y;
        if (i.background && hasSceneData(n)) (n.data as SceneData).background = i.background;
      });
      return 'ok';
    },
  },
  {
    name: 'delete_nodes',
    description: 'Delete story nodes (and their connections). Use only when the user asked to remove them.',
    inputSchema: S.obj({ node_ids: S.arr({ type: 'string' }, 'Node ids') }, ['node_ids']),
    run: (session, i, label) => { session.update(label('delete nodes'), (d) => { deleteNodes(d, (i.node_ids || []).map((x: string) => nodeOf(d, x).id)); }); return 'ok'; },
  },
  {
    name: 'create_chapter',
    description: 'Add a chapter (a separate story graph page). Returns its id.',
    inputSchema: S.obj({ name: S.str('Chapter name') }, ['name']),
    run: (session, i, label) => { const c = createChapter(i.name); session.update(label(`add chapter ${i.name}`), (d) => { d.chapters.push(c); }); return { chapter_id: c.id }; },
  },
  {
    name: 'add_character',
    description: 'Add a character who can speak dialogue lines. Returns its id.',
    inputSchema: S.obj({ name: S.str('Name'), color: S.str('Name color, e.g. #f0a0c0'), description: S.str('Optional notes') }, ['name']),
    run: (session, i, label) => {
      const existing = session.project.characters.find((c) => c.name.toLowerCase() === String(i.name).toLowerCase());
      if (existing) return { character_id: existing.id, note: 'already existed' };
      const id = newId('chr');
      session.update(label(`add character ${i.name}`), (d) => { d.characters.push({ id, name: i.name, color: i.color || '#c9b8ff', portraits: [], ...(i.description ? { description: i.description } : {}) }); });
      return { character_id: id };
    },
  },
  {
    name: 'add_dialogue_lines',
    description: 'Add dialogue lines to a scene (creates its dialogue element if needed). speaker is a character name or id, or "narrator".',
    inputSchema: S.obj({
      node_id: S.str('Scene'),
      lines: S.arr(S.obj({ speaker: S.str('Character name/id or narrator'), text: S.str('Line text') }, ['text']), 'Lines in order'),
      after_line_id: S.str('Insert after this line (default: at the end)'),
    }, ['node_id', 'lines']),
    run: (session, i, label) => {
      const ids: string[] = [];
      session.update(label('add dialogue'), (d) => {
        const n = sceneNode(d, i.node_id);
        const l = ensureDialogue(session, d, n.data);
        const lines = l.props.lines as any[];
        let at = i.after_line_id ? lines.findIndex((x) => x.id === i.after_line_id) + 1 : lines.length;
        if (at <= 0 && i.after_line_id) at = lines.length;
        for (const x of i.lines || []) { const line = createDialogueLine(String(x.text ?? ''), characterId(d, x.speaker)); lines.splice(at++, 0, line); ids.push(line.id); }
      });
      return { line_ids: ids };
    },
  },
  {
    name: 'edit_dialogue_line',
    description: 'Change or delete one dialogue line.',
    inputSchema: S.obj({ node_id: S.str('Scene'), line_id: S.str('Line id'), text: S.str('New text'), speaker: S.str('New speaker'), delete: S.bool('Delete the line') }, ['node_id', 'line_id']),
    run: (session, i, label) => {
      session.update(label('edit dialogue'), (d) => {
        const n = sceneNode(d, i.node_id);
        const l = ensureDialogue(session, d, n.data);
        const lines = l.props.lines as any[];
        const k = lines.findIndex((x) => x.id === i.line_id);
        if (k < 0) fail(`No line ${i.line_id}`);
        if (i.delete) { lines.splice(k, 1); return; }
        if (typeof i.text === 'string') lines[k].text = i.text;
        if (i.speaker !== undefined) { lines[k].speakerId = characterId(d, i.speaker); lines[k].portraitId = null; }
      });
      return 'ok';
    },
  },
  {
    name: 'add_choice',
    description: 'Add a choice button to a scene; it becomes one of the scene\'s outputs. Optionally connect it to a target node.',
    inputSchema: S.obj({ node_id: S.str('Scene'), text: S.str('Choice text'), target_node_id: S.str('Node this choice leads to') }, ['node_id', 'text']),
    run: (session, i, label) => {
      let id = '';
      session.update(label(`add choice ${i.text}`), (d) => {
        const n = sceneNode(d, i.node_id);
        const s = n.data;
        const before = choiceLayers(s).map((l) => l.id);
        const { width: W, height: H } = d.settings.resolution;
        const k = before.length;
        const l = createLayer(session.engine, d, CHOICE_LAYER, String(i.text).slice(0, 40), { x: W / 2, y: Math.round(H * 0.3 + k * (CHOICE_STYLE.height + 16)), text: i.text });
        s.layers.push(l);
        id = l.id;
        syncSceneChoiceEdges(d, n.id, before);
        if (i.target_node_id) {
          const target = nodeOf(d, i.target_node_id);
          const port = nodePorts(session.engine, d, n).outputs.find((o) => o.id.endsWith(l.id));
          const inp = nodePorts(session.engine, d, target).inputs[0];
          if (port && inp) connect(session.engine, d, { node: n.id, port: port.id }, { node: target.id, port: inp.id });
        }
      });
      return { element_id: id };
    },
  },
  {
    name: 'import_script',
    description: 'Create scenes, dialogue and choices from a screenplay in one step (faster than many add_* calls for a whole story). Format, one item per line: "## Scene name" starts a scene; "# Chapter" starts a chapter; "Name: text" or "Name (portrait): text" is a line; other lines (or "> text") are narration; "* Choice text -> Scene name" adds a choice; "-> Scene name" or "-> END" says where the scene continues; "[bg: #hex or image asset name]", "[music: asset]", "[voice: asset]" (next line); "//" comments. Scenes without choices or "->" continue to the next scene. Missing characters are created.',
    inputSchema: S.obj({ script: S.str('The screenplay text'), chapter_id: S.str('Chapter for scenes outside a "#" chapter (default: the one shown)'), make_chapters: S.bool('Create chapters for "#" headings (default true)') }, ['script']),
    run: (session, i, label) => {
      const parsed = parseScript(String(i.script || ''));
      if (!parsed.chapters.some((c) => c.scenes.length)) fail('The script has no scenes.');
      const r = applyScript(session, parsed, { chapterId: i.chapter_id ? chapterOf(session.project, i.chapter_id).id : session.ui.chapterId, chapters: i.make_chapters !== false, label: label('import script') });
      return { node_ids: r.nodeIds, first_node_id: r.firstNodeId, characters_created: r.characters, warnings: r.warnings.map((w) => `line ${w.line}: ${w.code} ${w.text}`) };
    },
  },
  {
    name: 'generate_image',
    description: 'Draft an image with the image service set up in Settings → Image generation and add it to the assets. kind "background" makes a stage-sized scene background (set use_as_background_of to put it behind a scene); "character" makes a full-body sprite sketch (add portraits to a character in the Characters panel). Generating can cost money: only do it when the user asked for images. Returns the asset id.',
    inputSchema: S.obj({
      prompt: S.str('What to draw (subject, setting, style, light, mood)'),
      kind: { type: 'string', enum: ['background', 'character', 'other'], description: 'background (default), character or other' },
      name: S.str('Asset name (default: from the prompt)'),
      negative: S.str('Things to avoid'),
      use_as_background_of: S.str('Scene to use the image as background'),
    }, ['prompt']),
    run: async (session, i) => {
      const kind = ['background', 'character', 'other'].includes(i.kind) ? i.kind : 'background';
      const target = i.use_as_background_of ? sceneNode(session.project, i.use_as_background_of) : null;
      let r;
      try { r = await generateImages(session, { prompt: String(i.prompt), kind, negative: i.negative, count: 1 }); }
      catch (e) { return fail(`Image generation failed: ${errorText(session.i18n.t, e)}`); }
      const img = r.images[0];
      const asset = await addGeneratedImage(session, img, i.name || `${kind}-${i.prompt}`);
      if (!asset) return fail('The image could not be added to the assets.');
      if (target) useAsBackground(session, target.id, asset);
      return new WithImages({ asset_id: asset.id, name: asset.name, model: r.model, ...(target ? { background_of: target.id } : {}) }, [{ mediaType: img.mediaType, data: img.data }]);
    },
  },
  {
    name: 'add_element',
    description: 'Add an element (layer) to a scene: text, image, shape, button, character sprite, free dialogue box, audio… props uses the type\'s property keys (see list_element_types). Position x/y is the anchor point in stage pixels. Returns the element id.',
    inputSchema: S.obj({ node_id: S.str('Scene'), type: S.str('Element type, e.g. core.text, core.shape, core.image, core.freeDialogue'), name: S.str('Element name'), props: S.any('Property values, e.g. {"text":"Hello","x":640,"y":120,"fontSize":48}') }, ['node_id', 'type']),
    run: (session, i, label) => {
      const def = session.engine.layerTypes.get(i.type) || fail(`Unknown element type ${i.type}. Use list_element_types.`);
      if (i.type === CHOICE_LAYER) fail('Use add_choice for choices.');
      let id = '';
      session.update(label(`add ${i.name || session.i18n.t(def.label)}`), (d) => {
        const n = sceneNode(d, i.node_id);
        if (i.type === DIALOGUE_LAYER) { id = ensureDialogue(session, d, n.data).id; return; }
        const l = createLayer(session.engine, d, i.type, i.name || session.i18n.t(def.label), cleanProps(session, i.type, i.props || {}));
        if (i.type === 'core.background') n.data.layers.unshift(l); else n.data.layers.push(l);
        id = l.id;
      });
      return { element_id: id };
    },
  },
  {
    name: 'set_element_props',
    description: 'Change an element\'s properties (base values), visibility or name. To animate, use add_keyframes instead.',
    inputSchema: S.obj({ node_id: S.str('Scene'), element_id: S.str('Element id or name'), props: S.any('Property values to set'), name: S.str('New name'), visible: S.bool('Visible at the start of the scene') }, ['node_id', 'element_id']),
    run: (session, i, label) => {
      session.update(label('edit element'), (d) => {
        const n = sceneNode(d, i.node_id);
        const l = layerOf(n.data, i.element_id);
        Object.assign(l.props, cleanProps(session, l.type, i.props || {}));
        if (i.name) l.name = i.name;
        if (typeof i.visible === 'boolean') l.visible = i.visible;
      });
      return 'ok';
    },
  },
  {
    name: 'delete_elements',
    description: 'Remove elements from a scene (with their keyframes). Use only when the user asked.',
    inputSchema: S.obj({ node_id: S.str('Scene'), element_ids: S.arr({ type: 'string' }, 'Element ids') }, ['node_id', 'element_ids']),
    run: (session, i, label) => {
      session.update(label('delete elements'), (d) => {
        const n = sceneNode(d, i.node_id);
        const ids = new Set((i.element_ids || []).map((x: string) => layerOf(n.data, x).id));
        const before = choiceLayers(n.data).map((l) => l.id);
        const ui = session.sceneUI(n.id);
        unlinkDeleted(session, n.data, ids as Set<string>, ui.clipId, ui.time);
        n.data.layers = n.data.layers.filter((l) => !ids.has(l.id));
        for (const l of n.data.layers) { if (l.parentId && ids.has(l.parentId)) l.parentId = null; }
        for (const a of n.data.animations) { a.tracks = a.tracks.filter((t) => !ids.has(t.layerId)); a.media = a.media.filter((m) => !ids.has(m.layerId)); }
        syncSceneChoiceEdges(d, n.id, before);
      });
      return 'ok';
    },
  },
  {
    name: 'set_element_parent',
    description: 'Make an element follow another element\'s position, rotation and scale (After Effects-style parent). parent_id null removes the link. The element stays where it is.',
    inputSchema: S.obj({ node_id: S.str('Scene'), element_id: S.str('Child element'), parent_id: { type: ['string', 'null'], description: 'Parent element id, or null' } }, ['node_id', 'element_id', 'parent_id']),
    run: (session, i) => {
      const n = sceneNode(session.project, i.node_id);
      const child = layerOf(n.data, i.element_id);
      const parent = i.parent_id ? layerOf(n.data, i.parent_id) : null;
      setParent(session, n.id, child.id, parent ? parent.id : null);
      return 'ok';
    },
  },
  {
    name: 'add_keyframes',
    description: 'Animate a property of an element with keyframes (time in seconds from the animation start). Eases: linear, easeIn, easeOut, easeInOut, backOut, bounce, elastic, step. Creates the scene\'s animation if needed.',
    inputSchema: S.obj({
      node_id: S.str('Scene'), element_id: S.str('Element'), prop: S.str('Animatable property, e.g. x, y, opacity, scaleX, rotation'),
      keys: S.arr(S.obj({ time: S.num('Seconds'), value: S.any('Value'), ease: S.str('Ease to the next key') }, ['time', 'value']), 'Keyframes'),
      animation_id: S.str('Animation (default: the first one)'), replace: S.bool('Remove the property\'s other keys first'),
    }, ['node_id', 'element_id', 'prop', 'keys']),
    run: (session, i, label) => {
      session.update(label(`animate ${i.prop}`), (d) => {
        const n = sceneNode(d, i.node_id);
        const l = layerOf(n.data, i.element_id);
        const pdef = session.engine.layerProps(l.type).find((p) => p.key === i.prop);
        if (!pdef && !String(i.prop).startsWith('fx.')) fail(`${l.type} has no property ${i.prop}`);
        if (pdef && !pdef.animatable) fail(`${i.prop} cannot be animated`);
        let clip = i.animation_id ? n.data.animations.find((a) => a.id === i.animation_id) : n.data.animations[0];
        if (!clip) { clip = createAnimation(session.i18n.t('anim.defaultName', { n: 1 }), 2); clip.autoplay = true; n.data.animations.push(clip); }
        let tr = clip.tracks.find((x) => x.layerId === l.id && x.prop === i.prop);
        if (!tr) { tr = { id: newId('trk'), layerId: l.id, prop: i.prop, keyframes: [] }; clip.tracks.push(tr); }
        if (i.replace) tr.keyframes = [];
        for (const k of i.keys || []) {
          const time = Math.max(0, Number(k.time) || 0);
          const v = pdef?.type === 'number' ? Number(k.value) : k.value;
          const ex = tr.keyframes.find((x) => Math.abs(x.t - time) < 1e-3);
          if (ex) { ex.v = v; if (k.ease) ex.ease = k.ease; } else tr.keyframes.push({ id: newId('key'), t: time, v, ease: k.ease || 'easeInOut' });
          clip.duration = Math.max(clip.duration, Math.ceil(time * 10) / 10);
        }
        normalizeTrack(tr);
      });
      return 'ok';
    },
  },
  {
    name: 'apply_animation_preset',
    description: `Add a ready-made animation to an element at a time: ${ANIM_PRESETS.map((p) => p.id).join(', ')}.`,
    inputSchema: S.obj({ node_id: S.str('Scene'), element_id: S.str('Element'), preset: { type: 'string', enum: ANIM_PRESETS.map((p) => p.id) }, start: S.num('Start time in seconds (default 0)'), duration: S.num('Length in seconds (default 0.6)') }, ['node_id', 'element_id', 'preset']),
    run: (session, i, label) => {
      const n = sceneNode(session.project, i.node_id);
      const l = layerOf(n.data, i.element_id);
      const p = ANIM_PRESETS.find((x) => x.id === i.preset) || fail(`Unknown preset ${i.preset}`);
      applyAnimPreset(session, n.id, l.id, p, Math.max(0.05, Number(i.duration) || 0.6), label(`animation ${p.id}`), Math.max(0, Number(i.start) || 0));
      return 'ok';
    },
  },
  {
    name: 'apply_look',
    description: `Apply a built-in look to an element: text (${(STYLE_PRESETS['core.text'] || []).map((p) => p.id).join(', ')}), shape (${(STYLE_PRESETS['core.shape'] || []).map((p) => p.id).join(', ')}), button (${(STYLE_PRESETS['core.button'] || []).map((p) => p.id).join(', ')}), free dialogue (${(STYLE_PRESETS['core.freeDialogue'] || []).map((p) => p.id).join(', ')}); or a picture effect: ${EFFECT_PRESETS.filter((p) => p.id !== 'empty').map((p) => p.id).join(', ')}.`,
    inputSchema: S.obj({ node_id: S.str('Scene'), element_id: S.str('Element'), look: S.str('Look id'), effect: S.str('Effect id') }, ['node_id', 'element_id']),
    run: (session, i, label) => {
      const n = sceneNode(session.project, i.node_id);
      const l = layerOf(n.data, i.element_id);
      if (i.look) {
        const p = (STYLE_PRESETS[l.type] || []).find((x) => x.id === i.look) || fail(`No look "${i.look}" for ${l.type}`);
        applyStyle(session, n.id, l.id, p.props, label(`look ${p.id}`));
      }
      if (i.effect) {
        const e = EFFECT_PRESETS.find((x) => x.id === i.effect) || fail(`No effect "${i.effect}"`);
        session.update(label(`effect ${e.id}`), (d) => { const x = sceneNode(d, n.id).data.layers.find((y) => y.id === l.id); if (x) x.effect = { kind: 'inline', graph: e.make() }; });
      }
      return 'ok';
    },
  },
  {
    name: 'add_text_box',
    description: `Add a ready-made text box: ${TEXTBOX_KINDS.map((k) => k.id).join(', ')} (adv = bottom dialogue box with name and portrait, nvl = full-screen text, bubble/thought = comic bubbles, shout, caption, chat, note, ribbon = title banner, toast = pop-up notice). Optional steps make it play one click at a time: each step is a string or { text, speaker, color, effect (none|typewriter|fade|slide|pop|wave|shake), speed, image: { asset: assetId, side: left|right } or null, event (message sent when the step shows), sound (assetId) }. props overrides any text box property (e.g. x, y, width, height, advance: click|auto|none, stepMode: replace|append, endAction: stay|hide|loop, imageMode: inside|outside). Returns the element id.`,
    inputSchema: S.obj({ node_id: S.str('Scene'), kind: { type: 'string', enum: TEXTBOX_KINDS.map((k) => k.id) }, name: S.str('Element name'), text: S.str('Text when there are no steps'), steps: S.arr(S.any('A step'), 'Steps, in order'), props: S.any('Other text box properties') }, ['node_id']),
    run: (session, i, label) => {
      const kind = TEXTBOX_KINDS.find((k) => k.id === (i.kind || 'basic')) || fail(`Unknown kind ${i.kind}`);
      const { width: W, height: H } = session.project.settings.resolution;
      const t = session.i18n.t;
      const props: Record<string, any> = { ...kind.props(W, H, t), ...cleanProps(session, 'core.textbox', i.props || {}) };
      if (typeof i.text === 'string') props.text = i.text;
      if (Array.isArray(i.steps)) { props.steps = normalizeSteps(i.steps); props.step = 0; }
      let id = '';
      session.update(label(`add ${t(`tbKind.${kind.id}`)}`), (d) => {
        const n = sceneNode(d, i.node_id);
        const l = createLayer(session.engine, d, 'core.textbox', i.name || t(`tbKind.${kind.id}`), props);
        n.data.layers.push(l);
        id = l.id;
      });
      return { element_id: id };
    },
  },
  {
    name: 'add_bones',
    description: 'Give any visible element bones so it bends like a puppet. Each bone: { name, x, y (start point; for a root bone in the element\'s own box, 0..width × 0..height, y down; for a child bone in its parent bone\'s space, where x = parent length is the parent\'s tip), rotation (degrees, clockwise, 0 = pointing right, -90 = up), length, parent (name of an earlier bone in this list, or of an existing bone) }. bind: true (default) makes this pose the rest pose; then turning a bone (set_element_props or add_keyframes on the bone\'s rotation / x / y / scaleX) bends the element. Returns the bone ids.',
    inputSchema: S.obj({ node_id: S.str('Scene'), element_id: S.str('Element to bend'), bones: S.arr(S.obj({ name: S.str('Bone name'), x: S.num('Start x'), y: S.num('Start y'), rotation: S.num('Degrees'), length: S.num('Length in px'), parent: S.str('Parent bone name') }, ['x', 'y']), 'Bones, parents first'), bind: S.bool('Bind after adding (default true)') }, ['node_id', 'element_id', 'bones']),
    run: (session, i, label) => {
      const ids: string[] = [];
      session.update(label('add bones'), (d) => {
        const n = sceneNode(d, i.node_id);
        const el = layerOf(n.data, i.element_id);
        if (el.type === BONE_LAYER || el.type === 'core.group' || session.engine.layerTypes.get(el.type)?.visual === false) fail('Bones go on a visible element (not a group, bone or audio).');
        const named = new Map<string, string>(bonesOf(n.data.layers, el.id).map((b) => [b.name.toLowerCase(), b.id]));
        let at = n.data.layers.indexOf(el);
        for (const b of bonesOf(n.data.layers, el.id)) at = Math.max(at, n.data.layers.indexOf(b));
        (i.bones || []).forEach((b: any) => {
          const parent = b.parent ? named.get(String(b.parent).toLowerCase()) || fail(`No bone "${b.parent}" (parents must come first).`) : el.id;
          const name = String(b.name || `${session.i18n.t('layer.bone')} ${named.size + 1}`);
          const bone = createLayer(session.engine, d, BONE_LAYER, name, { x: Number(b.x) || 0, y: Number(b.y) || 0, rotation: Number(b.rotation) || 0, length: Math.max(1, Number(b.length) || 100) });
          bone.parentId = parent;
          n.data.layers.splice(++at, 0, bone);
          named.set(name.toLowerCase(), bone.id);
          ids.push(bone.id);
        });
        if (i.bind !== false) {
          const bind: Record<string, number[]> = {};
          for (const [bid, m] of boneMatrices(n.data.layers, el.id, (l) => l.props)) bind[bid] = m.map((v) => Math.round(v * 1e5) / 1e5);
          el.deform = { grid: 16, falloff: 3, pad: 64, ...(el.deform || {}), bind };
        }
      });
      return { bone_ids: ids, bound: i.bind !== false };
    },
  },
  {
    name: 'set_geometry_nodes',
    description: `Give an element geometry nodes (math that moves, copies and bends it every frame). Either a starting point preset (${GEO_PRESETS.map((p) => p.id).join(', ')}: float = bob and sway, ring = pulsing circle of copies, gridWave = grid of copies with a wave, jelly = squash and wobble, flag = waving bend, swirl = twisting) or a full graph { nodes: [{ id, type, x, y, values }], edges: [{ from: { node, port }, to: { node, port } }] } using geo.* node types (outputs: geo.output takes geometry / deform; geo.move, geo.bone, geo.drive drive properties). remove: true deletes them.`,
    inputSchema: S.obj({ node_id: S.str('Scene'), element_id: S.str('Element'), preset: { type: 'string', enum: GEO_PRESETS.map((p) => p.id) }, graph: S.any('A geometry graph'), remove: S.bool('Remove the geometry nodes') }, ['node_id', 'element_id']),
    run: (session, i, label) => {
      let graph: any = null;
      if (!i.remove) {
        if (i.preset) graph = (GEO_PRESETS.find((p) => p.id === i.preset) || fail(`No preset ${i.preset}`)).make();
        else if (i.graph && Array.isArray(i.graph.nodes)) {
          const nodes = i.graph.nodes.map((x: any, k: number) => {
            const def = session.engine.geoNodes.get(x?.type) || fail(`Unknown geometry node "${x?.type}". Types: ${session.engine.geoNodes.list().map((d) => d.id).join(', ')}`);
            return { id: String(x.id || `gn${k + 1}`), type: def.id, x: Number(x.x) || k * 260, y: Number(x.y) || 0, values: x.values || {} };
          });
          const has = new Set(nodes.map((x: any) => x.id));
          const edges = (i.graph.edges || []).map((e: any, k: number) => {
            if (!has.has(e?.from?.node) || !has.has(e?.to?.node)) fail('An edge points at a node that is not in the graph.');
            return { id: String(e.id || `ge${k + 1}`), from: { node: e.from.node, port: String(e.from.port) }, to: { node: e.to.node, port: String(e.to.port) } };
          });
          graph = { nodes, edges };
        } else fail('Give a preset, a graph, or remove: true.');
      }
      session.update(label(i.remove ? 'remove geometry nodes' : 'geometry nodes'), (d) => {
        const l = layerOf(sceneNode(d, i.node_id).data, i.element_id);
        if (graph) l.geometry = graph; else delete l.geometry;
      });
      return 'ok';
    },
  },
  {
    name: 'team_overview',
    description: 'The team (1.4): people and roles, who is assigned to each chapter and scene, task status (todo, doing, review, done) and open comments. In a shared project, changes outside your role or assignments are refused.',
    inputSchema: S.obj({ include_resolved: S.bool('Also list resolved comments') }),
    run: (session, i) => {
      const p = session.project;
      const team = teamOf(p);
      const name = (id: string) => personName(session, id);
      return {
        people: [{ id: HOST_PERSON, name: name(HOST_PERSON), role: 'owner' }, ...team.people.map((x) => ({ id: x.id, name: x.name, role: x.role, ...(x.role === 'custom' ? { perms: x.perms || [] } : {}) }))],
        chapters: p.chapters.map((c) => ({ id: c.id, name: c.name, assignees: (team.tasks.find((t) => t.kind === 'chapter' && t.id === c.id)?.assignees || []).map(name) })),
        scenes: Object.values(p.nodes).filter((n) => hasSceneData(n)).map((n) => {
          const task = team.tasks.find((t) => t.kind === 'node' && t.id === n.id);
          return { node_id: n.id, name: n.name, status: task?.status || 'todo', assignees: assigneesOf(p, n.id).map(name), ...(task?.note ? { note: task.note } : {}) };
        }),
        comments: team.comments.filter((c) => i.include_resolved || !c.resolved).map((c) => ({ id: c.id, on: c.target, author: c.author.name, text: c.text, resolved: !!c.resolved, replies: c.replies.map((r) => `${r.author.name}: ${r.text}`) })),
      };
    },
  },
  {
    name: 'add_comment',
    description: 'Leave a comment for the team on the project, a story node, an element or a dialogue line (give node_id, plus element_id or line_id). Comments are notes for people, not part of the game.',
    inputSchema: S.obj({ text: S.str('The comment'), node_id: S.str('Story node'), element_id: S.str('Element in that scene'), line_id: S.str('Dialogue line in that scene') }, ['text']),
    run: (session, i) => {
      if (i.node_id && !session.project.nodes[i.node_id]) fail(`No node ${i.node_id}`);
      const target = !i.node_id ? { kind: 'project' as const } : i.element_id ? { kind: 'layer' as const, nodeId: i.node_id, id: i.element_id } : i.line_id ? { kind: 'line' as const, nodeId: i.node_id, id: i.line_id } : { kind: 'node' as const, nodeId: i.node_id, id: i.node_id };
      const id = teamAddComment(session, target, String(i.text || ''));
      if (!id || !teamOf(session.project).comments.some((c) => c.id === id)) fail('The comment was not added (empty, or your role cannot comment).');
      return { comment_id: id };
    },
  },
  {
    name: 'set_task',
    description: `Set a scene's task status (${TASK_STATUSES.join(', ')}) and note, or who is assigned to a scene or chapter (assignees: names of team people, or "owner"; only the project owner may change assignments).`,
    inputSchema: S.obj({ node_id: S.str('Scene (story node)'), chapter_id: S.str('Chapter (assignees only)'), status: { type: 'string', enum: TASK_STATUSES }, note: S.str('Task note'), assignees: S.arr(S.str('Name'), 'People to assign (replaces the list)') }),
    run: (session, i) => {
      const id = i.node_id || i.chapter_id || fail('Give node_id or chapter_id.');
      const kind = i.node_id ? 'node' : 'chapter';
      if (kind === 'node' && !session.project.nodes[id]) fail(`No node ${id}`);
      if (kind === 'chapter' && !session.project.chapters.some((c) => c.id === id)) fail(`No chapter ${id}`);
      if (Array.isArray(i.assignees)) {
        const people = teamOf(session.project).people;
        const ids = i.assignees.map((n: string) => (/^(owner|host)$/i.test(n) ? HOST_PERSON : people.find((p) => p.name.toLowerCase() === String(n).toLowerCase())?.id || fail(`No team person "${n}". People: ${people.map((p) => p.name).join(', ') || '(none)'}`)));
        teamSetAssignees(session, id, kind, ids);
      }
      if (i.status && kind === 'node') teamSetStatus(session, id, i.status);
      if (typeof i.note === 'string') teamSetNote(session, id, kind, i.note);
      return 'ok';
    },
  },
  {
    name: 'add_script',
    description: 'Add an interaction script to a scene: a trigger block and the blocks it runs, as JSON ({type, args, body?, else?}). Element arguments take element ids; expression arguments take a value. Check ids with list_blocks.',
    inputSchema: S.obj({
      node_id: S.str('Scene'),
      trigger: S.obj({ type: S.str('Hat block id, e.g. core.whenSceneStarts, core.whenLayerClicked'), args: S.any('Arguments') }, ['type']),
      blocks: S.arr(S.any('{ "type": "core.wait", "args": { "seconds": 1 } }'), 'Blocks in order'),
    }, ['node_id', 'trigger', 'blocks']),
    run: (session, i, label) => {
      const hatDef = session.engine.blocks.get(i.trigger?.type) || fail(`Unknown trigger ${i.trigger?.type}`);
      if (hatDef.shape !== 'hat') fail(`${hatDef.id} is not a trigger (hat) block`);
      const hat = newBlock(hatDef);
      Object.assign(hat.args, i.trigger.args || {});
      const body = buildBlocks(session, i.blocks || []);
      const id = newId('scr');
      session.update(label('add script'), (d) => { const n = sceneNode(d, i.node_id); n.data.scripts.push({ id, hat, body, enabled: true, x: 40 + (n.data.scripts.length % 3) * 360, y: 40 + Math.floor(n.data.scripts.length / 3) * 260 } as any); });
      return { script_id: id };
    },
  },
  {
    name: 'set_variable',
    description: 'Create or change a story variable (number, boolean or string).',
    inputSchema: S.obj({ name: S.str('Variable name'), type: { type: 'string', enum: ['number', 'boolean', 'string'] }, initial: S.any('Starting value'), description: S.str('Notes') }, ['name']),
    run: (session, i, label) => {
      let id = '';
      session.update(label(`variable ${i.name}`), (d) => {
        let v = d.variables.find((x) => x.name === i.name);
        const type = i.type || v?.type || (typeof i.initial === 'boolean' ? 'boolean' : typeof i.initial === 'string' ? 'string' : 'number');
        const initial = i.initial ?? (type === 'number' ? 0 : type === 'boolean' ? false : '');
        if (!v) { v = { id: newId('var'), name: i.name, type, initial, scope: 'game' } as VariableDef; d.variables.push(v); }
        else { v.type = type as any; v.initial = initial; }
        if (i.description) v.description = i.description;
        id = v.id;
      });
      return { variable_id: id };
    },
  },
  {
    name: 'get_manuscript', readOnly: true,
    description: 'Read the manuscript (1.5): the whole story written as a script, one paragraph per block (## scene headings, "Name: line", "* Choice -> Scene", "-> Scene", (asides), // notes). Each block says what it is and whether it is linked to a scene, line or choice and still matches the game ("ok"), differs ("changed") or is not linked ("none").',
    inputSchema: S.obj({ from: S.num('First block index (default 0)'), count: S.num('How many blocks (default 400)') }),
    run: (session, i) => {
      const p = session.project;
      const bs = manuscriptOf(p).blocks;
      const from = Math.max(0, Math.floor(i.from || 0));
      const list = bs.slice(from, from + Math.max(1, Math.min(2000, Math.floor(i.count || 400))));
      return {
        enabled: getPrefs().manuscript,
        stats: manuscriptStats(p),
        total: bs.length,
        blocks: list.map((b, k) => {
          const st = linkState(p, b);
          return { index: from + k, id: b.id, kind: parseBlock(b.text).kind, text: b.text, ...(b.link ? { link: st.state, ...(st.target?.nodeId ? { node_id: st.target.nodeId } : {}), ...(st.state === 'changed' ? { game_text: st.target?.text } : {}) } : {}) };
        }),
      };
    },
  },
  {
    name: 'write_manuscript',
    description: 'Write in the manuscript. action "append" adds text at the end; "insert_after" adds it after block_id; "replace" replaces block_id\'s text (several lines become several blocks); "delete" removes block_id. Text uses the script format: "# Chapter", "## Scene", "Name: line", "Name (portrait): line", narration as plain text, "* Choice -> Scene", "-> Scene" or "-> END", "(stage direction)", "// note". The game does not change until make_scenes_from_manuscript or sync_manuscript.',
    inputSchema: S.obj({ action: { type: 'string', enum: ['append', 'insert_after', 'replace', 'delete'] }, block_id: S.str('Block to insert after, replace or delete'), text: S.str('Text (one paragraph per line)') }, ['action']),
    run: (session, i, label) => {
      const bs = manuscriptOf(session.project).blocks;
      const at = i.block_id ? bs.findIndex((b) => b.id === i.block_id) : -1;
      if (i.action !== 'append' && at < 0) fail(`No block ${i.block_id}`);
      const blocks = i.action === 'delete' ? [] : textToBlocks(String(i.text ?? ''), () => newId('msb'));
      if (i.action !== 'delete' && !blocks.length) fail('Give some text.');
      session.update(label('manuscript'), (d) => {
        const m = (d as any).manuscript || ((d as any).manuscript = { blocks: [] });
        const list = m.blocks;
        if (i.action === 'append') { if (list.length && list[list.length - 1].text.trim()) list.push({ id: newId('msb'), text: '' }); list.push(...blocks); }
        else if (i.action === 'insert_after') list.splice(at + 1, 0, ...blocks);
        else if (i.action === 'replace') { const old = list[at]; list.splice(at, 1, ...blocks); if (old.link && blocks[0]) blocks[0].link = old.link; }
        else list.splice(at, 1);
      });
      return { block_ids: blocks.map((b) => b.id) };
    },
  },
  {
    name: 'make_scenes_from_manuscript',
    description: 'Turn manuscript text into scenes, dialogue lines and choices, linked to the paragraphs they came from. scope "all" makes every scene section not made yet; "section" the scene section containing block_id; "chapter" every section under the chapter heading block_id. Sections already linked are skipped (use sync_manuscript).',
    inputSchema: S.obj({ scope: { type: 'string', enum: ['all', 'section', 'chapter'] }, block_id: S.str('A block of the section, or the chapter heading') }, ['scope']),
    run: (session, i, label) => {
      const bs = manuscriptOf(session.project).blocks;
      const at = i.block_id ? bs.findIndex((b) => b.id === i.block_id) : -1;
      if (i.scope !== 'all' && at < 0) fail(`No block ${i.block_id}`);
      const r = msGenerate(session, i.scope === 'all' ? 'all' : i.scope === 'chapter' ? { chapter: at } : { section: at }, label('scenes from manuscript'));
      return { scenes_made: r.scenes, lines: r.lines, choices: r.choices, skipped_already_made: r.skipped, first_node_id: r.firstNodeId, warnings: r.warnings };
    },
  },
  {
    name: 'sync_manuscript',
    description: 'For a scene heading block that is linked to a scene: "to_game" writes changed paragraphs into the scene and adds paragraphs that are not in it yet; "to_manuscript" writes the scene\'s current lines and choices back into the manuscript. "link_all" (no block_id) links unlinked paragraphs to matching existing scenes and lines.',
    inputSchema: S.obj({ direction: { type: 'string', enum: ['to_game', 'to_manuscript', 'link_all'] }, block_id: S.str('Scene heading block') }, ['direction']),
    run: (session, i) => {
      if (i.direction === 'link_all') return { linked: msAutoLink(session) };
      const bs = manuscriptOf(session.project).blocks;
      const at = bs.findIndex((b) => b.id === i.block_id);
      if (at < 0 || parseBlock(bs[at].text).kind !== 'scene') fail('block_id must be a scene heading (## …).');
      if (!sections(bs).some((s) => s.head === at) || !bs[at].link?.nodeId) fail('That scene heading is not linked to a scene yet (make_scenes_from_manuscript first).');
      return i.direction === 'to_game' ? pushSection(session, at) : pullSection(session, at);
    },
  },
  {
    name: 'test_routes', readOnly: true,
    description: 'Route tester (1.5): play every branch of the story from Start, following choices, conditions and variables, and report scenes no route reaches, choices never offered, condition branches never taken, places where the story stops without an ending, endless loops, and the shortest route to each ending.',
    inputSchema: S.obj({}),
    run: (session) => {
      const p = session.project;
      const r = exploreRoutes(session.engine, p);
      const nm = (id?: string) => (id && p.nodes[id] ? p.nodes[id].name : undefined);
      const choice = (nodeId?: string, id?: string) => { const n = nodeId ? p.nodes[nodeId] : null; const c = n && id && hasSceneData(n) ? choicesOf(n.data as SceneData).find((l) => l.id === id) : null; return c ? String(c.props.text ?? '') : undefined; };
      const route = (steps?: { nodeId: string; choiceId?: string; port?: string }[]) => steps?.filter((s) => p.nodes[s.nodeId] && (p.nodes[s.nodeId].type === 'core.scene' || s.port || p.nodes[s.nodeId].type === 'core.ending')).map((s) => `${nm(s.nodeId)}${s.choiceId ? ` [${choice(s.nodeId, s.choiceId)}]` : s.port ? ` [${s.port}]` : ''}`);
      return {
        complete: r.complete, scenes: r.scenes, choices: r.choices,
        findings: r.findings.map((f) => ({ problem: f.code, severity: f.severity, node_id: f.nodeId, node: nm(f.nodeId), choice: choice(f.nodeId, f.choiceId), port: f.port, example_route: route(f.example) })),
        endings: r.endings.map((e) => ({ node_id: e.nodeId, label: e.label, reached: e.reached, scenes: e.scenes, lines: e.lines, shortest_route: route(e.route) })),
        unknown_variables: r.unknownVars.map((id) => p.variables.find((v) => v.id === id)?.name || id),
      };
    },
  },
  {
    name: 'voice_status', readOnly: true,
    description: 'Voice manager (1.5): every dialogue line with its voice file name, speaker, text, whether it has a recording, and the note for the actor. Lines match recordings whose file name is their file name.',
    inputSchema: S.obj({ character: S.str('Only this character (name)'), missing_only: S.bool('Only lines without a recording') }),
    run: (session, i) => {
      const lines = voiceLines(session.project).filter((l) => (!i.character || l.speaker.toLowerCase() === String(i.character).toLowerCase()) && (!i.missing_only || !l.voiceAssetId));
      return { total: lines.length, recorded: lines.filter((l) => l.voiceAssetId).length, lines: lines.slice(0, 1500).map((l) => ({ file: l.key, fixed: l.keyStored, speaker: l.speaker, text: l.text, node_id: l.nodeId, line_id: l.lineId, recorded: !!l.voiceAssetId, ...(l.note ? { note: l.note } : {}) })) };
    },
  },
  {
    name: 'set_extras',
    description: 'The Extras menu on the title screen (1.5): turn it and its parts on or off (gallery of images tagged "CG", music room of audio tagged "BGM", replay of scenes marked replayable, endings, route map), tag assets, and mark scenes replayable.',
    inputSchema: S.obj({
      enabled: S.bool('Show Extras on the title screen'), gallery: S.bool('Gallery'), music: S.bool('Music room'), replay: S.bool('Scene replay'), endings: S.bool('Endings list'), route_map: S.bool('Route map'),
      locked: { type: 'string', enum: ['mystery', 'hide'] },
      cg_asset_ids: S.arr(S.str('Image asset id'), 'Images to tag "CG"'), bgm_asset_ids: S.arr(S.str('Audio asset id'), 'Audio to tag "BGM"'),
      replay_node_ids: S.arr(S.str('Scene node id'), 'Scenes to mark replayable'),
    }),
    run: (session, i, label) => {
      session.update(label('extras'), (d) => {
        const x = { ...extrasOf(d), ...(d.settings.extras || {}) };
        for (const [k, key] of [['enabled', 'enabled'], ['gallery', 'gallery'], ['music', 'music'], ['replay', 'replay'], ['endings', 'endings'], ['route_map', 'routeMap']] as const) if (typeof i[k] === 'boolean') (x as any)[key] = i[k];
        if (i.locked) x.locked = i.locked;
        d.settings.extras = x;
        const tag = (ids: string[] | undefined, t: string) => { for (const id of ids || []) { const a = d.assets.find((y) => y.id === id); if (a && !a.tags.some((g) => g.toLowerCase() === t.toLowerCase())) a.tags.push(t); } };
        tag(i.cg_asset_ids, 'CG'); tag(i.bgm_asset_ids, 'BGM');
        for (const id of i.replay_node_ids || []) { const n = d.nodes[id]; if (n && n.type === 'core.scene') (n.data as SceneData).replay = true; }
      });
      const p = session.project;
      return { extras: extrasOf(p), gallery: galleryAssets(p).length, music: musicAssets(p).length, replay: replayScenes(p).length, endings: endingNodes(p).length };
    },
  },
  {
    name: 'set_project_settings',
    description: 'Change project settings: title, resolution, text speed (characters per second), auto-advance delay, text box colors and font size.',
    inputSchema: S.obj({
      title: S.str('Game title'), width: S.num('Stage width'), height: S.num('Stage height'), text_speed: S.num('Characters per second (0 = instant)'),
      auto_delay: S.num('Seconds'), textbox: S.obj({ background: S.str('Color'), textColor: S.str('Color'), nameColor: S.str('Color'), fontSize: S.num('px'), position: { type: 'string', enum: ['bottom', 'top', 'center'] } }),
    }),
    run: (session, i, label) => {
      session.update(label('project settings'), (d) => {
        const s = d.settings;
        if (i.title) s.title = i.title;
        if (i.width) s.resolution.width = Math.round(i.width);
        if (i.height) s.resolution.height = Math.round(i.height);
        if (typeof i.text_speed === 'number') s.textSpeed = i.text_speed;
        if (typeof i.auto_delay === 'number') s.autoAdvanceDelay = i.auto_delay;
        if (i.textbox) for (const [k, v] of Object.entries(i.textbox)) if (k in s.textbox) (s.textbox as any)[k] = v;
      });
      return 'ok';
    },
  },
  {
    name: 'open_in_editor', readOnly: true,
    description: 'Show a node to the user: opens a scene in the scene editor (optionally selecting an element), or the story graph.',
    inputSchema: S.obj({ node_id: S.str('Node to open (omit for the story graph)'), element_id: S.str('Element to select') }),
    run: (session, i) => {
      if (!i.node_id) { session.setUI({ active: 0 }); return 'ok'; }
      const n = nodeOf(session.project, i.node_id);
      session.openNode(n.id);
      if (i.element_id && hasSceneData(n)) session.setSceneUI(n.id, { selectedLayers: [layerOf(n.data as SceneData, i.element_id).id] });
      return 'ok';
    },
  },
];

/** The tools as MCP tool definitions (what the model sees). */
export function mcpTools(readOnly = false): McpTool[] {
  return TOOLS.filter((t) => !readOnly || t.readOnly).map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
}

export const TOOL_NAMES = TOOLS.map((t) => ({ name: t.name, readOnly: !!t.readOnly }));

/** Run one tool call; errors come back as text so the model can correct itself. */
export async function runTool(session: ProjectSession, name: string, input: any, labelPrefix: string, readOnly = false): Promise<ToolResult> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { text: `Unknown tool ${name}`, isError: true };
  if (readOnly && !tool.readOnly) return { text: 'The user set the assistant to read-only: describe the change instead of making it.', isError: true };
  try {
    let out = await tool.run(session, input || {}, (s) => `${labelPrefix}${s}`);
    let images: ToolResult['images'];
    if (out instanceof WithImages) { images = out.images; out = out.value; }
    const text = typeof out === 'string' ? out : JSON.stringify(out);
    return { text: text.length > 60000 ? `${text.slice(0, 60000)}…(truncated)` : text, ...(images ? { images } : {}) };
  } catch (e: any) {
    return { text: e instanceof ToolError ? e.message : `Error: ${e?.message || e}`, isError: true };
  }
}

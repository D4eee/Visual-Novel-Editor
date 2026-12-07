/**
 * Editor tools for the AI assistant.
 *
 * Each tool is described the way the Model Context Protocol (MCP) describes tools — a `name`,
 * a `description` and a JSON Schema `inputSchema` — and runs against the open project through
 * the same undoable updates as the editor's own buttons. Every change is one undo step labelled
 * "AI · …", so the user can step back through what the assistant did.
 */
import type { Block, Layer, MediaEdit, Project, SceneData, StoryNode, VariableDef, EffectGraph, TransitionRef } from '@vne/core';
import { VALUE_NODE_MIGRATION, migrateValueNodes, TRANSITION_PRESETS, ensureTransitionPreset, insertTransitionNode, GLOBAL_NODE_ID } from '@vne/core';
import {
  newId, createNode, createChapter, createLayer, createDialogueLine, createAnimation, nodePorts, connect, deleteNodes, hasSceneData,
  DIALOGUE_LAYER, CHOICE_LAYER, CHOICE_STYLE, choiceLayers, sceneLines, nextSceneNumber, syncSceneChoiceEdges, startNode,
} from '@vne/core';
import { normalizeTrack, clipLength, editLength, emptyEdit, VIDEO_TRACK } from '@vne/runtime';
import { clipItem, withLinked, splitClip, splitAll, deleteClips, setSpeed, crossfade } from '../scene/sequenceOps';
import type { SourceLength } from '../scene/sequenceOps';
import { findBlock } from '../scene/VideoEditor';
import type { ProjectSession } from '../state/session';
import { newBlock, projectTags } from '../script/BlockEditor';
import { ANIM_PRESETS, STYLE_PRESETS, CAMERA_PRESETS, applyAnimPreset, applyStyle } from '../scene/ElementTabs';
import { activeCameraId, layerDepth } from '../scene/CameraInspector';
import { CAMERA_PROPS } from '@vne/runtime';
import { EFFECT_PRESETS, POST_PRESETS } from '../effects/presets';
import { tidyNodeGraph } from '../graph/layout';
import { importLottieText } from '../lottie/importLottie';
import { setParent, unlinkDeleted, addLayer, setLayerProps } from '../scene/sceneOps';
import { applyScript } from '../story/ImportScript';
import { TEXTBOX_KINDS } from '../scene/textboxKinds';
import { GEO_PRESETS, BONE_LAYER, bonesOf, boneMatrices } from '@vne/runtime';
import { teamOf, assigneesOf, TASK_STATUSES, HOST_PERSON } from '@vne/core';
import { addComment as teamAddComment, setStatus as teamSetStatus, setNote as teamSetNote, setAssignees as teamSetAssignees, personName } from '../team/teamOps';
import { sceneImage } from './snapshot';
import { resolveRefs, stageUnit } from './context';
import { addGeneratedImage, errorText, generateImages, useAsBackground } from '../assets/ImageGen';
import { parseScript, manuscriptOf, parseBlock, linkState, manuscriptStats, textToBlocks, sections, exploreRoutes, voiceLines, extrasOf, galleryAssets, musicAssets, replayScenes, endingNodes, choiceLayers as choicesOf } from '@vne/core';
import { generate as msGenerate, pushSection, pullSection, autoLink as msAutoLink } from '../manuscript/msOps';
import { getPrefs } from '../state/prefs';
import { UI_PRESETS, UI_SCREEN_KINDS, UI_ACTIONS, uiOf, themeOf, customScreen, elementTypesFor, defaultProps, buildPreset, presetScreen, codexOf, achievementsOf, steamApiName, mixerOf, BUILTIN_FX } from '@vne/core';
import { runtimeStrings } from '@vne/runtime';
import { sizeReport, compressOf } from '../export/compress';

/** An MCP tool definition. */
export interface McpTool { name: string; description: string; inputSchema: Record<string, any>; readOnly?: boolean }

export interface ToolResult { text: string; isError?: boolean; images?: { mediaType: string; data: string }[] }

/** A tool answer with pictures (for vision models). */
class WithImages { constructor(readonly value: string | object, readonly images: { mediaType: string; data: string }[]) {} }

type Run = (session: ProjectSession, input: any, label: (s: string) => string, ctx: { readOnly: boolean; prefix: string }) => string | object | Promise<string | object>;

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
function assetOf(p: Project, id: string) {
  const a = p.assets.find((x) => x.id === id) || p.assets.find((x) => x.name.toLowerCase() === String(id || '').toLowerCase());
  return a || fail(`No asset "${id}". Use get_project_overview to see asset ids.`);
}
/** A "play" block of a page's scripts: by id, or the first one that plays an element. */
function findPlayBlock(p: Project, nodeId: string, blockId?: string, elementId?: string): { block: any } {
  const n = sceneNode(p, nodeId);
  if (blockId) {
    const b = findBlock(n.data.scripts, blockId) || fail(`No block "${blockId}" on this page`);
    if (b.type !== 'core.playMedia') fail('That block does not play a video (core.playMedia)');
    return { block: b };
  }
  if (!elementId) fail('Give block_id or element_id');
  const all: any[] = [];
  const walk = (list: any[] | undefined) => { for (const b of list || []) { if (b.type === 'core.playMedia') all.push(b); walk(b.body); walk(b.else); } };
  for (const st of n.data.scripts) walk(st.body);
  const hit = all.find((b) => b.args.layer === elementId) || fail(`No "play" block for element "${elementId}" on this page (use create: true to add one)`);
  return { block: hit };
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

/** 2.3.2: "50%" / "10vw" / "5vh" for positions and sizes (see stageUnit). */
export function stageUnits(session: ProjectSession, key: string, v: any): any {
  const { width: W, height: H } = session.project.settings.resolution;
  return stageUnit(key, v, W, H);
}

/** Validate a property patch against the element type; returns the clean patch. */
function cleanProps(session: ProjectSession, type: string, props: Record<string, any>): Record<string, any> {
  const defs = session.engine.layerProps(type);
  const out: Record<string, any> = {};
  for (const [k, v0] of Object.entries(props || {})) {
    const d = defs.find((x) => x.key === k);
    if (!d && !k.startsWith('fx.') && !k.startsWith('param.')) fail(`Element type ${type} has no property "${k}". Properties: ${defs.map((x) => x.key).join(', ')}`);
    const v = d?.type === 'number' ? stageUnits(session, k, v0) : v0;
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
            next: p.edges.filter((e) => e.from.node === n.id).map((e) => ({ edge_id: e.id, port: e.from.port, to: e.to.node, ...(e.transition ? { transition: e.transition.type === 'graph' ? `graph:${e.transition.graphId}` : e.transition.type } : {}) })),
          })),
        })),
        characters: p.characters.map((c) => ({ id: c.id, name: c.name, color: c.color })),
        variables: p.variables.map((v) => ({ id: v.id, name: v.name, type: v.type, initial: v.initial })),
        items: (p.items || []).map((i: any) => i.name),
        codex: codexOf(p).entries.map((e) => ({ id: e.id, name: e.name })),
        achievements: achievementsOf(p).map((x) => ({ id: x.id, name: x.name })),
        designed_screens: UI_SCREEN_KINDS.filter((k) => customScreen(p, k)),
        transition_graphs: (p.transitionGraphs || []).map((g) => ({ id: g.id, name: g.name })),
        default_transition: p.settings.defaultTransition,
        tags: projectTags(p),
        // 2.3.2: up to 400 assets (was 80); assets_total says how many there are.
        assets: p.assets.slice(0, 400).map((a: any) => ({ id: a.id, name: a.name, kind: a.kind })),
        assets_total: p.assets.length,
        open: tab?.kind === 'node' ? tab.nodeId : tab?.kind === 'custom' && tab.id === 'ui' ? 'system screens' : 'story graph',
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
    description: 'Add an element (layer) to a scene: text, image, shape, button, character sprite, free dialogue box, audio… props uses the type\'s property keys (see list_element_types). Position x/y is the anchor point in stage pixels, or a share of the stage like "50%" (x / width of the width, y / height of the height). core.dialogue is the page\'s dialogue box: its props x / y are offsets from where the text box style places it, plus scaleX / scaleY / rotation / opacity / anchorX / anchorY. Returns the element id.',
    inputSchema: S.obj({ node_id: S.str('Scene'), type: S.str('Element type, e.g. core.text, core.shape, core.image, core.freeDialogue'), name: S.str('Element name'), props: S.any('Property values, e.g. {"text":"Hello","x":640,"y":120,"fontSize":48}') }, ['node_id', 'type']),
    run: (session, i, label) => {
      const def = session.engine.layerTypes.get(i.type) || fail(`Unknown element type ${i.type}. Use list_element_types.`);
      if (i.type === CHOICE_LAYER) fail('Use add_choice for choices.');
      let id = '';
      session.update(label(`add ${i.name || session.i18n.t(def.label)}`), (d) => {
        const n = sceneNode(d, i.node_id);
        if (i.type === DIALOGUE_LAYER) {
          // 2.3.2: the dialogue box's transform (offsets, scale, rotation, opacity) can be set here too.
          const dl = ensureDialogue(session, d, n.data);
          const { lines: _lines, ...rest } = i.props || {};
          Object.assign(dl.props, cleanProps(session, DIALOGUE_LAYER, rest));
          id = dl.id;
          return;
        }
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
      node_id: S.str('Scene'), element_id: S.str('Element'), prop: S.str('Animatable property, e.g. x, y, opacity, scaleX, rotation (x / y values may be "50%" of the stage)'),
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
          const v = pdef?.type === 'number' ? Number(stageUnits(session, i.prop, k.value)) : k.value;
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
        session.update(label(`effect ${e.id}`), (d) => { const x = sceneNode(d, n.id).data.layers.find((y) => y.id === l.id); if (x) { const g = e.make(); tidyNodeGraph(session.engine, g); x.effect = { kind: 'inline', graph: g }; } });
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
    description: `Give an element geometry nodes (math that moves, copies and bends it every frame). Either a starting point preset (${GEO_PRESETS.map((p) => p.id).join(', ')}: float = bob and sway, ring = pulsing circle of copies, gridWave = grid of copies with a wave, jelly = squash and wobble, flag = waving bend, swirl = twisting) or a full graph { nodes: [{ id, type, x, y, values }], edges: [{ from: { node, port }, to: { node, port } }] } using geo.* node types and the shared value nodes val.* (time, number, random, math, mapRange, mix, curve, wave, noise, spring, variable, layerProp, drive…; also used by effect graphs). Outputs: geo.output takes geometry / deform; geo.move, geo.bone, val.drive drive properties. graph.group / graph.reroute / graph.frame are allowed. remove: true deletes them.`,
    inputSchema: S.obj({ node_id: S.str('Scene'), element_id: S.str('Element'), preset: { type: 'string', enum: GEO_PRESETS.map((p) => p.id) }, graph: S.any('A geometry graph'), remove: S.bool('Remove the geometry nodes') }, ['node_id', 'element_id']),
    run: (session, i, label) => {
      let graph: any = null;
      if (!i.remove) {
        if (i.preset) graph = (GEO_PRESETS.find((p) => p.id === i.preset) || fail(`No preset ${i.preset}`)).make();
        else if (i.graph && Array.isArray(i.graph.nodes)) {
          const nodes = i.graph.nodes.map((x: any, k: number) => {
            if (String(x?.type || '').startsWith('graph.')) return { id: String(x.id || `gn${k + 1}`), type: String(x.type), x: Number(x.x) || k * 260, y: Number(x.y) || 0, values: x.values || {} };
            const type = VALUE_NODE_MIGRATION[x?.type]?.to || x?.type;
            const def = session.engine.geoNodes.get(type) || fail(`Unknown geometry node "${x?.type}". Types: ${session.engine.geoNodes.list().filter((d) => !d.hidden).map((d) => d.id).join(', ')}`);
            return { id: String(x.id || `gn${k + 1}`), type: x.type === type ? def.id : x.type, x: Number(x.x) || k * 260, y: Number(x.y) || 0, values: x.values || {} };
          });
          const has = new Set(nodes.map((x: any) => x.id));
          const edges = (i.graph.edges || []).map((e: any, k: number) => {
            if (!has.has(e?.from?.node) || !has.has(e?.to?.node)) fail('An edge points at a node that is not in the graph.');
            return { id: String(e.id || `ge${k + 1}`), from: { node: e.from.node, port: String(e.from.port) }, to: { node: e.to.node, port: String(e.to.port) } };
          });
          graph = { nodes, edges };
        } else fail('Give a preset, a graph, or remove: true.');
        migrateValueNodes(graph);
      }
      session.update(label(i.remove ? 'remove geometry nodes' : 'geometry nodes'), (d) => {
        const l = layerOf(sceneNode(d, i.node_id).data, i.element_id);
        if (graph) l.geometry = graph; else delete l.geometry;
      });
      return 'ok';
    },
  },
  {
    name: 'list_effect_nodes', readOnly: true,
    description: 'Node types for effect graphs (element effects, screen effects, transition graphs): id, category, which graphs they fit (effect / post / transition), inputs and outputs with types. Shared value nodes (val.*) are also used by geometry nodes.',
    inputSchema: S.obj({ kind: { type: 'string', enum: ['effect', 'post', 'transition'] } }),
    run: (session, i) => session.engine.effectNodes.list().filter((d) => !d.hidden && (!i.kind || !d.kinds || d.kinds.includes(i.kind))).map((d) => ({
      id: d.id, category: d.category, label: session.i18n.t(d.label), kinds: d.kinds || ['effect', 'post', 'transition'],
      inputs: d.inputs.map((p) => `${p.id}:${p.type}${p.inlineOnly ? ' (value)' : ''}`), outputs: d.outputs.map((p) => `${p.id}:${p.type}`),
    })),
  },
  {
    name: 'set_effect_graph',
    description: `Set a node graph: target "element" (an element's effect; input fx.input = the element), "screen" (the screen effect of a page, or of every page with node_id "global"; fx.input = the whole frame) or "transition" (a transition graph: tr.from, tr.to, tr.progress feed it; returns graph_id; use set_transition to use it). Give a preset (element: ${EFFECT_PRESETS.filter((p) => p.id !== 'empty').map((p) => p.id).join(', ')}; screen: ${POST_PRESETS.map((p) => p.id).join(', ')}; transition: ${TRANSITION_PRESETS.map((p) => p.id).join(', ')}) or a graph { nodes: [{ id, type, x, y, values }], edges: [{ from: { node, port }, to: { node, port } }] }. Every graph ends in fx.output. Node types: list_effect_nodes. remove: true removes an element or screen effect, or deletes a transition graph.`,
    inputSchema: S.obj({
      target: { type: 'string', enum: ['element', 'screen', 'transition'] }, node_id: S.str('Scene (element / screen) or "global"'), element_id: S.str('Element (target element)'),
      graph_id: S.str('Transition graph to replace (default: a new one)'), name: S.str('Name'), preset: S.str('Preset id'), graph: S.any('A graph'), remove: S.bool('Remove'),
    }, ['target']),
    run: (session, i, label) => {
      const kind = i.target === 'screen' ? 'post' : i.target === 'transition' ? 'transition' : 'effect';
      const build = (): EffectGraph => {
        if (i.preset) {
          const list: { id: string; make: () => EffectGraph }[] = kind === 'post' ? POST_PRESETS : kind === 'transition' ? TRANSITION_PRESETS : EFFECT_PRESETS;
          const preset = list.find((p) => p.id === i.preset) || fail(`No ${i.target} preset "${i.preset}". Presets: ${list.map((p) => p.id).join(', ')}`);
          const g = preset.make();
          if ((preset as any).label) g.name = session.i18n.t((preset as any).label); // in the editor's language
          migrateValueNodes(g);
          tidyNodeGraph(session.engine, g);
          return g;
        }
        if (!i.graph || !Array.isArray(i.graph.nodes)) fail('Give a preset, a graph, or remove: true.');
        const nodes = i.graph.nodes.map((x: any, k: number) => {
          const type = String(x?.type || '');
          if (!type.startsWith('graph.')) {
            const def = session.engine.effectNodes.get(VALUE_NODE_MIGRATION[type]?.to || type) || fail(`Unknown effect node "${type}". See list_effect_nodes.`);
            if (def.kinds && !def.kinds.includes(kind as any)) fail(`${type} does not fit a ${i.target} graph`);
          }
          return { id: String(x.id || `n${k + 1}`), type, x: Number(x.x) || k * 260, y: Number(x.y) || 0, values: x.values || {} };
        });
        const has = new Set(nodes.map((x: any) => x.id));
        const edges = (i.graph.edges || []).map((e: any, k: number) => {
          if (!has.has(e?.from?.node) || !has.has(e?.to?.node)) fail('An edge points at a node that is not in the graph.');
          return { id: String(e.id || `e${k + 1}`), from: { node: e.from.node, port: String(e.from.port) }, to: { node: e.to.node, port: String(e.to.port) } };
        });
        const g: EffectGraph = { id: newId('fxg'), name: i.name || 'Graph', kind: kind as any, nodes, edges, params: Array.isArray(i.graph.params) ? i.graph.params : [] };
        migrateValueNodes(g);
        tidyNodeGraph(session.engine, g); // stored positions do not know how tall nodes are
        return g;
      };
      if (i.target === 'transition') {
        if (i.remove) {
          const gid = i.graph_id || fail('graph_id is needed to delete a transition graph');
          session.update(label('delete transition graph'), (d) => {
            d.transitionGraphs = (d.transitionGraphs || []).filter((g) => g.id !== gid);
            for (const n of Object.values(d.nodes)) if (hasSceneData(n) && (n.data as SceneData).transition?.graphId === gid) (n.data as SceneData).transition = null;
            for (const e of d.edges) if (e.transition?.graphId === gid) delete e.transition;
          });
          return 'ok';
        }
        const g = build();
        let id = i.graph_id || g.id;
        session.update(label(`transition graph ${i.name || g.name}`), (d) => {
          const list = (d.transitionGraphs ||= []);
          const old = list.find((x) => x.id === i.graph_id);
          const next = { ...g, id, kind: 'transition' as const, name: i.name || old?.name || g.name };
          if (old) Object.assign(old, next); else { if (i.graph_id) fail(`No transition graph ${i.graph_id}`); list.push(next); }
        });
        return { graph_id: id };
      }
      const n = sceneNode(session.project, i.node_id);
      if (i.target === 'screen') {
        const g = i.remove ? null : build();
        session.update(label(i.remove ? 'remove screen effect' : 'screen effect'), (d) => { const s = sceneNode(d, n.id).data; s.post = g ? { kind: 'inline', graph: g } : null; });
        return 'ok';
      }
      const l = layerOf(n.data, i.element_id);
      const g = i.remove ? null : build();
      session.update(label(i.remove ? 'remove effect' : 'effect'), (d) => { const x = layerOf(sceneNode(d, n.id).data, l.id); x.effect = g ? { kind: 'inline', graph: g } : null; });
      return 'ok';
    },
  },
  {
    name: 'set_transition',
    description: `Choose a transition for a page's entrance (target "page"), a story connection (target "connection": edge_id, or from_node_id + to_node_id), a transition node in the story graph (target "node": node_id) or the project default ("default"). With target "connection" and as_node: true, a transition node is put on the connection (A → transition → B; returns node_id); the user double-clicks it to edit its graph. type: a built-in transition (${''}fade, dissolve, slide, wipe, zoom, blinds, none), or "graph" with graph_id (see set_effect_graph) or preset (a ready-made transition graph, added to the project once: ${TRANSITION_PRESETS.map((p) => p.id).join(', ')}). clear: true removes a page's or connection's own transition.`,
    inputSchema: S.obj({
      target: { type: 'string', enum: ['page', 'connection', 'node', 'default'] }, as_node: S.bool('Connection: insert a transition node'), node_id: S.str('Page (target page)'), edge_id: S.str('Connection'), from_node_id: S.str('Connection start'), to_node_id: S.str('Connection end'),
      type: S.str('Built-in transition id or "graph"'), graph_id: S.str('Transition graph'), preset: S.str('Ready-made transition graph'), duration: S.num('Seconds (default 0.8)'), params: S.any('Built-in transition settings'), clear: S.bool('Remove'),
    }, ['target']),
    run: (session, i, label) => {
      const make = (d: Project): TransitionRef | null => {
        if (i.clear) return null;
        const duration = Number(i.duration ?? 0.8);
        if (i.preset) { const had = (d.transitionGraphs || []).length; const g = ensureTransitionPreset(d, i.preset) || fail(`No ready-made transition "${i.preset}"`); if ((d.transitionGraphs || []).length > had) { tidyNodeGraph(session.engine, g); const pr = TRANSITION_PRESETS.find((x) => x.id === i.preset); if (pr) g.name = session.i18n.t(pr.label); } return { type: 'graph', graphId: g.id, duration }; }
        if (i.type === 'graph' || i.graph_id) { const gid = i.graph_id || fail('graph_id is needed'); if (!(d.transitionGraphs || []).some((g) => g.id === gid)) fail(`No transition graph ${gid}`); return { type: 'graph', graphId: gid, duration }; }
        const def = session.engine.transitions.get(i.type) || fail(`Unknown transition "${i.type}". Built in: ${session.engine.transitions.list().map((x) => x.id).join(', ')}`);
        return { type: def.id, duration, params: i.params || {} };
      };
      let where = '';
      session.update(label('transition'), (d) => {
        if (i.target === 'default') { const r = make(d) || fail('The project default cannot be cleared'); d.settings.defaultTransition = r; where = 'default'; return; }
        if (i.target === 'page') { const n = sceneNode(d, i.node_id); n.data.transition = make(d); where = n.id; return; }
        if (i.target === 'node') {
          const n = d.nodes[i.node_id];
          if (!n || n.type !== 'core.transition') fail(`${i.node_id} is not a transition node`);
          (n!.data as any).transition = make(d); where = n!.id; return;
        }
        const e = i.edge_id ? d.edges.find((x) => x.id === i.edge_id) : d.edges.find((x) => x.from.node === i.from_node_id && x.to.node === i.to_node_id);
        if (!e) fail('No such connection');
        if (i.as_node) {
          const k = Object.values(d.nodes).filter((x) => x.type === 'core.transition').length + 1;
          const keep = !i.type && !i.preset && !i.graph_id && !i.clear; // no transition given: the node keeps its own new graph
          const n = insertTransitionNode(session.engine, d, e!.id, `${session.i18n.t('node.transition')} ${k}`, keep ? undefined : make(d)) || fail('Could not insert the node');
          const tr = (n.data as any).transition;
          const g = keep && tr?.type === 'graph' ? (d.transitionGraphs || []).find((x) => x.id === tr.graphId) : null;
          if (g) tidyNodeGraph(session.engine, g);
          where = n.id; return;
        }
        const r = make(d);
        if (r) e!.transition = r; else delete e!.transition;
        where = e!.id;
      });
      return i.as_node ? { ok: true, node_id: where } : { ok: true, target: where };
    },
  },
  {
    name: 'set_tags',
    description: 'Set the tags of an element (e.g. ["door"]). Global scripts react to every element with a tag on any page: element argument "#tag:door".',
    inputSchema: S.obj({ node_id: S.str('Scene'), element_id: S.str('Element'), tags: S.arr(S.str('Tag'), 'Tags (empty: none)') }, ['node_id', 'element_id', 'tags']),
    run: (session, i, label) => {
      const tags = [...new Set((i.tags || []).map((x: any) => String(x).trim().replace(/^#/, '')).filter(Boolean))] as string[];
      session.update(label('tags'), (d) => { const l = layerOf(sceneNode(d, i.node_id).data, i.element_id); if (tags.length) l.tags = tags; else delete l.tags; });
      return { tags };
    },
  },
  {
    name: 'set_camera',
    description: `Cameras (2.2): film a page in 3D. Add a camera (add: true, returns camera_id) or change one (camera_id; default: the page's current camera). props: x, y (the page point it looks at), z (camera depth; −1778 frames a 1280-wide page at 50 mm), rotationX (tilt), rotationY (pan), rotation (roll), focalLength (mm), focusZ (the depth in focus), aperture (f-number), dof, dofScale, blades (0 or 5–9), exposureMode ("auto" | "manual"), shutter (1/s), iso, exposureComp (EV), isoNoise, motionBlur, whiteBalance (K), tint, contrast, saturation, lut (a .cube asset id), lutAmount, distortion, chromatic, vignette, vignetteSoftness. make_active: true makes it the camera used (the topmost visible camera films the page). focus_on: an element id to focus on. preset: a camera move written as keyframes at preset_start seconds (${CAMERA_PRESETS.map((p) => p.id).join(', ')}). Elements become 3D with set_element_3d. remove: true deletes the camera.`,
    inputSchema: S.obj({
      node_id: S.str('Page'), camera_id: S.str('Camera element (default: the current camera)'), add: S.bool('Add a new camera'), name: S.str('Name of a new camera'),
      props: S.any('Camera properties'), make_active: S.bool('Make it the camera in use'), focus_on: S.str('Element to focus on'),
      preset: { type: 'string', enum: CAMERA_PRESETS.map((p) => p.id) }, preset_start: S.num('Preset start (s, default 0)'), remove: S.bool('Delete the camera'),
    }, ['node_id']),
    run: (session, i, label) => {
      const n = sceneNode(session.project, i.node_id);
      let camId: string | null = i.camera_id || null;
      if (i.add) {
        const k = n.data.layers.filter((l: Layer) => l.type === 'core.camera').length + 1;
        camId = addLayer(session, n.id, 'core.camera', {}, i.name || `Camera ${k}`);
        if (!camId) fail('Could not add a camera');
      }
      if (!camId) camId = activeCameraId(sceneNode(session.project, i.node_id).data) || fail('This page has no camera: use add: true');
      const cam = layerOf(sceneNode(session.project, i.node_id).data, camId!);
      if (cam.type !== 'core.camera') fail(`${camId} is not a camera`);
      if (i.remove) { session.update(label('delete camera'), (d) => { const sd = sceneNode(d, i.node_id).data; sd.layers = sd.layers.filter((l: Layer) => l.id !== camId); }); return 'ok'; }
      const allowed = new Set(CAMERA_PROPS.map((p) => p.key));
      const patch: Record<string, any> = {};
      for (const [k, v] of Object.entries(i.props || {})) { if (!allowed.has(k)) fail(`Unknown camera property "${k}". Known: ${[...allowed].join(', ')}`); patch[k] = v; }
      if (i.focus_on) { const t = layerOf(sceneNode(session.project, i.node_id).data, i.focus_on); patch.focusZ = layerDepth(sceneNode(session.project, i.node_id).data, t); }
      if (Object.keys(patch).length) setLayerProps(session, n.id, camId!, patch, { label: label('camera') });
      if (i.make_active) session.update(label('camera in use'), (d) => {
        const sd = sceneNode(d, i.node_id).data; const at = sd.layers.findIndex((l: Layer) => l.id === camId);
        const [l] = sd.layers.splice(at, 1); l.visible = true; sd.layers.push(l);
      });
      if (i.preset) {
        const p = CAMERA_PRESETS.find((x) => x.id === i.preset) || fail(`Unknown camera move ${i.preset}`);
        applyAnimPreset(session, n.id, camId!, p, p.duration || 2, label(`camera move ${p.id}`), Number(i.preset_start) || 0);
      }
      const sd = sceneNode(session.project, i.node_id).data;
      return { camera_id: camId, active: activeCameraId(sd) === camId, props: layerOf(sd, camId!).props };
    },
  },
  {
    name: 'set_element_3d',
    description: 'Make an element a 3D layer (2.2) and place it: z (depth; larger = farther; the page is 0), rotation_x and rotation_y (degrees). three_d: false makes it flat again. space: "world" (filmed by the camera), "screen" (stays fixed on the screen above the camera picture), or "" for the element type\'s default (text boxes, buttons, choices stay on the screen).',
    inputSchema: S.obj({ node_id: S.str('Page'), element_id: S.str('Element (top level)'), three_d: S.bool('3D layer'), z: S.num('Depth'), rotation_x: S.num('Turn around X (°)'), rotation_y: S.num('Turn around Y (°)'), space: { type: 'string', enum: ['', 'world', 'screen'] } }, ['node_id', 'element_id']),
    run: (session, i, label) => {
      const sd = sceneNode(session.project, i.node_id).data;
      const l0 = layerOf(sd, i.element_id);
      if (l0.parentId) fail('Only top-level elements (not inside a group) can be 3D layers');
      session.update(label('3D layer'), (d) => {
        const l = layerOf(sceneNode(d, i.node_id).data, i.element_id);
        const on = i.three_d ?? (i.z !== undefined || i.rotation_x !== undefined || i.rotation_y !== undefined ? true : l.threeD);
        if (on) l.threeD = true; else delete l.threeD;
        if (i.z !== undefined) l.props.z = Number(i.z) || 0;
        if (i.rotation_x !== undefined) l.props.rotationX = Number(i.rotation_x) || 0;
        if (i.rotation_y !== undefined) l.props.rotationY = Number(i.rotation_y) || 0;
        if (i.space !== undefined) { if (i.space) l.space = i.space; else delete l.space; }
      });
      const l = layerOf(sceneNode(session.project, i.node_id).data, i.element_id);
      return { three_d: !!l.threeD, z: l.props.z ?? 0, rotation_x: l.props.rotationX ?? 0, rotation_y: l.props.rotationY ?? 0, space: l.space || '' };
    },
  },
  {
    name: 'get_video_edit', readOnly: true,
    description: 'The cut of a "play [video]" block (2.3.1): video clips on track V1 (each from any video file) and sound clips on audio tracks, with start, trim, length, speed, volume, fades. Find the block by block_id, or by element_id (the first "play" block of that video element on the page). Times are seconds. A play block without an edit plays the element\'s whole file.',
    inputSchema: S.obj({ node_id: S.str('Page whose scripts hold the block ("global" for global scripts)'), block_id: S.str('The core.playMedia block'), element_id: S.str('Or: a video element — its first play block') }, ['node_id']),
    run: (session, i) => {
      const { block } = findPlayBlock(session.project, i.node_id, i.block_id, i.element_id);
      const e: MediaEdit = block.args.edit && typeof block.args.edit === 'object' ? (block.args.edit as any) : emptyEdit();
      const len = (id: string) => { const d = Number(session.project.assets.find((a) => a.id === id)?.meta.duration); return d > 0 ? d : undefined; };
      const info = (c: any) => ({ clip_id: c.id, asset_id: c.assetId, start: c.start, end: round(c.start + clipLength(c, len(c.assetId))), trim_in: c.trimIn, ...(c.speed ? { speed: c.speed } : {}), ...(c.gain != null ? { gain: c.gain } : {}), ...(c.fadeIn ? { fade_in: c.fadeIn } : {}), ...(c.fadeOut ? { fade_out: c.fadeOut } : {}), ...(c.enabled === false ? { enabled: false } : {}), ...(c.linkId ? { link: c.linkId } : {}) });
      return { block_id: block.id, element_id: block.args.layer, length: round(editLength(e, len)), video_track: { ...(e.videoTrack || {}), clips: (e.video || []).map(info) }, audio_tracks: (e.audioTracks || []).map((tr) => ({ ...tr, clips: (e.audio || []).filter((x) => x.trackId === tr.id).map(info) })), markers: e.markers || [] };
    },
  },
  {
    name: 'edit_video',
    description: 'Edit the cut of a "play [video]" block like a video editor (2.3.1). Find the block by block_id, or by element_id (its first play block on the page; with create: true a script "when the page starts → play [element]" is added when there is none). ops run in order, each {op, …}: add_video {asset_id, start? (default: after the last video clip), trim_in?, duration?} → clip_id; add_audio_track {name?, bus? (bgm|sfx|voice|ambient)} → track_id; set_audio_track {track_id, name?, bus?, volume? (0–2), mute?, solo?, lock?}; delete_audio_track {track_id}; set_video_track {mute?, lock?, volume?}; add_sound {asset_id, start, track_id? (default: the first unlocked audio track, or a new one), trim_in?, duration?} → clip_id; set_clip {clip_id, start?, trim_in?, duration?, speed?, gain? (0–2), fade_in?, fade_out?, enabled?, track_id? (sounds)}; delete_clip {clip_id, ripple?}; cut {time, clip_id? (default: every clip under time)}; crossfade {from_clip, to_clip, seconds}; link {clip_ids}; unlink {clip_id}; clear {}. Other elements are animated with their own blocks and keyframes, not here.',
    inputSchema: S.obj({ node_id: S.str('Page whose scripts hold the block ("global" for global scripts)'), block_id: S.str('The core.playMedia block'), element_id: S.str('Or: a video element'), create: S.bool('Add a "when the page starts → play" script if the element has no play block'), ops: S.arr(S.any('{ "op": "add_video", "asset_id": "…" }'), 'Edits in order') }, ['node_id', 'ops']),
    run: (session, i, label) => {
      let found = (() => { try { return findPlayBlock(session.project, i.node_id, i.block_id, i.element_id); } catch (err) { if (!i.create || !i.element_id) throw err; return null; } })();
      if (!found) {
        const sid = newId('stk'), bid = newId('blk');
        session.update(label('add play script'), (d) => { sceneNode(d, i.node_id).data.scripts.push({ id: sid, x: 40, y: 40, enabled: true, hat: { id: newId('blk'), type: 'core.whenSceneStarts', args: {} }, body: [{ id: bid, type: 'core.playMedia', args: { layer: i.element_id, edit: null } }] }); });
        found = findPlayBlock(session.project, i.node_id, bid);
      }
      const blockId = found.block.id;
      const results: any[] = [];
      for (const op of Array.isArray(i.ops) ? i.ops : fail('ops must be a list')) {
        let out: any = 'ok';
        session.update(label(`video edit: ${op?.op}`), (d) => {
          const b = findBlock(sceneNode(d, i.node_id).data.scripts, blockId)!;
          const prev: MediaEdit = b.args.edit && typeof b.args.edit === 'object' ? JSON.parse(JSON.stringify(b.args.edit)) : emptyEdit();
          const c: any = { id: 'edit', media: (prev.video || []).map((v) => ({ ...v, layerId: VIDEO_TRACK })), audio: prev.audio || [], audioTracks: prev.audioTracks || [], tracks: [], markers: prev.markers || [] };
          const lenOf = (id: string) => { const x = Number(d.assets.find((a: any) => a.id === id)?.meta.duration); return x > 0 ? x : undefined; };
          const srcLen: SourceLength = (_k, x: any) => lenOf(x.assetId);
          const ref = (id: string) => (c.media.some((m: any) => m.id === id) ? `m:${id}` : c.audio.some((a: any) => a.id === id) ? `a:${id}` : fail(`No clip "${id}". Use get_video_edit to see clip ids.`));
          const num = (v: any, name: string) => { const x = Number(v); if (!Number.isFinite(x)) fail(`${op.op}: ${name} must be a number`); return Math.round(x * 1000) / 1000; };
          let videoTrack = prev.videoTrack;
          switch (op?.op) {
            case 'add_video': {
              const a = assetOf(d, op.asset_id);
              if (a.kind !== 'video') fail(`${a.name} is not a video`);
              const id = newId('clp');
              const len = op.duration !== undefined ? num(op.duration, 'duration') : lenOf(a.id) ?? 5;
              const start = op.start !== undefined ? num(op.start, 'start') : Math.max(0, ...c.media.map((m: any) => m.start + clipLength(m, lenOf(m.assetId))));
              c.media.push({ id, layerId: VIDEO_TRACK, assetId: a.id, start, trimIn: num(op.trim_in ?? 0, 'trim_in'), duration: Math.round(len * 1000) / 1000 });
              out = { clip_id: id };
              break;
            }
            case 'set_video_track': { const vt: any = { ...(videoTrack || {}) }; for (const k of ['mute', 'lock', 'volume']) if (op[k] !== undefined) { if (op[k] === false || op[k] === null) delete vt[k]; else vt[k] = op[k]; } videoTrack = Object.keys(vt).length ? vt : undefined; break; }
            case 'add_audio_track': { const id = newId('atr'); c.audioTracks.push({ id, name: op.name || `A${c.audioTracks.length + 1}`, bus: op.bus || 'sfx' }); out = { track_id: id }; break; }
            case 'set_audio_track': {
              const tr = c.audioTracks.find((x: any) => x.id === op.track_id) || fail(`No audio track "${op.track_id}"`);
              for (const k of ['name', 'bus', 'volume', 'mute', 'solo', 'lock']) if (op[k] !== undefined) { if (op[k] === false || op[k] === null) delete tr[k]; else tr[k] = op[k]; }
              break;
            }
            case 'delete_audio_track': c.audioTracks = c.audioTracks.filter((x: any) => x.id !== op.track_id); c.audio = c.audio.filter((x: any) => x.trackId !== op.track_id); break;
            case 'add_sound': {
              const a = assetOf(d, op.asset_id);
              if (a.kind !== 'audio') fail(`${a.name} is not a sound`);
              let tid = op.track_id;
              if (tid && !c.audioTracks.some((x: any) => x.id === tid)) fail(`No audio track "${tid}"`);
              if (!tid) tid = c.audioTracks.find((x: any) => !x.lock)?.id;
              if (!tid) { tid = newId('atr'); c.audioTracks.push({ id: tid, name: `A${c.audioTracks.length + 1}`, bus: a.tags?.includes('BGM') ? 'bgm' : 'sfx' }); }
              const id = newId('clp');
              const len = op.duration !== undefined ? num(op.duration, 'duration') : lenOf(a.id) ?? null;
              c.audio.push({ id, trackId: tid, assetId: a.id, start: num(op.start ?? 0, 'start'), trimIn: num(op.trim_in ?? 0, 'trim_in'), duration: len });
              out = { clip_id: id, track_id: tid };
              break;
            }
            case 'set_clip': {
              const r = ref(op.clip_id);
              const x: any = clipItem(c, r);
              if (op.speed !== undefined) setSpeed(c, r, num(op.speed, 'speed'), srcLen);
              for (const [k, key] of [['start', 'start'], ['trim_in', 'trimIn'], ['duration', 'duration'], ['gain', 'gain'], ['fade_in', 'fadeIn'], ['fade_out', 'fadeOut']] as const) if (op[k] !== undefined) x[key] = op[k] === null ? (key === 'duration' ? null : undefined) : num(op[k], k);
              if (op.enabled !== undefined) { if (op.enabled) delete x.enabled; else x.enabled = false; }
              if (op.track_id !== undefined && r.startsWith('a:')) { if (!c.audioTracks.some((q: any) => q.id === op.track_id)) fail(`No audio track "${op.track_id}"`); x.trackId = op.track_id; }
              break;
            }
            case 'delete_clip': deleteClips(c, [ref(op.clip_id)], srcLen, !!op.ripple); break;
            case 'cut': { const tm = num(op.time, 'time'); const made = op.clip_id ? [splitClip(c, ref(op.clip_id), tm, srcLen, () => newId('clp'))].filter(Boolean) : splitAll(c, tm, srcLen, () => newId('clp')); out = { new_clips: made.map((m: any) => m.slice(2)) }; break; }
            case 'crossfade': crossfade(c, ref(op.from_clip), ref(op.to_clip), num(op.seconds ?? 0.5, 'seconds'), srcLen); break;
            case 'link': { const id = newId('lnk'); for (const cid of op.clip_ids || []) (clipItem(c, ref(cid)) as any).linkId = id; out = { link: id }; break; }
            case 'unlink': for (const r of withLinked(c, [ref(op.clip_id)])) delete (clipItem(c, r) as any).linkId; break;
            case 'clear': c.media = []; c.audio = []; c.audioTracks = []; videoTrack = undefined; break;
            default: fail(`Unknown op "${op?.op}"`);
          }
          const next: any = { video: c.media.map((m: any) => { const { layerId, ...v } = m; void layerId; return { ...v, trackId: VIDEO_TRACK }; }), audioTracks: c.audioTracks, audio: c.audio };
          if (videoTrack) next.videoTrack = videoTrack;
          if (c.markers?.length) next.markers = c.markers;
          b.args.edit = next;
        });
        results.push(out);
      }
      return { block_id: blockId, results };
    },
  },
  {
    name: 'import_lottie',
    description: 'Import a Lottie animation (Bodymovin JSON text, exported from After Effects) into a page: it becomes a composition of elements with keyframes, placed as a looping composition element. Returns the element id and what could not be converted.',
    inputSchema: S.obj({ node_id: S.str('Scene'), json: S.str('The Lottie JSON text'), x: S.num('Position x'), y: S.num('Position y') }, ['node_id', 'json']),
    run: async (session, i) => {
      sceneNode(session.project, i.node_id);
      const before = session.project.compositions.length;
      const id = await importLottieText(session, i.node_id, String(i.json), '', i.x !== undefined ? { x: Number(i.x), y: Number(i.y) || 0 } : undefined);
      if (!id) fail('Not a Lottie animation');
      const comp = session.project.compositions[before];
      return { element_id: id, composition_id: comp?.id, elements: comp?.layers.length };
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
    description: 'Add an interaction script to a scene, or to the global page (node_id "global": it runs on every page): a trigger block and the blocks it runs, as JSON ({type, args, body?, else?}). Element arguments take element ids; also "@event" (the element of the event that started the script) and "#tag:<tag>" (every element with that tag on the page shown: actions run once per element, triggers fire for any of them). Global scripts may name elements of any page; those blocks act only while that page is shown. persist: true (global page only) keeps the script running from page to page. Check ids with list_blocks.',
    inputSchema: S.obj({
      node_id: S.str('Scene, or "global"'),
      persist: S.bool('Global page only: keep running across pages'),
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
      session.update(label('add script'), (d) => { const n = sceneNode(d, i.node_id); n.data.scripts.push({ id, hat, body, enabled: true, ...(i.persist && n.id === GLOBAL_NODE_ID ? { persist: true } : {}), x: 40 + (n.data.scripts.length % 3) * 360, y: 40 + Math.floor(n.data.scripts.length / 3) * 260 } as any); });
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
    name: 'ui_presets', readOnly: true,
    description: 'System screens (1.6): the screens that can be designed (title, menu, save, load, settings, log, confirm, extras, codex, inventory, achievements), which are designed now, the theme, and the built-in presets.',
    inputSchema: S.obj({ screen: S.str('Also list the elements of this screen') }),
    run: (session, i) => {
      const p = session.project;
      const ui = uiOf(p);
      const s = i.screen ? customScreen(p, i.screen) : null;
      return {
        presets: UI_PRESETS.map((x) => x.id), current_preset: ui?.preset || null, theme: themeOf(p),
        screens: UI_SCREEN_KINDS.map((k) => ({ screen: k, designed: !!customScreen(p, k) })),
        ...(s ? { elements: s.elements.map((e) => ({ id: e.id, type: e.type, name: e.name, x: e.x, y: e.y, w: e.w, h: e.h, props: e.props, hidden: !!e.hidden })), background: s.background } : {}),
        element_types: i.screen ? elementTypesFor(i.screen) : undefined,
        button_actions: UI_ACTIONS,
      };
    },
  },
  {
    name: 'design_ui',
    description: 'System screens (1.6): apply a preset (minimal, classic, scifi, pixel) to all screens or one screen, change the theme (font, colors, corner radius, button colors and size), change a screen\'s background, and add, change or remove its elements (panel, text, image, button with an action, and the screen\'s widget: saveSlots, settings, backlog, inventory, extras, codex, achievements). Positions are stage pixels. Text may use {title}. Screens that are not designed use the built-in look in the theme.',
    inputSchema: S.obj({
      preset: { type: 'string', enum: ['minimal', 'classic', 'scifi', 'pixel'] },
      preset_screen: S.str('Apply the preset to this screen only (default: all screens)'),
      theme: S.obj({ font: S.str('CSS font family'), text: S.str('Color'), muted: S.str('Color'), accent: S.str('Color'), panel: S.str('Color'), panelBorder: S.str('Color'), radius: S.num('px'), overlay: S.str('Color'), heading: S.num('px'),
        button: S.obj({ bg: S.str('Color'), text: S.str('Color'), border: S.str('Color'), hover: S.str('Color'), radius: S.num('px'), size: S.num('px') }) }),
      screen: S.str('The screen to edit (title, menu, save, load, settings, log, confirm, extras, codex, inventory, achievements)'),
      background: S.obj({ color: S.str('Color'), asset_id: S.str('Image asset id (empty: none)'), dim: S.num('0–1'), blur: S.bool('Blur the game behind') }),
      title_music_asset_id: S.str('Title screen music'),
      add: S.arr(S.obj({ type: S.str('Element type'), name: S.str('Name'), x: S.num('px'), y: S.num('px'), w: S.num('px'), h: S.num('px'), props: { type: 'object', description: 'Properties (button: label, action, style; text: text, size, color, align …)' } }), 'Elements to add'),
      update: S.arr(S.obj({ id: S.str('Element id'), name: S.str('Name'), x: S.num('px'), y: S.num('px'), w: S.num('px'), h: S.num('px'), hidden: S.bool('Hidden'), props: { type: 'object' } }), 'Elements to change'),
      remove: S.arr(S.str('Element id'), 'Elements to remove'),
      use_builtin: S.bool('Remove the design of this screen (the built-in screen is used)'),
    }),
    run: (session, i, label) => {
      const rt = (k: string) => { const loc = session.i18n.locale.startsWith('zh') ? 'zh-CN' : 'en'; return runtimeStrings[loc]?.[k] ?? runtimeStrings.en[k] ?? k; };
      const kinds = UI_SCREEN_KINDS as string[];
      if (i.preset_screen && !kinds.includes(i.preset_screen)) fail(`Unknown screen ${i.preset_screen}. Screens: ${kinds.join(', ')}`);
      if (i.screen && !kinds.includes(i.screen)) fail(`Unknown screen ${i.screen}. Screens: ${kinds.join(', ')}`);
      const out: string[] = [];
      if (i.preset) {
        if (!UI_PRESETS.some((x) => x.id === i.preset)) fail(`Unknown preset ${i.preset}`);
        session.update(label(`screens: ${i.preset}`), (d) => {
          if (!i.preset_screen) { (d as any).ui = buildPreset(i.preset, d, rt); return; }
          const ui = uiOf(d) ? (d as any).ui : ((d as any).ui = { preset: i.preset, theme: JSON.parse(JSON.stringify(UI_PRESETS.find((x) => x.id === i.preset)!.theme)), screens: {} });
          const { width: W, height: H } = d.settings.resolution;
          ui.screens[i.preset_screen] = presetScreen(i.preset, i.preset_screen, W, H, rt);
        });
        out.push(`applied ${i.preset}`);
      }
      if (i.theme || i.screen) {
        session.update(label('screens'), (d) => {
          const ui = uiOf(d) ? (d as any).ui : ((d as any).ui = buildPreset('minimal', d, rt, []));
          if (i.theme) { const th = { ...themeOf(d), ...i.theme, button: { ...themeOf(d).button, ...(i.theme.button || {}) } }; ui.theme = th; }
          if (!i.screen) return;
          if (i.use_builtin) { delete ui.screens[i.screen]; return; }
          let s = ui.screens[i.screen];
          if (!s) { const { width: W, height: H } = d.settings.resolution; s = ui.screens[i.screen] = presetScreen(ui.preset || 'minimal', i.screen, W, H, rt); }
          if (i.background) {
            if (typeof i.background.color === 'string') s.background.color = i.background.color;
            if ('asset_id' in i.background) s.background.assetId = i.background.asset_id ? assetOf(d, i.background.asset_id).id : null;
            if (typeof i.background.dim === 'number') s.background.dim = i.background.dim;
            if (typeof i.background.blur === 'boolean') s.background.blur = i.background.blur;
          }
          if ('title_music_asset_id' in i) s.musicAssetId = i.title_music_asset_id ? assetOf(d, i.title_music_asset_id).id : null;
          for (const a of i.add || []) {
            const types = elementTypesFor(i.screen);
            if (!types.includes(a.type)) fail(`A ${i.screen} screen can have: ${types.join(', ')}`);
            const props = { ...defaultProps(a.type), ...(a.props || {}) };
            if (a.type === 'button' && props.action && !UI_ACTIONS.includes(props.action)) fail(`Unknown action ${props.action}. Actions: ${UI_ACTIONS.join(', ')}`);
            const e = { id: newId(`uie_${i.screen}`), type: a.type, ...(a.name ? { name: a.name } : {}), x: Math.round(a.x ?? 100), y: Math.round(a.y ?? 100), w: Math.round(a.w ?? 300), h: Math.round(a.h ?? 60), props };
            s.elements.push(e);
            out.push(`added ${e.type} ${e.id}`);
          }
          for (const u of i.update || []) {
            const e = s.elements.find((x: any) => x.id === u.id) || fail(`No element ${u.id} on ${i.screen}`);
            for (const k of ['x', 'y', 'w', 'h'] as const) if (typeof u[k] === 'number') e[k] = Math.round(u[k]);
            if (typeof u.name === 'string') e.name = u.name || undefined;
            if (typeof u.hidden === 'boolean') e.hidden = u.hidden || undefined;
            if (u.props) e.props = { ...e.props, ...u.props };
          }
          if (i.remove?.length) s.elements = s.elements.filter((e: any) => !i.remove.includes(e.id));
        });
        out.push('updated');
      }
      return out.join('; ') || 'nothing to do';
    },
  },
  {
    name: 'set_codex',
    description: 'Codex (1.6): add, change or remove encyclopedia entries players can read in the game. Names and aliases found in dialogue are underlined (click to read) and unlock the entry when said (unlock "mention"); "manual" entries unlock only with the "Unlock codex entry" block (core.unlockCodex); "always" are open from the start.',
    inputSchema: S.obj({
      entries: S.arr(S.obj({ id: S.str('Existing entry id (omit to add)'), name: S.str('Name'), aliases: S.arr(S.str('Other name'), 'Other names'), category: S.str('Category'), text: S.str('Text (blank lines make paragraphs)'), image_asset_id: S.str('Picture'), unlock: { type: 'string', enum: ['mention', 'manual', 'always'] } }), 'Entries to add or change'),
      remove: S.arr(S.str('Entry id'), 'Entries to remove'),
      underline: S.bool('Underline terms in dialogue'),
    }),
    run: (session, i, label) => {
      const ids: string[] = [];
      session.update(label('codex'), (d) => {
        const c = codexOf(d);
        const entries = [...c.entries.map((e) => ({ ...e }))];
        for (const x of i.entries || []) {
          let e = x.id ? entries.find((y) => y.id === x.id) : undefined;
          if (x.id && !e) fail(`No codex entry ${x.id}`);
          if (!e) { if (!x.name) fail('A new entry needs a name'); e = { id: newId('cdx'), name: x.name, aliases: [], category: '', text: '', unlock: 'mention' }; entries.push(e); }
          if (x.name) e.name = x.name;
          if (Array.isArray(x.aliases)) e.aliases = x.aliases.map(String);
          if (typeof x.category === 'string') e.category = x.category;
          if (typeof x.text === 'string') e.text = x.text;
          if ('image_asset_id' in x) e.assetId = x.image_asset_id ? assetOf(d, x.image_asset_id).id : null;
          if (x.unlock) e.unlock = x.unlock;
          ids.push(e.id);
        }
        (d as any).codex = { underline: typeof i.underline === 'boolean' ? i.underline : c.underline, entries: entries.filter((e) => !(i.remove || []).includes(e.id)) };
      });
      return { ids, entries: codexOf(session.project).entries.map((e) => ({ id: e.id, name: e.name, category: e.category, unlock: e.unlock })) };
    },
  },
  {
    name: 'set_achievements',
    description: 'Achievements (1.6): add, change or remove achievements. They unlock with the "Unlock achievement" block (core.unlockAchievement) or when an Ending node with that achievement is reached (ending_node_id). Players see a card and a list; on Steam they unlock by their API name.',
    inputSchema: S.obj({
      achievements: S.arr(S.obj({ id: S.str('Existing id (omit to add)'), name: S.str('Name'), description: S.str('Description'), icon_asset_id: S.str('Icon'), hidden: S.bool('Hidden until unlocked'), steam_name: S.str('Steam API name'), ending_node_id: S.str('Unlock when this ending is reached') }), 'Achievements to add or change'),
      remove: S.arr(S.str('Achievement id'), 'Achievements to remove'),
    }),
    run: (session, i, label) => {
      const ids: string[] = [];
      session.update(label('achievements'), (d) => {
        const list = achievementsOf(d).map((a) => ({ ...a }));
        for (const x of i.achievements || []) {
          let a = x.id ? list.find((y) => y.id === x.id) : undefined;
          if (x.id && !a) fail(`No achievement ${x.id}`);
          if (!a) { if (!x.name) fail('A new achievement needs a name'); a = { id: newId('ach'), name: x.name, description: '', hidden: false }; list.push(a); }
          if (x.name) a.name = x.name;
          if (typeof x.description === 'string') a.description = x.description;
          if ('icon_asset_id' in x) a.assetId = x.icon_asset_id ? assetOf(d, x.icon_asset_id).id : null;
          if (typeof x.hidden === 'boolean') a.hidden = x.hidden;
          if (typeof x.steam_name === 'string') a.steamName = x.steam_name || undefined;
          if (x.ending_node_id) { const n = d.nodes[x.ending_node_id]; if (!n || n.type !== 'core.ending') fail(`${x.ending_node_id} is not an Ending node`); (n.data as any).achievementId = a.id; }
          ids.push(a.id);
        }
        d.achievements = list.filter((a) => !(i.remove || []).includes(a.id));
      });
      return { ids, achievements: achievementsOf(session.project).map((a) => ({ id: a.id, name: a.name, steam: steamApiName(a), hidden: a.hidden })) };
    },
  },
  {
    name: 'set_mixer',
    description: 'Mixer (1.6): bus volumes (linear 0–2, 1 = unchanged), mute, effects per bus or on the master (eq, compressor, reverb, delay, filter, limiter, or module effects), new buses, the player volume slider per bus, and ducking (music lowers while voices play). Returns the mix.',
    inputSchema: S.obj({
      buses: S.arr(S.obj({ id: S.str('bgm, sfx, voice, ambient, master, or a new id'), name: S.str('Name (new buses)'), volume: S.num('0–2'), muted: S.bool('Muted'), player: S.bool('Players get a slider'),
        effects: S.arr(S.obj({ type: S.str('Effect type'), enabled: S.bool('On'), params: { type: 'object' } }), 'Replaces the effect chain') }), 'Buses to change or add'),
      remove_buses: S.arr(S.str('Bus id'), 'Buses of your own to remove'),
      duck: S.obj({ enabled: S.bool('On'), amount: S.num('dB (negative)'), release: S.num('Seconds') }),
    }),
    run: (session, i, label) => {
      const known = [...BUILTIN_FX.map((f) => f.type), ...session.engine.audioEffects.list().map((x) => x.id)];
      session.update(label('mixer'), (d) => {
        const m = JSON.parse(JSON.stringify(mixerOf(d)));
        for (const b of i.buses || []) {
          const target = b.id === 'master' ? m.master : (m.buses.find((x: any) => x.id === b.id) || (() => { const nb = { id: String(b.id).replace(/[^\w-]/g, '_'), name: b.name || b.id, volume: 1, muted: false, effects: [], player: true }; m.buses.push(nb); return nb; })());
          if (typeof b.volume === 'number') target.volume = Math.max(0, Math.min(2, b.volume));
          if (typeof b.muted === 'boolean' && b.id !== 'master') target.muted = b.muted;
          if (typeof b.player === 'boolean' && b.id !== 'master') target.player = b.player;
          if (b.name && b.id !== 'master') target.name = b.name;
          if (Array.isArray(b.effects)) target.effects = b.effects.map((f: any) => {
            if (!known.includes(f.type)) fail(`Unknown effect ${f.type}. Effects: ${known.join(', ')}`);
            const def = BUILTIN_FX.find((x) => x.type === f.type);
            return { id: newId('fx'), type: f.type, enabled: f.enabled !== false, params: { ...Object.fromEntries((def?.params || []).map((p) => [p.key, p.options ? p.options[p.default] : p.default])), ...(f.params || {}) } };
          });
        }
        if (i.remove_buses?.length) m.buses = m.buses.filter((b: any) => !i.remove_buses.includes(b.id) || ['bgm', 'sfx', 'voice', 'ambient'].includes(b.id));
        if (i.duck) m.duck = { ...m.duck, ...i.duck };
        (d as any).mixer = m;
      });
      return mixerOf(session.project);
    },
  },
  {
    name: 'export_size_report', readOnly: true,
    description: 'Export size (1.6): how big the exported game is by kind, the largest files, unused files, and the compression settings (WebP pictures, Opus audio).',
    inputSchema: S.obj({}),
    run: async (session) => {
      const r = await sizeReport(session);
      return {
        shipped_bytes: r.shipped, unused_bytes: r.unused, by_kind: r.byKind,
        largest: r.rows.filter((x) => x.used).slice(0, 12).map((x) => ({ id: x.asset.id, name: x.asset.name, kind: x.asset.kind, bytes: x.size, keep_original: (x.asset.tags || []).includes('original') })),
        unused: r.rows.filter((x) => !x.used).slice(0, 40).map((x) => ({ id: x.asset.id, name: x.asset.name, bytes: x.size })),
        compression: compressOf(session.project),
      };
    },
  },
  {
    name: 'set_export_compression',
    description: 'Export compression (1.6): ship pictures as WebP (quality 0.3–1, optional largest side in px) and audio as Opus (bitrate in bits per second). The project keeps its files; assets tagged "original" are never compressed.',
    inputSchema: S.obj({ images: S.bool('WebP pictures'), quality: S.num('0.3–1'), max_size: S.num('Largest side, px (0 = keep)'), audio: S.bool('Opus audio'), bitrate: S.num('Bits per second, e.g. 96000'), keep_original_asset_ids: S.arr(S.str('Asset id'), 'Never compress these') }),
    run: (session, i, label) => {
      session.update(label('compression'), (d) => {
        const pub = ((d.settings as any).publish ||= {});
        const c = { ...compressOf(d) };
        if (typeof i.images === 'boolean') c.images = i.images;
        if (typeof i.quality === 'number') c.quality = Math.max(0.3, Math.min(1, i.quality));
        if (typeof i.max_size === 'number') c.maxSize = Math.max(0, Math.round(i.max_size));
        if (typeof i.audio === 'boolean') c.audio = i.audio;
        if (typeof i.bitrate === 'number') c.bitrate = Math.max(24000, Math.min(256000, Math.round(i.bitrate)));
        pub.compress = c;
        for (const id of i.keep_original_asset_ids || []) { const a = assetOf(d, id); if (!a.tags.includes('original')) a.tags.push('original'); }
      });
      return compressOf(session.project);
    },
  },
  {
    name: 'set_publishing',
    description: 'Publishing (1.6): the itch.io page ("user/game") and channel names per platform (web, mac, win), and the Steam app id, depot ids per platform and build description. Uploading itself is done by the user from the Publish dialog.',
    inputSchema: S.obj({ itch_target: S.str('user/game'), itch_channels: S.obj({ web: S.str('Channel'), mac: S.str('Channel'), win: S.str('Channel') }), steam_app_id: S.str('App id'), steam_depots: S.obj({ mac: S.str('Depot id'), win: S.str('Depot id') }), steam_description: S.str('Build description') }),
    run: (session, i, label) => {
      session.update(label('publishing'), (d) => {
        const pub = ((d.settings as any).publish ||= {});
        if (i.itch_target !== undefined || i.itch_channels) pub.itch = { target: i.itch_target ?? pub.itch?.target ?? '', channels: { ...(pub.itch?.channels || {}), ...(i.itch_channels || {}) } };
        if (i.steam_app_id !== undefined || i.steam_depots || i.steam_description !== undefined) pub.steam = { appId: String(i.steam_app_id ?? pub.steam?.appId ?? ''), depots: { ...(pub.steam?.depots || {}), ...(i.steam_depots || {}) }, ...(i.steam_description !== undefined || pub.steam?.description ? { description: i.steam_description ?? pub.steam?.description } : {}) };
      });
      const pub = (session.project.settings as any).publish || {};
      return { itch: pub.itch || null, steam: pub.steam || null };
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
    name: 'run_batch', readOnly: true,
    description: 'Run many tool calls in one step, in order (up to 100) — much faster than one call per round for building whole scenes or stories. Each call is { tool, input }. A later input can use an earlier result: {"$ref": "0.element_id"} (or the string "$0.element_id") is replaced by that field of call 0\'s result; paths may go deeper ("2.bones[0]"). Stops at the first error unless stop_on_error is false; calls that ran stay done (each is its own undo step). In read-only mode only read tools run.',
    inputSchema: S.obj({
      calls: S.arr(S.obj({ tool: S.str('Tool name'), input: S.any('The tool\'s input object') }, ['tool']), 'Calls, in order'),
      stop_on_error: S.bool('Stop at the first failed call (default true)'),
    }, ['calls']),
    run: async (session, i, _label, ctx) => {
      const calls: any[] = Array.isArray(i.calls) ? i.calls : fail('calls must be a list of { tool, input }');
      if (calls.length > BATCH_MAX) fail(`At most ${BATCH_MAX} calls per batch (got ${calls.length}); split it.`);
      const stop = i.stop_on_error !== false;
      const values: any[] = [];
      const out: any[] = [];
      for (let k = 0; k < calls.length; k++) {
        const c = calls[k] || {};
        if (c.tool === 'run_batch') { out.push({ i: k, tool: c.tool, ok: false, error: 'run_batch cannot contain run_batch' }); values.push(undefined); if (stop) break; continue; }
        let input: any;
        try { input = resolveRefs(c.input ?? {}, values); } catch (e: any) {
          out.push({ i: k, tool: c.tool, ok: false, error: e?.message || String(e) }); values.push(undefined);
          if (stop) break; continue;
        }
        const r = await runTool(session, String(c.tool || ''), input, ctx.prefix, ctx.readOnly);
        let v: any = r.text;
        try { v = JSON.parse(r.text); } catch { /* plain text */ }
        values.push(r.isError ? undefined : v);
        const text = typeof v === 'string' ? v : JSON.stringify(v);
        out.push({ i: k, tool: c.tool, ok: !r.isError, ...(r.isError ? { error: r.text } : { result: text.length > 6000 ? `${text.slice(0, 6000)}…(shortened in batch; call the tool alone for the full result)` : v }) });
        if (r.isError && stop) break;
      }
      const failed = out.filter((x) => !x.ok).length;
      return { ran: out.length, of: calls.length, failed, results: out };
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

const BATCH_MAX = 100;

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
    let out = await tool.run(session, input || {}, (s) => `${labelPrefix}${s}`, { readOnly, prefix: labelPrefix });
    let images: ToolResult['images'];
    if (out instanceof WithImages) { images = out.images; out = out.value; }
    const text = typeof out === 'string' ? out : JSON.stringify(out);
    return { text: text.length > 60000 ? `${text.slice(0, 60000)}…(truncated)` : text, ...(images ? { images } : {}) };
  } catch (e: any) {
    return { text: e instanceof ToolError ? e.message : `Error: ${e?.message || e}`, isError: true };
  }
}

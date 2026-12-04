/**
 * The node graph editor shared by element effects, screen effects, transitions and geometry
 * nodes (2.1): adding nodes, typed connections, inline values, and the graph helpers —
 * node groups (open with a double-click; "My nodes" keeps groups for reuse), reroute points,
 * frames — and live previews on effect nodes.
 */
import { ReactNode, useEffect, useRef, useState } from 'react';
import type { EffectEdge, EffectNode, GroupData, GroupPort, PortRef } from '@vne/core';
import { GROUP_NODE, REROUTE_NODE, FRAME_NODE, groupNodes, ungroupNode, newId } from '@vne/core';
import { GraphCanvas, GNode, GEdge, GPort, View, fitView } from './GraphCanvas';
import { Button, IconButton, cx } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { openMenu, MenuItem } from '../ui/Menu';
import { store } from '../state/store';
import { myNodes, saveMyNode, removeMyNode } from './myNodes';
import { usePreviews, NodePreview, NumberPreview } from './previews';

export interface PortLike { id: string; label: string; type: string; inlineOnly?: boolean; default?: any }
export interface NodeDefLike { id: string; label: string; category: string; owner?: string; inputs: PortLike[]; outputs: PortLike[]; hidden?: boolean; kinds?: string[] }
interface Plain { nodes: EffectNode[]; edges: EffectEdge[] }

export interface NodeGraphEditorProps {
  /** The graph at the top level (edits always go through `edit`, which receives it). */
  graph: Plain;
  edit: (label: string, fn: (root: Plain) => void, mergeKey?: string) => void;
  defs: { get(id: string): NodeDefLike | undefined; list(): NodeDefLike[] };
  /** Which graphs a node may be added to ("effect", "transition", "post"), and "geo" for geometry nodes. */
  kind: 'effect' | 'transition' | 'post' | 'geo';
  categories: string[];
  catLabel: (c: string) => string;
  catColor: (c: string) => string;
  catIcon: (c: string) => string;
  typeColors: Record<string, string>;
  compatible: (a: string, b: string) => boolean;
  /** Inline values of a node's unconnected inputs. */
  renderValue: (port: PortLike, node: EffectNode, onChange: (v: any, transient?: boolean) => void) => ReactNode;
  /** Renderer key of this graph for node previews (effect kinds only). */
  probeKey?: string | null;
  nodeWidth?: (n: EffectNode) => number;
  ariaLabel: string;
  toolbarExtra?: ReactNode;
  /** Called when the view should be framed (e.g. after a preset replaced the graph). */
  frameRef?: { current: () => void };
  t: (k: string, p?: any) => string;
}

const GIN = '__gin', GOUT = '__gout', NEW = '__new';

/** The graph at a group path (the root graph, or a group's inner graph). */
function resolve(root: Plain, path: string[]): (Plain & Partial<GroupData>) | null {
  let cur: any = root;
  for (const id of path) {
    const n = cur?.nodes?.find((x: EffectNode) => x.id === id && x.type === GROUP_NODE);
    if (!n) return null;
    cur = n.values;
  }
  return cur;
}

export function NodeGraphEditor(p: NodeGraphEditorProps) {
  const { t, defs } = p;
  const [view, setView] = useState<View>({ x: 40, y: 30, zoom: 0.85 });
  const [sel, setSel] = useState<{ nodes: string[]; edges: string[] }>({ nodes: [], edges: [] });
  const [path, setPath] = useState<string[]>([]);
  const [previewsOn, setPreviewsOn] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const cur = (resolve(p.graph, path) || (path.length ? null : p.graph)) as (Plain & Partial<GroupData>) | null;
  // A group that disappeared (undo, deleted): back to the top.
  useEffect(() => { if (!cur && path.length) setPath([]); }, [cur, path.length]);
  const prefix = path.length ? `${path.join('/')}/` : '';
  const previews = usePreviews(p.probeKey && previewsOn ? p.probeKey : null);
  const isFx = p.kind !== 'geo';
  const inGroup = path.length > 0;

  const editCur = (label: string, fn: (g: Plain & Partial<GroupData>, parent: Plain | null) => void, mk?: string) =>
    p.edit(label, (root) => { const g = resolve(root, path); if (g) fn(g, path.length ? resolve(root, path.slice(0, -1)) : null); }, mk);

  const defOf = (n: EffectNode) => defs.get(n.type);
  const groupData = (n: EffectNode) => n.values as unknown as GroupData;

  /** Type of a port at the current level (reroutes take their source's type). */
  const portType = (nodeId: string, port: string, side: 'in' | 'out', depth = 0): string | undefined => {
    if (!cur) return undefined;
    if (nodeId === GIN) return port === NEW ? 'any' : (cur.inputs || []).find((x) => x.id === port)?.type;
    if (nodeId === GOUT) return port === NEW ? 'any' : (cur.outputs || []).find((x) => x.id === port)?.type;
    const n = cur.nodes.find((x) => x.id === nodeId);
    if (!n) return undefined;
    if (n.type === GROUP_NODE) return (side === 'in' ? groupData(n).inputs : groupData(n).outputs)?.find((x) => x.id === port)?.type;
    if (n.type === REROUTE_NODE) {
      if (depth > 32) return 'any';
      const src = cur.edges.find((e) => e.to.node === n.id);
      return src ? portType(src.from.node, src.from.port, 'out', depth + 1) || 'any' : 'any';
    }
    const d = defOf(n);
    return (side === 'in' ? d?.inputs : d?.outputs)?.find((x) => x.id === port)?.type;
  };
  const compat = (a?: string, b?: string) => !!a && !!b && (a === 'any' || b === 'any' || p.compatible(a, b));
  const color = (type?: string) => p.typeColors[type || ''] || '#9aa0b4';

  /* Nodes and edges shown ------------------------------------------------------------ */
  const connectedIn = new Set((cur?.edges || []).map((e) => `${e.to.node}:${e.to.port}`));
  if (cur?.inputs) for (const gp of cur.inputs) for (const tg of gp.targets || []) connectedIn.add(`${tg.node}:${tg.port}`);
  const gnodes: GNode[] = [];
  for (const n of cur?.nodes || []) {
    if (n.type === FRAME_NODE) {
      const v = n.values as any;
      gnodes.push({ id: n.id, x: n.x, y: n.y, width: Number(v.width) || 400, height: Number(v.height) || 240, title: String(v.title || t('graph.frame')), color: v.color || '#8fa3bf', inputs: [], outputs: [], variant: 'frame' });
      continue;
    }
    if (n.type === REROUTE_NODE) {
      const ty = portType(n.id, 'out', 'out');
      gnodes.push({ id: n.id, x: n.x, y: n.y, width: 18, title: '', color: color(ty), variant: 'reroute', tooltip: t('graph.reroute'),
        inputs: [{ id: 'in', type: ty || 'any', color: color(ty) }], outputs: [{ id: 'out', type: ty || 'any', color: color(ty) }] });
      continue;
    }
    if (n.type === GROUP_NODE) {
      const d = groupData(n);
      gnodes.push({ id: n.id, x: n.x, y: n.y, width: 220, title: d.name || t('graph.group'), subtitle: t('graph.groupSub', { n: d.nodes?.length || 0 }), color: '#25a89c', icon: 'boxes',
        inputs: (d.inputs || []).map((x) => ({ id: x.id, label: x.label, type: x.type, color: color(x.type) })),
        outputs: (d.outputs || []).map((x) => ({ id: x.id, label: x.label, type: x.type, color: color(x.type) })),
        tooltip: t('graph.groupOpenHint'),
        body: isFx && previewsOn && p.probeKey && d.outputs?.[0]?.source ? <NodePreview store={previews} id={`${prefix}${n.id}/${d.outputs[0].source.node}`} port={d.outputs[0].source.port} /> : undefined });
      continue;
    }
    const def = defOf(n);
    const ins = (def?.inputs || []).filter((x) => !x.inlineOnly).map((x) => ({ id: x.id, label: t(x.label), type: x.type, color: color(x.type) }));
    const outs = (def?.outputs || []).map((x) => ({ id: x.id, label: t(x.label), type: x.type, color: color(x.type) }));
    const inline = (def?.inputs || []).filter((x) => x.inlineOnly || (!connectedIn.has(`${n.id}:${x.id}`) && !['image', 'geometry', 'deform'].includes(x.type)));
    const cat = def ? (def.owner && def.owner !== 'core' ? 'module' : def.category) : 'module';
    const fid = `${prefix}${n.id}`;
    const hasImage = isFx && (def?.outputs || []).some((x) => x.type === 'image');
    const numOut = (def?.outputs || []).find((x) => x.type === 'number');
    gnodes.push({
      id: n.id, x: n.x, y: n.y, width: p.nodeWidth?.(n) || 210,
      title: def ? t(def.label) : n.type, subtitle: def ? p.catLabel(cat) : t('effects.missingNode'),
      color: def ? p.catColor(cat) : '#ef5f6b', icon: p.catIcon(cat),
      inputs: ins, outputs: outs, status: def ? null : 'error',
      headerExtra: isFx && previewsOn && p.probeKey && numOut && !hasImage ? <NumberPreview store={previews} id={fid} port={numOut.id} /> : undefined,
      body: (inline.length || (hasImage && previewsOn && p.probeKey)) ? <div data-nodrag>
        {hasImage && previewsOn && p.probeKey ? <NodePreview store={previews} id={fid} port={(def!.outputs.find((x) => x.type === 'image') || def!.outputs[0]).id} /> : null}
        {inline.length ? <div className="fx-values">{inline.map((x) => <div key={x.id} className="fx-value-slot">{p.renderValue(x, n, (v, tr) => editCur(t('effects.editValue'), (g) => { const y = g.nodes.find((z) => z.id === n.id)!; y.values = { ...y.values, [x.id]: v }; }, tr ? `ngv-${n.id}-${x.id}` : undefined))}</div>)}</div> : null}
      </div> : undefined,
    });
  }
  const gedges: GEdge[] = (cur?.edges || []).map((e) => ({ id: e.id, from: e.from, to: e.to, color: color(portType(e.from.node, e.from.port, 'out')) }));
  // Inside a group: its inputs and outputs as two boxes.
  if (inGroup && cur) {
    const xs = cur.nodes.map((n) => n.x), ys = cur.nodes.map((n) => n.y);
    const minX = xs.length ? Math.min(...xs) : 0, maxX = xs.length ? Math.max(...xs) : 300, minY = ys.length ? Math.min(...ys) : 0;
    const gi = (cur as any).ginPos || { x: minX - 280, y: minY }, go = (cur as any).goutPos || { x: maxX + 280, y: minY };
    gnodes.push({ id: GIN, x: gi.x, y: gi.y, width: 180, title: t('graph.groupInputs'), color: '#25a89c', icon: 'jumpIn', inputs: [],
      outputs: [...(cur.inputs || []).map((x) => ({ id: x.id, label: x.label, type: x.type, color: color(x.type) })), { id: NEW, label: t('graph.newPort'), type: 'any', color: '#9aa0b4' }] });
    gnodes.push({ id: GOUT, x: go.x, y: go.y, width: 180, title: t('graph.groupOutputs'), color: '#25a89c', icon: 'jumpOut', outputs: [],
      inputs: [...(cur.outputs || []).map((x) => ({ id: x.id, label: x.label, type: x.type, color: color(x.type) })), { id: NEW, label: t('graph.newPort'), type: 'any', color: '#9aa0b4' }] });
    for (const gp of cur.inputs || []) for (const tg of gp.targets || []) gedges.push({ id: `gin|${gp.id}|${tg.node}|${tg.port}`, from: { node: GIN, port: gp.id }, to: tg, color: color(gp.type) });
    for (const gp of cur.outputs || []) if (gp.source) gedges.push({ id: `gout|${gp.id}`, from: gp.source, to: { node: GOUT, port: gp.id }, color: color(gp.type) });
  }

  /* Editing ------------------------------------------------------------------------- */
  const center = () => ({ x: (200 - view.x) / view.zoom, y: (120 - view.y) / view.zoom });
  const removeTarget = (g: Plain & Partial<GroupData>, to: PortRef) => {
    g.edges = g.edges.filter((e) => !(e.to.node === to.node && e.to.port === to.port));
    for (const gp of g.inputs || []) gp.targets = (gp.targets || []).filter((x) => !(x.node === to.node && x.port === to.port));
  };
  /** Drop group ports nothing uses any more (and the outer connections to them). */
  const pruneGroupPorts = (g: Plain & Partial<GroupData>, parent: Plain | null) => {
    if (!inGroup) return;
    const gid = path[path.length - 1];
    const goneIn = (g.inputs || []).filter((x) => !(x.targets || []).length).map((x) => x.id);
    const goneOut = (g.outputs || []).filter((x) => !x.source).map((x) => x.id);
    g.inputs = (g.inputs || []).filter((x) => !goneIn.includes(x.id));
    g.outputs = (g.outputs || []).filter((x) => !goneOut.includes(x.id));
    if (parent) parent.edges = parent.edges.filter((e) => !((e.to.node === gid && goneIn.includes(e.to.port)) || (e.from.node === gid && goneOut.includes(e.from.port))));
  };

  const connect = (from: PortRef, to: PortRef) => editCur(t('graph.connect'), (g) => {
    if (from.node === GIN) {
      removeTarget(g, to);
      let gp = (g.inputs || []).find((x) => x.id === from.port);
      if (!gp) {
        const ty = portType(to.node, to.port, 'in') || 'any';
        const label = labelOf(to.node, to.port, 'in');
        gp = { id: `i${Date.now().toString(36)}`, label, type: ty, targets: [] };
        (g.inputs ||= []).push(gp);
      }
      gp.targets = [...(gp.targets || []), { ...to }];
      return;
    }
    if (to.node === GOUT) {
      let gp = (g.outputs || []).find((x) => x.id === to.port);
      if (!gp) { gp = { id: `o${Date.now().toString(36)}`, label: labelOf(from.node, from.port, 'out'), type: portType(from.node, from.port, 'out') || 'any' }; (g.outputs ||= []).push(gp); }
      gp.source = { ...from };
      return;
    }
    removeTarget(g, to);
    g.edges.push({ id: newId(p.kind === 'geo' ? 'ge' : 'fxe'), from: { ...from }, to: { ...to } });
  });
  const detach = (edgeId: string) => editCur(t('graph.disconnect'), (g, parent) => {
    if (edgeId.startsWith('gin|')) {
      const [, pid, node, port] = edgeId.split('|');
      const gp = (g.inputs || []).find((x) => x.id === pid);
      if (gp) gp.targets = (gp.targets || []).filter((x) => !(x.node === node && x.port === port));
      pruneGroupPorts(g, parent);
      return;
    }
    if (edgeId.startsWith('gout|')) {
      const gp = (g.outputs || []).find((x) => x.id === edgeId.slice(5));
      if (gp) gp.source = undefined;
      pruneGroupPorts(g, parent);
      return;
    }
    g.edges = g.edges.filter((e) => e.id !== edgeId);
  });
  function labelOf(nodeId: string, port: string, side: 'in' | 'out'): string {
    const n = cur?.nodes.find((x) => x.id === nodeId);
    if (!n) return port;
    if (n.type === GROUP_NODE) return (side === 'in' ? groupData(n).inputs : groupData(n).outputs)?.find((x) => x.id === port)?.label || port;
    const d = defOf(n);
    const pd = (side === 'in' ? d?.inputs : d?.outputs)?.find((x) => x.id === port);
    return pd ? t(pd.label) : port;
  }

  const addNode = (type: string, at?: { x: number; y: number }, link?: { node: string; port: string; side: 'in' | 'out'; type: string }, values: Record<string, any> = {}) => {
    const id = newId(p.kind === 'geo' ? 'gn' : 'fxn');
    const pos = at || center();
    editCur(t('effects.addNode'), (g) => {
      g.nodes.push({ id, type, x: Math.round(pos.x), y: Math.round(pos.y), values: JSON.parse(JSON.stringify(values)) });
      if (!link) return;
      const node = g.nodes[g.nodes.length - 1];
      const ins: PortLike[] = type === REROUTE_NODE ? [{ id: 'in', label: '', type: 'any' }] : type === GROUP_NODE ? (values.inputs || []) : (defs.get(type)?.inputs || []);
      const outs: PortLike[] = type === REROUTE_NODE ? [{ id: 'out', label: '', type: 'any' }] : type === GROUP_NODE ? (values.outputs || []) : (defs.get(type)?.outputs || []);
      if (link.side === 'out') {
        const ip = ins.find((x) => !x.inlineOnly && compat(link.type, x.type));
        if (ip) { removeTarget(g, { node: node.id, port: ip.id }); g.edges.push({ id: newId('fxe'), from: { node: link.node, port: link.port }, to: { node: node.id, port: ip.id } }); }
      } else {
        const op = outs.find((x) => compat(x.type, link.type));
        if (op) { removeTarget(g, { node: link.node, port: link.port }); g.edges.push({ id: newId('fxe'), from: { node: node.id, port: op.id }, to: { node: link.node, port: link.port } }); }
      }
    });
    setSel({ nodes: [id], edges: [] });
  };

  const usable = (d: NodeDefLike) => !d.hidden && (p.kind === 'geo' || !d.kinds || d.kinds.includes(p.kind));
  const menuItems = (onPick: (type: string, values?: Record<string, any>) => void, filter?: (d: { inputs: PortLike[]; outputs: PortLike[] }) => boolean): MenuItem[] => {
    const items: MenuItem[] = [];
    for (const c of p.categories) {
      const list = defs.list().filter((d) => usable(d) && (d.owner && d.owner !== 'core' ? 'module' : d.category) === c && (!filter || filter(d)));
      if (!list.length) continue;
      items.push({ header: true, label: p.catLabel(c) });
      for (const d of list) items.push({ label: t(d.label), icon: p.catIcon(c), hint: t(`${d.label}.hint`) !== `${d.label}.hint` ? t(`${d.label}.hint`) : undefined, onClick: () => onPick(d.id) });
    }
    const mine = myNodes(p.kind === 'geo' ? 'geo' : 'fx').filter((m) => !filter || filter({ inputs: m.data.inputs as any, outputs: m.data.outputs as any }));
    if (mine.length) {
      items.push({ header: true, label: t('graph.myNodes') });
      for (const m of mine) items.push({ label: m.name, icon: 'boxes', onClick: () => onPick(GROUP_NODE, { ...m.data, nodes: m.data.nodes.map((n) => ({ ...n })), savedAs: m.name }) });
    }
    items.push({ header: true, label: t('graph.helpers') });
    if (!filter || filter({ inputs: [{ id: 'in', label: '', type: 'any' }], outputs: [{ id: 'out', label: '', type: 'any' }] })) items.push({ label: t('graph.reroute'), icon: 'dot', hint: t('graph.rerouteHint'), onClick: () => onPick(REROUTE_NODE) });
    if (!filter) items.push({ label: t('graph.frame'), icon: 'square', hint: t('graph.frameHint'), onClick: () => onPick(FRAME_NODE, { title: t('graph.frame'), width: 420, height: 260 }) });
    return items;
  };
  const pickAt = (at?: { x: number; y: number }, link?: { node: string; port: string; side: 'in' | 'out'; type: string }) => (type: string, values?: Record<string, any>) => addNode(type, at, link, values || {});

  const frameAll = () => {
    const r = ref.current?.getBoundingClientRect();
    // Real node heights (previews make nodes tall); offsetHeight is not affected by the zoom.
    const heightOf = (id: string) => (ref.current?.querySelector(`.gnode[data-id="${CSS.escape(id)}"]`) as HTMLElement | null)?.offsetHeight || 140;
    if (r) setView(fitView(gnodes.filter((n) => n.variant !== 'frame').map((n) => ({ x: n.x, y: n.y, width: n.width + 10, height: heightOf(n.id) })), r.width, r.height, 40));
  };
  if (p.frameRef) p.frameRef.current = frameAll;
  useEffect(() => { const h = setTimeout(frameAll, 30), h2 = setTimeout(frameAll, 400); return () => { clearTimeout(h); clearTimeout(h2); }; }, [path.join('/')]);

  const deleteSel = () => editCur(t('effects.delete'), (g, parent) => {
    const ids = sel.nodes.filter((id) => id !== GIN && id !== GOUT);
    g.nodes = g.nodes.filter((n) => !ids.includes(n.id));
    g.edges = g.edges.filter((e) => !sel.edges.includes(e.id) && !ids.includes(e.from.node) && !ids.includes(e.to.node));
    for (const gp of g.inputs || []) gp.targets = (gp.targets || []).filter((x) => !ids.includes(x.node) && !sel.edges.includes(`gin|${gp.id}|${x.node}|${x.port}`));
    for (const gp of g.outputs || []) if (gp.source && (ids.includes(gp.source.node) || sel.edges.includes(`gout|${gp.id}`))) gp.source = undefined;
    pruneGroupPorts(g, parent);
  });
  const portInfo = (node: EffectNode, port: string, side: 'in' | 'out') => ({ type: portType(node.id, port, side) || 'any', label: labelOf(node.id, port, side) });
  const makeGroup = async () => {
    const ids = sel.nodes.filter((id) => id !== GIN && id !== GOUT);
    if (!ids.length) return;
    const name = await store.prompt(t('graph.group'), t('common.name'), t('graph.group'));
    if (name === null || name === undefined) return;
    const gid = newId('grp');
    editCur(t('graph.makeGroup'), (g) => { groupNodes(g, ids, name || t('graph.group'), gid, portInfo); });
    setSel({ nodes: [gid], edges: [] });
  };
  const ungroup = (id: string) => editCur(t('graph.ungroup'), (g) => { ungroupNode(g, id, (pre) => newId(pre)); });
  const frameSelection = () => {
    const ns = (cur?.nodes || []).filter((n) => sel.nodes.includes(n.id));
    if (!ns.length) return;
    const minX = Math.min(...ns.map((n) => n.x)) - 30, minY = Math.min(...ns.map((n) => n.y)) - 50;
    const maxX = Math.max(...ns.map((n) => n.x + 230)) + 30, maxY = Math.max(...ns.map((n) => n.y + 180)) + 30;
    addNode(FRAME_NODE, { x: minX, y: minY }, undefined, { title: t('graph.frame'), width: maxX - minX, height: maxY - minY });
  };
  const renameNode = async (id: string) => {
    const n = cur?.nodes.find((x) => x.id === id);
    if (!n) return;
    const key = n.type === FRAME_NODE ? 'title' : 'name';
    const name = await store.prompt(t('common.rename'), t('common.name'), String((n.values as any)?.[key] || ''));
    if (name) editCur(t('common.rename'), (g) => { const x = g.nodes.find((y) => y.id === id); if (x) x.values = { ...x.values, [key]: name }; });
  };

  const nodeMenu = (id: string): MenuItem[] => {
    const n = cur?.nodes.find((x) => x.id === id);
    const items: MenuItem[] = [];
    if (n?.type === GROUP_NODE) {
      items.push({ label: t('graph.openGroup'), icon: 'enter', onClick: () => setPath([...path, id]) });
      items.push({ label: t('graph.ungroup'), icon: 'boxes', hint: '⇧⌘G', onClick: () => ungroup(id) });
      items.push({ label: t('graph.saveMyNode'), icon: 'bookmarkPlus', onClick: async () => {
        const name = await store.prompt(t('graph.saveMyNode'), t('common.name'), groupData(n).name);
        if (name) { saveMyNode(p.kind === 'geo' ? 'geo' : 'fx', name, { ...groupData(n), name }); store.toast(t('graph.savedMyNode', { name })); }
      } });
      items.push({ label: t('common.rename'), icon: 'edit', onClick: () => renameNode(id) });
    } else if (n?.type === FRAME_NODE) items.push({ label: t('common.rename'), icon: 'edit', onClick: () => renameNode(id) });
    if (sel.nodes.filter((x) => x !== GIN && x !== GOUT).length > 0 && n?.type !== FRAME_NODE) {
      items.push({ label: t('graph.makeGroup'), icon: 'boxes', hint: '⌘G', onClick: makeGroup });
      items.push({ label: t('graph.frameSelection'), icon: 'square', onClick: frameSelection });
    }
    if (id !== GIN && id !== GOUT) items.push({ label: t('common.delete'), icon: 'trash', danger: true, onClick: deleteSel });
    return items;
  };

  const groupNames = path.map((_, i) => {
    const g = resolve(p.graph, path.slice(0, i));
    const n = g?.nodes.find((x) => x.id === path[i]);
    return n ? groupData(n).name : '?';
  });

  return (
    <div className="fx-graph" ref={ref}>
      <GraphCanvas
        nodes={gnodes} edges={gedges} view={view} onView={setView} grid={10}
        selectedNodes={new Set(sel.nodes)} selectedEdges={new Set(sel.edges)}
        onSelect={(nodes, edges) => setSel({ nodes, edges })}
        onMove={(pos) => editCur(t('effects.moveNodes'), (g) => {
          for (const q of pos) {
            if (q.id === GIN) (g as any).ginPos = { x: q.x, y: q.y };
            else if (q.id === GOUT) (g as any).goutPos = { x: q.x, y: q.y };
            else { const n = g.nodes.find((x) => x.id === q.id); if (n) { n.x = q.x; n.y = q.y; } }
          }
        })}
        onResizeNode={(id, w, h) => editCur(t('graph.resizeFrame'), (g) => { const n = g.nodes.find((x) => x.id === id); if (n) n.values = { ...n.values, width: w, height: h }; })}
        canConnect={(from, to) => {
          if (from.node === to.node) return t('graph.err.selfData');
          if (from.node === GIN && to.node === GOUT) return t('graph.err.typeMismatch');
          return compat(portType(from.node, from.port, 'out'), portType(to.node, to.port, 'in')) ? true : t('graph.err.typeMismatch');
        }}
        onConnect={connect}
        onDetachEdge={detach}
        onNodeDoubleClick={(id) => {
          const n = cur?.nodes.find((x) => x.id === id);
          if (n?.type === GROUP_NODE) setPath([...path, id]);
          else if (n?.type === FRAME_NODE) renameNode(id);
        }}
        onDropConnection={(from, world, screen) => {
          if (from.node === GIN || from.node === GOUT) return;
          openMenu(screen, menuItems(pickAt(world, from), (d) => (from.side === 'out' ? d.inputs : d.outputs).some((q) => !q.inlineOnly && (from.side === 'out' ? compat(from.type, q.type) : compat(q.type, from.type)))), { search: true });
        }}
        onCanvasDoubleClick={(world, screen) => openMenu(screen, menuItems(pickAt(world)), { search: true })}
        onContextMenu={(target, e, world) => {
          if (target.kind === 'canvas') openMenu(e as any, menuItems(pickAt(world)), { search: true });
          else if (target.kind === 'node' && target.id) openMenu(e as any, nodeMenu(target.id));
          else openMenu(e as any, [{ label: t('common.delete'), icon: 'trash', danger: true, onClick: deleteSel }]);
        }}
        onKeyDown={(e) => {
          const mod = e.metaKey || e.ctrlKey;
          if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSel(); }
          else if (mod && e.key.toLowerCase() === 'g' && e.shiftKey) { e.preventDefault(); for (const id of sel.nodes) if (cur?.nodes.find((x) => x.id === id)?.type === GROUP_NODE) ungroup(id); }
          else if (mod && e.key.toLowerCase() === 'g') { e.preventDefault(); makeGroup(); }
          else if (e.key === 'Escape' && inGroup) setPath(path.slice(0, -1));
          else if (e.key === 'f' && !mod) frameAll();
        }}
        portsCompatible={(a: GPort, b: GPort) => compat(a.type, b.type)}
        ariaLabel={p.ariaLabel}
      />
      {inGroup && (
        <div className="graph-crumbs">
          <button type="button" onClick={() => setPath([])}>{p.ariaLabel}</button>
          {groupNames.map((nm, i) => <span key={i}><Icon name="chevronRight" size={11} /><button type="button" className={cx(i === path.length - 1 && 'current')} onClick={() => setPath(path.slice(0, i + 1))}>{nm}</button></span>)}
        </div>
      )}
      <div className="graph-toolbar small">
        <Button small icon="plus" onClick={(e) => openMenu(e, menuItems(pickAt()), { search: true })}>{t('effects.addNode')}</Button>
        {sel.nodes.length > 1 && <IconButton icon="boxes" size={14} title={`${t('graph.makeGroup')} (⌘G)`} onClick={makeGroup} />}
        {isFx && p.probeKey && <IconButton icon={previewsOn ? 'eye' : 'eyeOff'} size={14} title={t('graph.previews')} onClick={() => setPreviewsOn(!previewsOn)} />}
        <IconButton icon="fit" size={14} title={t('graph.frameAll')} onClick={frameAll} />
        {p.toolbarExtra}
      </div>
    </div>
  );
}

export { removeMyNode };
export type { GroupPort };

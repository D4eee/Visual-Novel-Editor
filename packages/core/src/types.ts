/**
 * Unified project data model.
 *
 * Every persistent entity has a stable string id. Display names are never used
 * as references. Unknown fields (for example data written by a module that is
 * not installed right now) are preserved because the project is kept as plain
 * JSON and edited with copy-on-write updates that never drop keys.
 */

export type Id = string;

export const PROJECT_FORMAT = 'vne.project';
export const PROJECT_FORMAT_VERSION = 15;

export interface Project {
  format: typeof PROJECT_FORMAT;
  formatVersion: number;
  engineVersion: string;
  id: Id;
  name: string;
  created: string;
  modified: string;
  settings: ProjectSettings;
  chapters: Chapter[];
  nodes: Record<Id, StoryNode>;
  edges: StoryEdge[];
  variables: VariableDef[];
  characters: Character[];
  assets: Asset[];
  compositions: Composition[];
  effectGraphs: EffectGraph[];
  /** Transition graphs (2.1): drawn between two pages from the last frame, the next frame and the progress. */
  transitionGraphs?: EffectGraph[];
  behaviors: Behavior[];
  /** Modules this project depends on. */
  modules: ModuleDependency[];
  /** Project-level data owned by modules, keyed by module id. Never removed automatically. */
  extensions: Record<string, unknown>;
  /** Collectible items (Game module): picked up in scenes, kept in the inventory list. */
  items: ItemDef[];
  /** The list variable that is the player's inventory (holds item names). */
  inventoryVarId: Id | null;
  /** Languages the game is offered in and their translations (see localize.ts). */
  localization?: import('./localize').Localization;
  /** The team: people and roles, assignments and task status, comments (editor only; stripped from exported games). */
  team?: import('./team').TeamData;
  /** The manuscript: the story written as a script, linked to scenes and lines (editor only; stripped from exported games). */
  manuscript?: import('./manuscript').Manuscript;
  /** System screens designed in the editor (1.6); missing screens use the built-in ones. */
  ui?: import('./uiScreens').ProjectUI;
  /** The in-game encyclopedia (1.6). */
  codex?: import('./codex').Codex;
  /** Audio buses, effects and ducking (1.6). */
  mixer?: import('./mixer').MixerSettings;
  /** Achievements (1.6). */
  achievements?: import('./publish').Achievement[];
  /** Editor-only view state (stripped from exported games). */
  editor?: EditorState;
  [key: string]: unknown;
}

export interface EditorState {
  views?: Record<Id, { x: number; y: number; zoom: number }>;
  lastChapterId?: Id;
}

export interface ProjectSettings {
  title: string;
  version: string;
  author: string;
  identifier: string;
  description?: string;
  resolution: { width: number; height: number };
  window: {
    mode: 'windowed' | 'fullscreen' | 'borderless';
    resizable: boolean;
    width: number;
    height: number;
    allowFullscreenToggle: boolean;
  };
  iconAssetId?: Id | null;
  /** Characters per second for the typewriter effect. 0 = instant. */
  textSpeed: number;
  autoAdvanceDelay: number;
  textbox: TextboxStyle;
  titleScreen: { backgroundAssetId?: Id | null; musicAssetId?: Id | null; showTitle: boolean };
  /** The Extras menu of the title screen (1.5): gallery, music room, scene replay, endings and the route map. */
  extras?: ExtrasSettings;
  /** itch.io and Steam targets (1.6). */
  publish?: import('./publish').PublishSettings;
  defaultTransition: TransitionRef;
  [key: string]: unknown;
}

export interface TextboxStyle {
  position: 'bottom' | 'top' | 'center';
  height: number;
  margin: number;
  padding: number;
  background: string;
  borderColor: string;
  borderRadius: number;
  textColor: string;
  nameColor: string;
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  showPortrait: boolean;
  choiceBackground: string;
  choiceHover: string;
  choiceTextColor: string;
}

export interface ExtrasSettings {
  enabled: boolean;
  /** Images tagged "CG" (asset tags), unlocked when the player has seen them. */
  gallery: boolean;
  /** Audio tagged "BGM", unlocked when it has played. */
  music: boolean;
  /** Scenes marked "replayable", unlocked when visited. */
  replay: boolean;
  /** Ending nodes, unlocked when reached. */
  endings: boolean;
  /** A map of the story's scenes that fills in as they are visited. */
  routeMap: boolean;
  /** Locked entries: shown as "???" (default) or hidden. */
  locked: 'mystery' | 'hide';
}

export interface TransitionRef {
  /** A registered transition ("fade", "slide"…) or "graph" for a transition graph (2.1). */
  type: string;
  duration: number;
  params?: Record<string, unknown>;
  /** With type "graph": the graph in Project.transitionGraphs. */
  graphId?: Id;
}

export interface Chapter {
  id: Id;
  name: string;
  color?: string;
  /** Node that "begin current chapter" preview starts from. Optional; derived when absent. */
  entryNodeId?: Id | null;
  notes?: string;
}

export interface StoryNode<D = any> {
  id: Id;
  type: string;
  chapterId: Id;
  name: string;
  x: number;
  y: number;
  data: D;
  /** Module instances attached to this node. */
  modules: ModuleInstance[];
  color?: string;
  notes?: string;
}

export interface PortRef {
  node: Id;
  port: string;
}

export interface StoryEdge {
  id: Id;
  from: PortRef;
  to: PortRef;
  /** Transition used when the story goes along this connection (2.1); otherwise the next page's own. */
  transition?: TransitionRef | null;
}

export type VarType = 'number' | 'string' | 'boolean' | 'list';
/** Lists hold numbers, text and true/false values (not other lists). */
export type VarValue = number | string | boolean | ScalarValue[];
export type ScalarValue = number | string | boolean;

export interface VariableDef {
  id: Id;
  name: string;
  type: VarType;
  initial: VarValue;
  /** game: saved with progress; persistent: shared by all saves (e.g. unlocked endings). */
  scope: 'game' | 'persistent';
  description?: string;
}

/** A collectible item. The inventory list stores item names, so conditions read naturally: has("Key"). */
export interface ItemDef {
  id: Id;
  name: string;
  /** Icon shown in inventories (image asset). */
  assetId: Id | null;
  description?: string;
}

/** A custom parameter of an element (e.g. hp, maxHp of a health bar). Its value lives in props["param.<id>"]. */
export interface ParamDef {
  id: Id;
  name: string;
  type: 'number' | 'string' | 'boolean';
  initial: ScalarValue;
}

export interface Character {
  id: Id;
  name: string;
  color: string;
  portraits: Portrait[];
  description?: string;
  /** A skeleton of image parts (built in the Character studio or imported from Spine). */
  rig?: CharacterRig | null;
  /** Motions (rig keyframes or image sequences), played by character elements. */
  motions?: CharacterMotion[];
  /** Expressions: image swaps and small pose changes of rig parts (a portrait for others). */
  expressions?: CharacterExpression[];
  /** The motion that plays when nothing else does (idle). */
  defaultMotion?: Id | null;
  /** Lip sync (1.5): the mouth opens while this character's voice plays (or while their text types). */
  lipSync?: FaceSwap | null;
  /** Blinking (1.5): the eyes close for a moment every few seconds. */
  blink?: (FaceSwap & { every?: number }) | null;
}

/**
 * A face change by image swap: a rig part shows another of its images, or (characters without a
 * rig) a portrait is replaced by its paired portrait.
 */
export interface FaceSwap {
  enabled: boolean;
  /** Rig characters: the part (mouth or eyes) and the image it switches to. */
  part?: Id | null;
  attachment?: string | null;
  /** Characters with portraits: portrait id → the portrait shown instead (open mouth, closed eyes). */
  portraits?: Record<Id, Id>;
  /** Lip sync only: also move the mouth while text types when the line has no voice. */
  whileTyping?: boolean;
}

/**
 * A 2D skeleton: bones in a tree, image parts attached to bones, drawn in `parts` order.
 * Coordinates are pixels, y down; `origin` is where (0, 0) of the skeleton sits in the
 * width × height box (usually the feet).
 */
export interface CharacterRig {
  width: number;
  height: number;
  origin: { x: number; y: number };
  bones: RigBone[];
  parts: RigPart[];
  /** Where it came from (shown in the studio). */
  source?: 'editor' | 'spine';
}

export interface RigBone {
  id: Id;
  name: string;
  parent: Id | null;
  x: number;
  y: number;
  /** Degrees, clockwise. */
  rotation: number;
  scaleX: number;
  scaleY: number;
  length: number;
}

/** One image of a part, in its bone's space, centered on (x, y). */
export interface RigAttachment {
  name: string;
  assetId: Id | null;
  /** A piece of the image (texture atlases): packed rectangle, and the original size it was trimmed from. */
  region?: { x: number; y: number; w: number; h: number; rotated?: boolean; ox?: number; oy?: number; ow?: number; oh?: number } | null;
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  width: number;
  height: number;
}

export interface RigPart {
  id: Id;
  name: string;
  bone: Id | null;
  attachments: RigAttachment[];
  /** The attachment shown (by name); null shows nothing. */
  attachment: string | null;
  opacity: number;
}

/** A keyframed value of a bone (offsets from its rest pose) or a part. */
export interface RigTrack {
  target: 'bone' | 'part';
  id: Id;
  /** bone: x, y, rotation (added), scaleX, scaleY (multiplied); part: opacity, attachment. */
  prop: 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY' | 'opacity' | 'attachment';
  keys: { t: number; v: any; ease?: string }[];
}

export interface CharacterMotion {
  id: Id;
  name: string;
  kind: 'rig' | 'frames';
  /** Seconds. */
  duration: number;
  loop: boolean;
  tracks?: RigTrack[];
  /** Image-sequence motions: one image per frame. */
  frames?: Id[];
  fps?: number;
}

export interface CharacterExpression {
  id: Id;
  name: string;
  /** Rig parts: the image to show and opacity. */
  parts?: Record<Id, { attachment?: string | null; opacity?: number }>;
  /** Rig bones: offsets added to the pose (e.g. a head tilt). */
  bones?: Record<Id, { x?: number; y?: number; rotation?: number; scaleX?: number; scaleY?: number }>;
  /** Characters without a rig: the portrait this expression shows. */
  portraitId?: Id | null;
}

export interface Portrait {
  id: Id;
  name: string;
  assetId: Id | null;
}

export type AssetKind = 'image' | 'audio' | 'video' | 'font' | 'other';

export interface Asset {
  id: Id;
  name: string;
  kind: AssetKind;
  /** Path relative to the project folder, always with forward slashes. */
  path: string;
  size?: number;
  hash?: string;
  tags: string[];
  meta: { width?: number; height?: number; duration?: number; [k: string]: unknown };
  imported?: string;
}

export interface Composition {
  id: Id;
  name: string;
  width: number;
  height: number;
  layers: Layer[];
  /** The composition's own animation (keys and in/out points of its layers), played by each instance. */
  animation?: AnimationClip | null;
}

export interface Behavior {
  id: Id;
  name: string;
  body: Block[];
}

export interface ModuleDependency {
  id: string;
  version: string;
  enabled: boolean;
}

export interface ModuleInstance {
  id: Id;
  moduleId: string;
  /** Component type registered by the module, e.g. "com.example.inventory/sceneItems". */
  component: string;
  enabled: boolean;
  data: Record<string, unknown>;
}

/* ------------------------------------------------------------------ */
/* Scenes                                                              */
/* ------------------------------------------------------------------ */

export interface SceneData {
  number: string;
  background: string;
  layers: Layer[];
  animations: AnimationClip[];
  /* Dialogue lines and choices are layers since format 2 (see elements.ts). */
  scripts: ScriptStack[];
  /** Variables that exist only while the scene is playing. */
  localVariables: VariableDef[];
  transition: TransitionRef | null;
  hideTextbox: boolean;
  /** When there is no dialogue and no choices, how long the scene stays before continuing (0 = wait for click). */
  holdSeconds: number;
  /** Offered in the Extras menu's scene replay once visited (1.5). */
  replay?: boolean;
  /** Screen effect (2.1): an effect graph over the whole frame of this page (on the global page: every page). */
  post?: LayerEffect | null;
  [key: string]: unknown;
}

export interface Layer {
  id: Id;
  type: string;
  name: string;
  parentId: Id | null;
  visible: boolean;
  locked: boolean;
  props: Record<string, any>;
  effect?: LayerEffect | null;
  blend?: string;
  /** Bone deformation: the element bends with its bones (child elements of type core.bone). */
  deform?: LayerDeform | null;
  /** Geometry nodes: a graph that moves, copies and bends the element with math. */
  geometry?: GeoGraph | null;
  /** Free-form data for module-defined layers. */
  data?: Record<string, unknown>;
  /** Set on a group made by "Edit as layers" from a reusable composition, so it can update that composition. */
  sourceCompositionId?: Id;
  /** Custom parameters (Game module); values in props["param.<id>"]. */
  params?: ParamDef[];
  /** Global elements only: drawn in front of (default) or behind every page's own elements. */
  zone?: 'front' | 'back';
  /**
   * Parent element ("parent & link", like After Effects): this element moves, turns and scales
   * with it, and its position is measured from the parent's anchor point. Unlike a group, the
   * element keeps its own place in the layer order and its own opacity. Both must sit in the
   * same group (or both at the top level).
   */
  link?: Id | null;
  /** Set on the group a scene preset was loaded into (switching presets replaces it). */
  presetGroup?: Id;
  /** Tags (2.1): global scripts can react to every element with a tag, on any page. */
  tags?: string[];
  /**
   * 3D layer (2.2): the element has a depth (`z`, larger = farther) and turns around X and Y
   * (`rotationX`, `rotationY`); seen through a camera it is drawn in perspective.
   */
  threeD?: boolean;
  /**
   * Seen through a camera (2.2): `'screen'` stays fixed on the screen on top of the camera's
   * picture (text boxes, buttons…), `'world'` is filmed by the camera. Unset: the element type decides.
   */
  space?: 'screen' | 'world';
}

export type LayerEffect =
  | { kind: 'inline'; graph: EffectGraph }
  | { kind: 'ref'; graphId: Id; params: Record<string, number | string | boolean> };

export interface AnimationClip {
  id: Id;
  name: string;
  duration: number;
  loop: boolean;
  autoplay: boolean;
  tracks: Track[];
  media: MediaClip[];
  /**
   * In and out points of elements in this animation (After Effects-style layer bars): while
   * the animation plays, the element is shown only from `in` to `out` (seconds; `out` null =
   * to the end). Elements without an entry are shown the whole time.
   */
  spans?: Record<Id, ClipSpan>;
  /** Named points in time (editor aid: snapping and jumping). */
  markers?: { id: Id; t: number; label: string; color?: string }[];
  /** Part of the animation the editor previews and loops (editor only). */
  workArea?: { start: number; end: number } | null;
  /** Audio tracks made with 2.3.0's page timeline (still played; since 2.3.1 sound is edited in a video block's edit). */
  audioTracks?: AudioTrack[];
  /** Sound clips of those tracks (2.3.0). */
  audio?: AudioClipItem[];
}

/** In and out points of an element in an animation; fades cross-dissolve it in and out (2.3). */
export interface ClipSpan {
  in: number;
  out: number | null;
  /** Seconds to fade the element in after `in` (opacity), 2.3. */
  fadeIn?: number;
  /** Seconds to fade the element out before `out` (opacity), 2.3. */
  fadeOut?: number;
}

/** A timeline audio track (2.3). */
export interface AudioTrack {
  id: Id;
  name: string;
  /** Mixer bus the clips play through: bgm, sfx, voice, ambient or a project bus. */
  bus: string;
  /** Track volume, 0–2 (1 = unchanged). */
  volume?: number;
  mute?: boolean;
  solo?: boolean;
  /** Locked tracks can't be edited in the timeline. */
  lock?: boolean;
}

/**
 * A video edit (2.3.1), kept on a "play" block: video clips on one video track (each clip can
 * use any video file) and sound clips on audio tracks. Plays from 0 to its last clip.
 */
export interface MediaEdit {
  /** Video clips; their `trackId` is "V1". */
  video: AudioClipItem[];
  /** The video track: mute its sound, lock it. */
  videoTrack?: { mute?: boolean; lock?: boolean; volume?: number };
  audioTracks: AudioTrack[];
  audio: AudioClipItem[];
  markers?: { id: Id; t: number; label: string }[];
}

/** A clip of a file on a track: a sound on an audio track, or (2.3.1) a video clip of a video edit. */
export interface AudioClipItem {
  id: Id;
  trackId: Id;
  assetId: Id;
  /** Start on the timeline, seconds. */
  start: number;
  /** Seconds skipped at the start of the sound. */
  trimIn: number;
  /** Length on the timeline (seconds); null = to the end of the sound. */
  duration: number | null;
  /** Playback speed (1 = normal). */
  speed?: number;
  /** Clip volume, 0–2 (1 = unchanged). */
  gain?: number;
  fadeIn?: number;
  fadeOut?: number;
  /** Off clips stay on the timeline but don't play. */
  enabled?: boolean;
  /** Clips with the same link id are selected, moved and cut together. */
  linkId?: Id;
  /** Display name (defaults to the sound's name). */
  name?: string;
}

export interface Track {
  id: Id;
  layerId: Id;
  prop: string;
  keyframes: Keyframe[];
  /** Expression computing the value from time, the keyframed value and other elements (see runtime/trackExpr.ts). */
  expr?: string | null;
}

export interface Keyframe {
  id: Id;
  t: number;
  v: any;
  /** Interpolator id used from this keyframe to the next. */
  ease: string;
  /** Cubic bezier control points for the "bezier" interpolator. */
  bez?: [number, number, number, number];
}

export interface MediaClip {
  id: Id;
  layerId: Id;
  start: number;
  trimIn: number;
  duration: number | null;
  /** 2.3: playback speed (1 = normal). */
  speed?: number;
  /** 2.3: volume of this clip, 0–2 (multiplies the element's volume). */
  gain?: number;
  /** 2.3: fade the sound (and a video's picture) in / out, seconds. */
  fadeIn?: number;
  fadeOut?: number;
  /** 2.3: off clips don't play. */
  enabled?: boolean;
  /** 2.3: clips with the same link id are selected, moved and cut together. */
  linkId?: Id;
}

export interface DialogueLine {
  id: Id;
  speakerId: Id | null;
  speakerName?: string;
  portraitId?: Id | null;
  text: string;
  voiceAssetId?: Id | null;
  /** The voice file name this line is recorded as (Voice manager, 1.5), e.g. "c1-s03-012". */
  voiceKey?: string;
  /** A note for the voice actor (how to say it). */
  voiceNote?: string;
  /** Seconds to wait before auto-advancing; 0 = wait for player. */
  auto?: number;
}

export interface Choice {
  id: Id;
  text: string;
  condition: Expr | null;
  /** If true the choice starts hidden and is revealed by a script. */
  hidden: boolean;
  /** What to do when the condition is false. */
  unavailable: 'hide' | 'disable';
  effects: VarOp[];
  /** Optional animation played before leaving the scene. */
  animationId?: Id | null;
  /** Only offered when the inventory holds this item (by name); `consumeItem` takes it away when picked. */
  requiresItem?: string | null;
  consumeItem?: boolean;
}

export interface VarOp {
  varId: Id;
  op: 'set' | 'add' | 'sub' | 'toggle';
  value: VarValue;
}

/* ------------------------------------------------------------------ */
/* Visual scripting                                                    */
/* ------------------------------------------------------------------ */

export interface ScriptStack {
  id: Id;
  x: number;
  y: number;
  enabled: boolean;
  hat: Block;
  body: Block[];
  /** Global page only (2.1): keep running from page to page instead of starting again on each page. */
  persist?: boolean;
}

export interface Block {
  id: Id;
  type: string;
  args: Record<string, ArgValue>;
  body?: Block[];
  else?: Block[];
}

export type ArgValue = VarValue | null | Expr | BlockRef;

/* ------------------------------------------------------------------ */
/* Expressions (shared by conditions, choices, scripts and events)    */
/* ------------------------------------------------------------------ */

export type Expr =
  | { k: 'lit'; v: VarValue }
  | { k: 'var'; id: Id }
  | { k: 'op'; op: BinaryOp; a: Expr; b: Expr }
  | { k: 'not'; a: Expr }
  | { k: 'fn'; fn: string; args: Expr[] };

/**
 * A reporter or boolean block placed in another block's slot (Scratch-style).
 * Stored as the slot's value; evaluated when the outer block runs.
 */
export interface BlockRef { k: 'block'; block: Block }

export function isBlockRef(v: unknown): v is BlockRef {
  return !!v && typeof v === 'object' && (v as any).k === 'block' && !!(v as any).block && typeof (v as any).block.type === 'string';
}

export type BinaryOp =
  | '+' | '-' | '*' | '/' | '%'
  | '==' | '!=' | '<' | '<=' | '>' | '>='
  | 'and' | 'or' | 'contains' | 'startsWith' | 'join';

/* ------------------------------------------------------------------ */
/* Procedural effect graphs                                            */
/* ------------------------------------------------------------------ */

/** Bone deformation settings of an element. */
export interface LayerDeform {
  /** Each bone's matrix (element space) when the bones were bound; empty: not bound. */
  bind?: Record<Id, number[]> | null;
  /** Mesh cells across the element (more: smoother bends). */
  grid?: number;
  /** How sharply a bone's influence falls off with distance (higher: more local). */
  falloff?: number;
  /** Room around the element for bends that leave its box (px). */
  pad?: number;
  /** Show the mesh in the editor. */
  showMesh?: boolean;
}

/** Geometry nodes of an element (same node / edge shapes as effect graphs). */
export interface GeoGraph {
  nodes: EffectNode[];
  edges: EffectEdge[];
}

export interface EffectGraph {
  id: Id;
  name: string;
  /** What the graph is for (2.1); effect graphs without it are element effects. */
  kind?: 'effect' | 'transition' | 'post';
  /** Built-in preset the graph was made from (transition presets are added once per project). */
  presetId?: string;
  nodes: EffectNode[];
  edges: EffectEdge[];
  params: EffectParam[];
}

export interface EffectNode {
  id: Id;
  type: string;
  x: number;
  y: number;
  values: Record<string, any>;
}

export interface EffectEdge {
  id: Id;
  from: PortRef;
  to: PortRef;
}

export interface EffectParam {
  id: Id;
  name: string;
  type: 'number' | 'color' | 'boolean';
  default: any;
  min?: number;
  max?: number;
}

/* ------------------------------------------------------------------ */
/* Built-in node data                                                  */
/* ------------------------------------------------------------------ */

export interface EventData {
  actions: Block[];
}

export interface ConditionData {
  expr: Expr | null;
}

export interface JumpData {
  number: number;
}

export interface EndingData {
  label: string;
  behavior: 'title' | 'restart' | 'quit';
  message: string;
  /** Persistent variable set to true when the ending is reached (for ending galleries). */
  unlockVarId?: Id | null;
  /** Achievement unlocked when the ending is reached (1.6). */
  achievementId?: Id | null;
}

export interface RandomData {
  branches: { id: Id; label: string; weight: number }[];
}

export interface WaitData {
  seconds: number;
}

/** A transition node in the story graph (2.1.1): the next page opens with this transition. `null` = no change. */
export interface TransitionNodeData {
  transition: TransitionRef | null;
}

export interface CommentData {
  text: string;
  width: number;
  height: number;
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

export type IssueSeverity = 'error' | 'warning' | 'info';

export interface Issue {
  severity: IssueSeverity;
  code: string;
  /** i18n key with {param} placeholders. */
  message: string;
  params?: Record<string, string | number>;
  target?: IssueTarget;
}

export interface IssueTarget {
  nodeId?: Id;
  chapterId?: Id;
  layerId?: Id;
  assetId?: Id;
  moduleId?: string;
  edgeId?: Id;
}

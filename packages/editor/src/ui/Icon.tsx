import * as L from 'react-icons/lu';
import type { IconType } from 'react-icons';

/** Icon names used across the editor, mapped to Lucide icons (react-icons/lu). */
const MAP: Record<string, IconType> = {
  play: L.LuPlay, pause: L.LuPause, stop: L.LuSquare, scene: L.LuClapperboard, bolt: L.LuZap, branch: L.LuGitBranch, dice: L.LuDices,
  clock: L.LuClock3, jumpIn: L.LuLogIn, jumpOut: L.LuLogOut, flag: L.LuFlag, note: L.LuStickyNote, module: L.LuPuzzle, plus: L.LuPlus,
  minus: L.LuMinus, close: L.LuX, check: L.LuCheck, trash: L.LuTrash2, copy: L.LuCopy, paste: L.LuClipboardPaste, duplicate: L.LuCopyPlus,
  eye: L.LuEye, eyeOff: L.LuEyeOff, lock: L.LuLock, unlock: L.LuLockOpen, folder: L.LuFolder, folderOpen: L.LuFolderOpen, file: L.LuFile,
  image: L.LuImage, user: L.LuUser, users: L.LuUsers, type: L.LuType, square: L.LuSquare, button: L.LuRectangleHorizontal, target: L.LuCrosshair,
  film: L.LuFilm, music: L.LuMusic, layers: L.LuLayers, sparkles: L.LuSparkles, search: L.LuSearch, settings: L.LuSettings, export: L.LuPackage,
  undo: L.LuUndo2, redo: L.LuRedo2, save: L.LuSave, chevronDown: L.LuChevronDown, chevronRight: L.LuChevronRight, chevronLeft: L.LuChevronLeft,
  chevronUp: L.LuChevronUp, grip: L.LuGripVertical, more: L.LuEllipsis, book: L.LuBookOpen, workflow: L.LuWorkflow, variable: L.LuVariable,
  database: L.LuDatabase, warning: L.LuTriangleAlert, error: L.LuCircleAlert, info: L.LuInfo, globe: L.LuGlobe, keyframe: L.LuDiamond,
  record: L.LuCircleDot, repeat: L.LuRepeat, timeline: L.LuChartNoAxesGantt, script: L.LuBlocks, wand: L.LuWandSparkles, message: L.LuMessageSquareText,
  list: L.LuList, choice: L.LuListChecks, upload: L.LuUpload, download: L.LuDownload, link: L.LuLink, unlink: L.LuUnlink, refresh: L.LuRefreshCw, maximize: L.LuMaximize2,
  fit: L.LuScan, grid: L.LuGrid3X3, magnet: L.LuMagnet, home: L.LuHouse, logo: L.LuFeather, bug: L.LuBug, keyboard: L.LuKeyboard,
  arrowUp: L.LuArrowUp, arrowDown: L.LuArrowDown, arrowRight: L.LuArrowRight, panel: L.LuPanelRight, panelLeft: L.LuPanelLeft, palette: L.LuPalette,
  sliders: L.LuSlidersHorizontal, monitor: L.LuMonitor, apple: L.LuLaptop, windows: L.LuAppWindow, web: L.LuGlobe, external: L.LuExternalLink,
  power: L.LuPower, box: L.LuBox, hash: L.LuHash, text: L.LuTextCursorInput, quote: L.LuQuote, crop: L.LuCrop, anchor: L.LuAnchor, magic: L.LuWand,
  filter: L.LuFilter, curve: L.LuSpline, command: L.LuCommand, skipBack: L.LuSkipBack, star: L.LuStar,
  bookmark: L.LuBookmark, bookmarkPlus: L.LuBookmarkPlus, library: L.LuLibrary, login: L.LuLogIn, logout: L.LuLogOut, bell: L.LuBell, geoNodes: L.LuWorkflow, spline: L.LuSpline, boxes: L.LuBoxes, bone: L.LuBone, smile: L.LuSmile, swap: L.LuArrowLeftRight, motion: L.LuPersonStanding, rotate: L.LuRotateCw, move: L.LuMove,
  game: L.LuGamepad2, backpack: L.LuBackpack, sprite: L.LuGalleryHorizontal, gem: L.LuGem, inherit: L.LuCornerDownRight, tag: L.LuTag,
  images: L.LuImages, listOrdered: L.LuListOrdered, paused: L.LuCirclePause, stack: L.LuSquareStack,
  bot: L.LuBot, send: L.LuSend, stopwatch: L.LuTimer, graph: L.LuChartSpline, marker: L.LuMapPin, path: L.LuRoute, parent: L.LuLink2,
  stepForward: L.LuStepForward, stepBack: L.LuStepBack, sparkle: L.LuSparkle, chat: L.LuMessagesSquare, key: L.LuKeyRound, sun: L.LuSun, moon: L.LuMoon,
  boxSelect: L.LuSquareDashedMousePointer, pointer: L.LuMousePointer2, plug: L.LuPlug, textSize: L.LuALargeSmall, brush: L.LuPaintbrush,
  mixer: L.LuSlidersVertical, uiDesign: L.LuLayoutTemplate, rocket: L.LuRocket, gauge: L.LuGauge, codex: L.LuBookA,
  manuscript: L.LuNotebookPen, routes: L.LuRoute, mic: L.LuMicVocal, gallery: L.LuGalleryVerticalEnd, trophy: L.LuTrophy, map: L.LuMap,
  bold: L.LuBold, italic: L.LuItalic, focus: L.LuFocus, columns: L.LuColumns2, replace: L.LuReplace, fileIn: L.LuFileInput, fileOut: L.LuFileOutput,
  compare: L.LuGitCompare, shrink: L.LuShrink, penLine: L.LuPenLine,
  transition: L.LuBlend, screenFx: L.LuMonitorPlay, dot: L.LuCircleDot, frame: L.LuFrame, tags: L.LuTags, shapes: L.LuShapes, enter: L.LuCornerDownRight, edit: L.LuPencil, lottie: L.LuShapes, lut: L.LuPalette, aperture: L.LuAperture, cube: L.LuBox, rotate3d: L.LuRotate3D, move3d: L.LuMove3D, switchCamera: L.LuSwitchCamera, guides: L.LuScanEye, crosshair: L.LuCrosshair, video: L.LuVideo, zoomIn: L.LuZoomIn, zoomOut: L.LuZoomOut, arrowLeft: L.LuArrowLeft, scissors: L.LuScissors, layout: L.LuLayoutDashboard, slip: L.LuMoveHorizontal, solo: L.LuHeadphones, volume: L.LuVolume2, volumeOff: L.LuVolumeX, skipForward: L.LuSkipForward, ripple: L.LuArrowRightFromLine, roll: L.LuBetweenVerticalStart, slide: L.LuChevronsLeftRight, float: L.LuPictureInPicture2, fade: L.LuTrendingUp, cue: L.LuFlagTriangleRight, split: L.LuSquareSplitHorizontal, panels: L.LuPanelsTopLeft, fitWidth: L.LuUnfoldHorizontal,
  kanban: L.LuSquareKanban, comment: L.LuMessageSquare, userCog: L.LuUserCog, inbox: L.LuInbox, userPlus: L.LuUserPlus, history: L.LuHistory, circleCheck: L.LuCircleCheck,
  workArea: L.LuChevronsLeftRight, languages: L.LuLanguages, textbox: L.LuTextCursorInput, help: L.LuCircleHelp, fileText: L.LuFileText, imagePlus: L.LuImagePlus, camera: L.LuCamera, wave: L.LuAudioWaveform, sigma: L.LuSigma, package: L.LuPackage, toIn: L.LuArrowLeftToLine, toOut: L.LuArrowRightToLine, brain: L.LuBrain,
};

export function Icon({ name, size = 16, className, title }: { name: string; size?: number; className?: string; title?: string }) {
  const C = MAP[name] || L.LuCircle;
  return <C size={size} className={className} aria-hidden={title ? undefined : true} title={title} />;
}

export function hasIcon(name: string): boolean {
  return name in MAP;
}

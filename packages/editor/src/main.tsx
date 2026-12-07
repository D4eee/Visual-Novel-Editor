import { createRoot } from 'react-dom/client';
import { App } from './App';
import { store } from './state/store';
import './styles.css';
import { installTooltips } from './ui/Tooltip';
import { applyPrefs, setPrefs } from './state/prefs';
import { call } from './host';
import { runTool, mcpTools, TOOL_NAMES } from './ai/tools';
import { chatFor } from './ai/agent';
import * as VneRuntime from '@vne/runtime';
import * as VneCore from '@vne/core';

// Used by module mount contexts and a few non-React helpers.
(globalThis as any).__vneStore = store;
(globalThis as any).__vneT = (k: string, p?: any) => store.t(k, p);
// The host API (for automated tests and debugging from the console).
(globalThis as any).__vneCall = call;
// The AI assistant's editor tools on the open project (for automated tests).
(globalThis as any).__vneRunTool = (name: string, input: any) => (store.session ? runTool(store.session, name, input, 'Test') : Promise.reject(new Error('No project is open')));
// The assistant's conversation for the open project (for automated tests of the agent loop).
(globalThis as any).__vneChat = () => chatFor(store.session);
// Their MCP-shaped definitions (for documentation snapshots, see docs/mcp/AI.md).
(globalThis as any).__vneTools = (readOnly = false) => mcpTools(readOnly).map((t) => ({ ...t, readOnly: TOOL_NAMES.find((x) => x.name === t.name)?.readOnly || false }));

// Runtime and core functions (for automated tests of effect nodes and transitions, 2.1).
(globalThis as any).__vneRT = VneRuntime;
(globalThis as any).__vneCore = VneCore;

installTooltips();
// Editor preferences (for automated screenshots of themes).
(globalThis as any).__vneSetPrefs = setPrefs;
applyPrefs();

async function boot() {
  const root = createRoot(document.getElementById('root')!);
  try {
    await store.init();
  } catch (err) {
    console.error(err);
  }
  root.render(<App />);
  // Reopen the last project after a crash-reload or when asked by URL.
  const params = new URLSearchParams(location.search);
  const open = params.get('open');
  if (open) await store.openProject(open);
}

boot();

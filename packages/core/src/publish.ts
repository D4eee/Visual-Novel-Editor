/**
 * Achievements and publishing (1.6). Achievements are unlocked by a block or by reaching an
 * ending, shown to the player, and passed to Steam when the game runs with a Steam bridge.
 * Publishing settings hold the itch.io target and the Steam app and depot ids.
 */
import type { Id, Project } from './types';

export interface Achievement {
  id: Id;
  name: string;
  description: string;
  assetId?: Id | null;
  /** Shown as "???" until unlocked. */
  hidden: boolean;
  /** The API name of the achievement on Steam (defaults to the id). */
  steamName?: string;
}

export interface PublishSettings {
  itch?: { target: string; channels: { web?: string; mac?: string; win?: string; linux?: string } };
  steam?: { appId: string; depots: { web?: string; mac?: string; win?: string; linux?: string }; description?: string };
  /** Export compression (editor): WebP pictures and Opus audio. */
  compress?: { images: boolean; quality: number; maxSize: number; audio: boolean; bitrate: number };
}

export function achievementsOf(p: Project): Achievement[] {
  const a = (p as any).achievements;
  return Array.isArray(a) ? a : [];
}

export const steamApiName = (a: Achievement) => (a.steamName || a.id).replace(/[^A-Za-z0-9_]/g, '_').toUpperCase();

/** A list for the Steamworks partner site: API name, name, description, hidden. */
export function achievementsCsv(p: Project): string {
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const rows = ['API name,Display name,Description,Hidden'];
  for (const a of achievementsOf(p)) rows.push([steamApiName(a), a.name, a.description, a.hidden ? '1' : '0'].map(cell).join(','));
  return rows.join('\r\n') + '\r\n';
}

/** SteamPipe build scripts (app_build and one depot_build per platform folder). */
export function steamBuildScripts(p: Project, platforms: ('web' | 'mac' | 'win' | 'linux')[]): Record<string, string> {
  const s = (p.settings as any).publish?.steam as PublishSettings['steam'] | undefined;
  const appId = s?.appId || '0';
  const out: Record<string, string> = {};
  const depots: string[] = [];
  for (const pf of platforms) {
    const depot = s?.depots?.[pf];
    if (!depot) continue;
    depots.push(`\t\t"${depot}" "depot_build_${depot}.vdf"`);
    out[`scripts/depot_build_${depot}.vdf`] = `"DepotBuildConfig"\n{\n\t"DepotID" "${depot}"\n\t"ContentRoot" "../content/${pf}/"\n\t"FileMapping"\n\t{\n\t\t"LocalPath" "*"\n\t\t"DepotPath" "."\n\t\t"recursive" "1"\n\t}\n}\n`;
  }
  out[`scripts/app_build_${appId}.vdf`] = `"AppBuild"\n{\n\t"AppID" "${appId}"\n\t"Desc" "${(s?.description || `${p.settings.title || p.name} ${p.settings.version || ''}`.trim()).replace(/"/g, "'")}"\n\t"BuildOutput" "../output/"\n\t"ContentRoot" "../content/"\n\t"SetLive" ""\n\t"Depots"\n\t{\n${depots.join('\n')}\n\t}\n}\n`;
  return out;
}

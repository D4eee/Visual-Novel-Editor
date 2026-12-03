/** The editor's icon as chosen in Settings › Appearance (2.0). */
import { usePrefs, iconUrl } from '../state/prefs';

export function AppIcon({ className }: { className?: string }) {
  const p = usePrefs();
  return <img className={className} src={iconUrl(p)} alt="" draggable={false} />;
}

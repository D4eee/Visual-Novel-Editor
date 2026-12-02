/**
 * Mixer (1.6): buses with volume, mute, effects and a player slider; the master bus; music
 * ducking under voices; listening to an audio file through the mix; and offline VST3
 * processing through Plugalyzer.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AudioFx, MixBus, MixerSettings, Asset } from '@vne/core';
import { BUILTIN_FX, mixerOf, gainToDb, dbToGain, newId, deepClone } from '@vne/core';
import { MixGraph } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { useSession, useT, store } from '../state/store';
import { getPrefs } from '../state/prefs';
import { Modal } from '../ui/Modal';
import { Icon } from '../ui/Icon';
import { Button, Field, IconButton, NumberInput, Select, TextInput, Toggle, cx } from '../ui/controls';
import { openMenu, MenuItem } from '../ui/Menu';
import { call } from '../host';
import { fetchBytes, decodeAudio, encodeWav, toBase64 } from './audioCodec';

type FxParam = { key: string; label: string; min: number; max: number; step: number; default: number; unit?: string; options?: string[] };

function fxDefs(session: ProjectSession): { type: string; label: string; params: FxParam[]; module?: boolean }[] {
  return [
    ...BUILTIN_FX,
    ...session.engine.audioEffects.list().map((d) => ({ type: d.id, label: d.label, params: d.params, module: true })),
  ];
}

function updMixer(session: ProjectSession, label: string, fn: (m: MixerSettings) => void, merge?: string): void {
  session.update(label, (d) => { const m = deepClone(mixerOf(d)); fn(m); (d as any).mixer = m; }, merge ? { mergeKey: merge } : undefined);
}

export function MixerDialog({ session, onClose }: { session: ProjectSession; onClose: () => void }) {
  useSession(session);
  const t = useT();
  const m = mixerOf(session.project);
  const [vst, setVst] = useState(false);
  const addBus = async () => {
    const name = await store.prompt(t('mixer.addBus'), t('common.name'), t('mixer.newBus'));
    if (!name?.trim()) return;
    const id = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || newId('bus');
    updMixer(session, t('mixer.addBus'), (x) => { x.buses.push({ id: x.buses.some((b) => b.id === id) ? newId('bus') : id, name: name.trim(), volume: 1, muted: false, effects: [], player: true }); });
  };
  return (
    <Modal title={t('mixer.title')} icon={<Icon name="mixer" size={16} />} width={1000} className="mixer-modal" onClose={onClose}
      footer={<>
        <Button small icon="wave" kind="ghost" onClick={() => setVst(true)}>{t('vst.open')}</Button>
        <span className="grow" />
        <Button kind="primary" onClick={onClose}>{t('common.done')}</Button>
      </>}>
      <div className="mixer">
        <div className="mixer-strips">
          {m.buses.map((b) => <Strip key={b.id} session={session} bus={b} />)}
          <button type="button" className="mixer-add" onClick={addBus} title={t('mixer.addBusHint')}><Icon name="plus" size={18} /><span>{t('mixer.addBus')}</span></button>
          <Strip session={session} master />
        </div>
        <div className="mixer-side">
          <section>
            <h4>{t('mixer.duck')}</h4>
            <Toggle value={m.duck.enabled} onChange={(v) => updMixer(session, t('mixer.edit'), (x) => { x.duck.enabled = v; })} label={t('mixer.duckOn')} title={t('mixer.duckHint')} />
            {m.duck.enabled && <>
              <Field label={t('mixer.duckAmount')}><NumberInput value={m.duck.amount} min={-40} max={0} step={1} unit="dB" onChange={(v) => updMixer(session, t('mixer.edit'), (x) => { x.duck.amount = v; }, 'mix-duck-a')} /></Field>
              <Field label={t('mixer.duckRelease')}><NumberInput value={m.duck.release} min={0.05} max={4} step={0.05} unit="s" onChange={(v) => updMixer(session, t('mixer.edit'), (x) => { x.duck.release = v; }, 'mix-duck-r')} /></Field>
            </>}
          </section>
          <Audition session={session} />
          <p className="muted small">{t('mixer.note')}</p>
        </div>
      </div>
      {vst && <VstDialog session={session} onClose={() => setVst(false)} />}
    </Modal>
  );
}

function Strip({ session, bus, master }: { session: ProjectSession; bus?: MixBus; master?: boolean }) {
  const t = useT();
  const m = mixerOf(session.project);
  const volume = master ? m.master.volume : bus!.volume;
  const effects = master ? m.master.effects : bus!.effects;
  const builtin = !!bus && ['bgm', 'sfx', 'voice', 'ambient'].includes(bus.id);
  const [open, setOpen] = useState<string | null>(null);
  const edit = (fn: (target: { volume: number; effects: AudioFx[]; muted?: boolean } & Partial<MixBus>) => void, merge?: string) =>
    updMixer(session, t('mixer.edit'), (x) => { const target: any = master ? x.master : x.buses.find((y) => y.id === bus!.id); if (target) fn(target); }, merge);
  const defs = fxDefs(session);
  const addFx = (e: React.MouseEvent) => openMenu(e, defs.map((d) => ({
    label: t(d.label), icon: d.module ? 'module' : 'wave',
    onClick: () => { const id = newId('fx'); edit((x) => { x.effects.push({ id, type: d.type, enabled: true, params: Object.fromEntries(d.params.map((p) => [p.key, p.options ? p.options[p.default] ?? p.options[0] : p.default])) }); }); setOpen(id); },
  } as MenuItem)));
  const db = gainToDb(volume);
  return (
    <div className={cx('mixer-strip', master && 'master', bus?.muted && 'muted')}>
      <div className="strip-head">
        {master || builtin ? <b title={bus?.id}>{master ? t('mixer.master') : t(`audio.${bus!.id}`)}</b>
          : <TextInput value={bus!.name} onChange={(v) => edit((x) => { x.name = v.trim() || x.name; })} ariaLabel={t('common.name')} />}
        {!master && !builtin && <IconButton icon="trash" size={12} title={t('mixer.removeBus')} onClick={() => updMixer(session, t('mixer.removeBus'), (x) => { x.buses = x.buses.filter((y) => y.id !== bus!.id); })} />}
      </div>
      <div className="strip-fx">
        {effects.map((fx, i) => {
          const d = defs.find((x) => x.type === fx.type);
          return (
            <div key={fx.id} className={cx('fx', !fx.enabled && 'off', open === fx.id && 'open')}>
              <div className="fx-head" onClick={() => setOpen(open === fx.id ? null : fx.id)}>
                <input type="checkbox" checked={fx.enabled} onClick={(e) => e.stopPropagation()} onChange={(e) => edit((x) => { x.effects[i].enabled = e.target.checked; })} aria-label={t('mixer.fxOn')} />
                <span className="grow ellipsis">{d ? t(d.label) : `${fx.type} ⚠`}</span>
                <IconButton icon="more" size={12} title={t('common.more')} onClick={(e) => { e.stopPropagation(); openMenu(e, [
                  { label: t('mixer.moveUp'), icon: 'arrowUp', disabled: i === 0, onClick: () => edit((x) => { [x.effects[i - 1], x.effects[i]] = [x.effects[i], x.effects[i - 1]]; }) },
                  { label: t('mixer.moveDown'), icon: 'arrowDown', disabled: i === effects.length - 1, onClick: () => edit((x) => { [x.effects[i + 1], x.effects[i]] = [x.effects[i], x.effects[i + 1]]; }) },
                  { separator: true },
                  { label: t('common.delete'), icon: 'trash', danger: true, onClick: () => edit((x) => { x.effects.splice(i, 1); }) },
                ]); }} />
              </div>
              {open === fx.id && d && (
                <div className="fx-params">
                  {d.params.map((p) => (
                    <label key={p.key} className="fx-param">
                      <span>{t(p.label)}</span>
                      {p.options
                        ? <Select value={String(fx.params[p.key] ?? p.options[p.default] ?? p.options[0])} onChange={(v) => edit((x) => { x.effects[i].params[p.key] = v; })} options={p.options.map((o) => ({ value: o, label: t(`fx.opt.${o}`) }))} />
                        : <NumberInput value={Number(fx.params[p.key] ?? p.default)} min={p.min} max={p.max} step={p.step} unit={p.unit} onChange={(v) => edit((x) => { x.effects[i].params[p.key] = v; }, `fx-${fx.id}-${p.key}`)} />}
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        <button type="button" className="fx-add" onClick={addFx}><Icon name="plus" size={12} /> {t('mixer.addFx')}</button>
      </div>
      <div className="strip-fader">
        <input type="range" className="fader" min={0} max={2} step={0.01} value={volume} aria-label={t('mixer.volume')}
          onChange={(e) => edit((x) => { x.volume = Number(e.target.value); }, `mix-vol-${bus?.id || 'master'}`)}
          onDoubleClick={() => edit((x) => { x.volume = 1; })} />
        <span className="fader-db">{db <= -60 ? '−∞' : `${db > 0 ? '+' : ''}${db.toFixed(1)}`} dB</span>
      </div>
      <div className="strip-foot">
        {!master && <button type="button" className={cx('strip-btn', bus!.muted && 'on')} onClick={() => edit((x) => { x.muted = !x.muted; })} title={t('mixer.mute')}>M</button>}
        {!master && <button type="button" className={cx('strip-btn', bus!.player && 'on')} onClick={() => edit((x) => { x.player = !x.player; })} title={t('mixer.playerHint')}><Icon name="sliders" size={11} /></button>}
      </div>
    </div>
  );
}

/** Play a file through the current mix (rebuilt when the mix changes). */
function Audition({ session }: { session: ProjectSession }) {
  const t = useT();
  const p = session.project;
  const audio = p.assets.filter((a) => a.kind === 'audio');
  const m = mixerOf(p);
  const [assetId, setAssetId] = useState<string>(() => audio[0]?.id || '');
  const [bus, setBus] = useState('bgm');
  const [playing, setPlaying] = useState(false);
  const el = useRef<HTMLAudioElement | null>(null);
  const graph = useRef<MixGraph | null>(null);
  const key = JSON.stringify(m);
  const stop = () => { el.current?.pause(); el.current = null; graph.current?.dispose(); graph.current = null; setPlaying(false); };
  const start = () => {
    stop();
    const a = p.assets.find((x) => x.id === assetId);
    if (!a) return;
    const audioEl = new Audio();
    audioEl.crossOrigin = 'anonymous';
    audioEl.src = session.assetUrl(a);
    audioEl.loop = true;
    const g = new MixGraph(m, undefined, (type) => session.engine.audioEffects.get(type));
    g.connect(audioEl, bus);
    g.ctx.resume().catch(() => {});
    audioEl.play().catch(() => {});
    el.current = audioEl; graph.current = g;
    setPlaying(true);
  };
  // Rebuild while listening so changes are heard.
  useEffect(() => { if (playing) { const at = el.current?.currentTime || 0; start(); if (el.current) el.current.currentTime = at; } }, [key, bus]);
  useEffect(() => stop, []);
  return (
    <section>
      <h4>{t('mixer.listen')}</h4>
      <Select value={assetId} onChange={setAssetId} options={audio.map((a) => ({ value: a.id, label: a.name }))} placeholder={t('mixer.noAudio')} />
      <div className="row-inline">
        <Select value={bus} onChange={setBus} options={m.buses.map((b) => ({ value: b.id, label: ['bgm', 'sfx', 'voice', 'ambient'].includes(b.id) ? t(`audio.${b.id}`) : b.name }))} />
        <Button small icon={playing ? 'stop' : 'play'} disabled={!assetId} onClick={() => (playing ? stop() : start())}>{t(playing ? 'mixer.stop' : 'mixer.play')}</Button>
      </div>
      {playing && m.duck.enabled && <Button small kind="ghost" onClick={() => { graph.current?.voice(true); setTimeout(() => graph.current?.voice(false), 2000); }}>{t('mixer.testDuck')}</Button>}
    </section>
  );
}

/* ------------------------------------------------------------------ VST3 (offline, Plugalyzer) */

interface Step { plugin: string; name: string; params: [string, string][]; preset: string; known?: { index: number; name: string; detail: string }[] }

export function VstDialog({ session, assetId: initial, onClose }: { session: ProjectSession; assetId?: string; onClose: () => void }) {
  useSession(session);
  const t = useT();
  const p = session.project;
  const audio = p.assets.filter((a) => a.kind === 'audio');
  const [assetId, setAssetId] = useState(initial || audio[0]?.id || '');
  const [plugins, setPlugins] = useState<{ name: string; path: string }[] | null>(null);
  const [chain, setChain] = useState<Step[]>(() => { try { return JSON.parse(localStorage.getItem('vne.vst.chain') || '[]'); } catch { return []; } });
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState('');
  const tool = getPrefs().plugalyzerPath || 'plugalyzer';
  useEffect(() => { call('vst.scan', { extra: getPrefs().vst3Folders }).then(setPlugins).catch(() => setPlugins([])); }, []);
  useEffect(() => { try { localStorage.setItem('vne.vst.chain', JSON.stringify(chain.map(({ known, ...s }) => s))); } catch { /* ignore */ } }, [chain]);
  const set = (i: number, fn: (s: Step) => void) => setChain((c) => c.map((s, j) => { if (j !== i) return s; const x = { ...s, params: [...s.params] }; fn(x); return x; }));
  const addPlugin = (e: React.MouseEvent) => openMenu(e, [
    ...(plugins || []).map((pl) => ({ label: pl.name, icon: 'plug', onClick: () => setChain((c) => [...c, { plugin: pl.path, name: pl.name, params: [], preset: '' }]) } as MenuItem)),
    ...(plugins && !plugins.length ? [{ label: t('vst.noneFound'), disabled: true } as MenuItem] : []),
    { separator: true },
    { label: t('vst.pickFile'), icon: 'folderOpen', onClick: async () => { const f = await store.pickFiles(t('vst.pickFile'), [{ name: 'VST3', extensions: ['vst3'] }]); if (f?.[0]) setChain((c) => [...c, { plugin: f[0], name: f[0].split(/[\\/]/).pop()!.replace(/\.vst3$/i, ''), params: [], preset: '' }]); } },
  ], { search: (plugins?.length || 0) > 10 });
  const listParams = async (i: number) => {
    try { const r = await call('vst.params', { tool, plugin: chain[i].plugin }); set(i, (s) => { s.known = r.params; }); if (!r.params.length) setLog(r.raw); }
    catch (e: any) { setLog(String(e?.message || e)); }
  };
  const run = async () => {
    const a = p.assets.find((x) => x.id === assetId);
    if (!a || !chain.length) return;
    setBusy(true); setLog(t('vst.decoding'));
    try {
      const buf = await decodeAudio(await fetchBytes(session.assetUrl(a)));
      const wav = encodeWav(buf);
      setLog(t('vst.running', { n: chain.length }));
      const r: { asset: Asset | null; log: string } = await call('vst.process', {
        tool, path: session.path, wavBase64: toBase64(wav), name: `${a.name.replace(/\.[a-z0-9]+$/i, '')} (${chain.map((s) => s.name).join(', ')})`.slice(0, 120),
        chain: chain.map((s) => ({ plugin: s.plugin, params: Object.fromEntries(s.params.filter(([k]) => k.trim())), preset: s.preset || null })),
        existing: p.assets, sampleRate: buf.sampleRate,
      });
      setLog(r.log);
      if (r.asset) {
        session.update(t('vst.history', { name: r.asset.name }), (d) => { d.assets.push(r.asset!); });
        store.toast(t('vst.done', { name: r.asset.name }), 'success');
      }
    } catch (e: any) { setLog(String(e?.message || e)); store.toast(t('vst.failed'), 'error'); }
    setBusy(false);
  };
  const source = useMemo(() => p.assets.find((x) => x.id === assetId), [assetId, p.assets]);
  return (
    <Modal title={t('vst.title')} icon={<Icon name="wave" size={16} />} width={640} onClose={busy ? () => {} : onClose}
      footer={<>
        <span className="muted small">{t('vst.footer')}</span>
        <span className="grow" />
        <Button onClick={onClose} disabled={busy}>{t('common.close')}</Button>
        <Button kind="primary" icon="wave" onClick={run} disabled={busy || !source || !chain.length}>{busy ? t('vst.processing') : t('vst.run')}</Button>
      </>}>
      <div className="game-form">
        <p className="muted small">{t('vst.intro')}</p>
        <Field label={t('vst.source')}><Select value={assetId} onChange={setAssetId} options={audio.map((a) => ({ value: a.id, label: a.name }))} placeholder={t('mixer.noAudio')} /></Field>
        <div className="row-label">{t('vst.chain')}</div>
        {chain.map((s, i) => (
          <div key={i} className="vst-step">
            <div className="row-inline">
              <Icon name="plug" size={13} /><b className="grow ellipsis" title={s.plugin}>{s.name}</b>
              <Button small kind="ghost" onClick={() => listParams(i)}>{t('vst.listParams')}</Button>
              <IconButton icon="close" size={12} title={t('common.remove')} onClick={() => setChain((c) => c.filter((_, j) => j !== i))} />
            </div>
            {s.params.map(([k, v], j) => (
              <div key={j} className="row-inline vst-param">
                <TextInput value={k} placeholder={t('vst.paramName')} onChange={(x) => set(i, (st) => { st.params[j] = [x, st.params[j][1]]; })} />
                <TextInput value={v} placeholder={t('vst.paramValue')} onChange={(x) => set(i, (st) => { st.params[j] = [st.params[j][0], x]; })} />
                <IconButton icon="close" size={12} title={t('common.remove')} onClick={() => set(i, (st) => { st.params.splice(j, 1); })} />
              </div>
            ))}
            <div className="row-inline">
              <Button small kind="ghost" icon="plus" onClick={(e) => s.known?.length ? openMenu(e, s.known.map((k) => ({ label: k.name, hint: k.detail, onClick: () => set(i, (st) => { st.params.push([k.name, '']); }) })), { search: s.known.length > 12 }) : set(i, (st) => { st.params.push(['', '']); })}>{t('vst.addParam')}</Button>
              <TextInput value={s.preset} placeholder={t('vst.preset')} onChange={(x) => set(i, (st) => { st.preset = x; })} />
              <IconButton icon="folderOpen" size={13} title={t('vst.pickPreset')} onClick={async () => { const f = await store.pickFiles(t('vst.pickPreset'), [{ name: 'VST3 preset', extensions: ['vstpreset'] }]); if (f?.[0]) set(i, (st) => { st.preset = f[0]; }); }} />
            </div>
          </div>
        ))}
        <div className="row-inline"><Button small icon="plus" onClick={addPlugin} disabled={!plugins}>{plugins ? t('vst.addPlugin') : t('vst.scanning')}</Button></div>
        {log && <pre className="vst-log">{log}</pre>}
      </div>
    </Modal>
  );
}

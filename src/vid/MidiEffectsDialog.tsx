import { useEffect, useState } from 'react';
import { Power, RotateCcw, Star, X } from 'lucide-react';
import { tr } from '../lib/i18n';
import { MIDI_EFFECT_DEFAULTS } from './effects';
import type { VidMidiEffects, VidMidiFilterType } from './types';

type EffectKey = keyof VidMidiEffects;
type ToggleKey = Exclude<EffectKey, 'master'>;

interface MidiEffectsDialogProps {
  effects: VidMidiEffects;
  onChange: (effects: VidMidiEffects) => void;
  onClose: () => void;
  /** Favorite effect ids in favorite order. */
  favorites?: string[];
  onToggleFavorite?: (id: string) => void;
}

function FxSlider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="vid-fx-row">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="val mono">{display}</span>
    </label>
  );
}

const pct = (value: number) => `${Math.round(value * 100)} %`;
const secs = (value: number) => `${value.toFixed(2)} s`;

export function MidiEffectsDialog({
  effects,
  onChange,
  onClose,
  favorites,
  onToggleFavorite,
}: MidiEffectsDialogProps) {
  const [active, setActive] = useState<EffectKey>('master');

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const effectsList: { id: EffectKey; label: string; desc: string }[] = [
    { id: 'master', label: tr('Master'), desc: tr('Gesamtpegel und weiche Sättigung des Clips.') },
    { id: 'distortion', label: tr('Verzerrung'), desc: tr('Harte Verzerrung für Kicks, Screeches und Leads.') },
    { id: 'bitcrush', label: tr('Bitcrusher'), desc: tr('Digitaler Lo-Fi-Knirschen für Rawstyle, Frenchcore und Gabber.') },
    { id: 'sidechain', label: tr('Sidechain'), desc: tr('Rhythmisches Pumpen im eingestellten Takt (Hz).') },
    { id: 'chorus', label: tr('Chorus'), desc: tr('Breite, verstimmte Verdopplung für Leads und Pads.') },
    { id: 'flanger', label: tr('Flanger'), desc: tr('Wandernder Jet-Sound für Übergänge und Riser.') },
    { id: 'reverb', label: tr('Hall'), desc: tr('Raum- und Hallfahne über den Noten.') },
    { id: 'delay', label: tr('Echo (Delay)'), desc: tr('Rückgekoppeltes Echo mit einstellbarer Zeit.') },
    { id: 'autotune', label: tr('Autotune'), desc: tr('Schnelle Tonkorrektur mit Gleiten zwischen Noten.') },
    { id: 'filter', label: tr('Filter'), desc: tr('Tiefpass, Hochpass oder Bandpass formt den Klang.') },
    { id: 'compressor', label: tr('Kompressor'), desc: tr('Gleicht Pegel aus und gibt mehr Punch.') },
  ];

  const favoriteIds = favorites ?? [];
  const orderedEffects = [
    ...favoriteIds
      .map((id) => effectsList.find((item) => item.id === id))
      .filter((item): item is (typeof effectsList)[number] => !!item),
    ...effectsList.filter((item) => !favoriteIds.includes(item.id)),
  ];
  const favoriteCount = orderedEffects.findIndex(
    (item) => !favoriteIds.includes(item.id),
  );

  const update = <K extends EffectKey>(
    key: K,
    changes: Partial<VidMidiEffects[K]>,
  ) => {
    onChange({ ...effects, [key]: { ...effects[key], ...changes } });
  };

  const toggle = (key: ToggleKey) => {
    const current = effects[key] as { on: boolean };
    onChange({
      ...effects,
      [key]: { ...current, on: !current.on },
    } as VidMidiEffects);
  };

  const powerButton = (key: ToggleKey) => {
    const on = (effects[key] as { on: boolean }).on;
    return (
      <button
        type="button"
        className={`btn sm vid-fx-toggle ${on ? 'on' : ''}`}
        aria-pressed={on}
        onClick={() => toggle(key)}
        title={tr('Effekt an- oder ausschalten')}
      >
        <Power size={11} /> {on ? tr('An') : tr('Aus')}
      </button>
    );
  };

  const filterLabels: Record<VidMidiFilterType, string> = {
    lowpass: tr('Tiefpass'),
    highpass: tr('Hochpass'),
    bandpass: tr('Bandpass'),
  };

  return (
    <div
      className="vid-sound-scrim"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="vid-sound-modal vid-fx-modal"
        role="dialog"
        aria-modal="true"
        aria-label={tr('MIDI-Effekte')}
      >
        <div className="vid-sound-head">
          <div className="vid-sound-title">
            <span className="mono">{tr('MIDI-Effekte')}</span>
            <span>{tr('Effekte für diesen MIDI-Clip')}</span>
          </div>
          <button
            type="button"
            className="btn sm"
            onClick={() => onChange(MIDI_EFFECT_DEFAULTS)}
            title={tr('Effekte zurücksetzen')}
          >
            <RotateCcw size={12} /> {tr('Effekte zurücksetzen')}
          </button>
          <button
            className="iconbtn"
            onClick={onClose}
            title={tr('Schließen')}
            aria-label={tr('Schließen')}
          >
            <X size={15} />
          </button>
        </div>

        <div className="vid-sound-body">
          <nav className="vid-sound-nav vid-fx-nav" aria-label={tr('Effekte')}>
            {orderedEffects.map((item, index) => {
              const favorite = favoriteIds.includes(item.id);
              return (
                <div key={item.id}>
                  {index === (favoriteCount === -1 ? orderedEffects.length : favoriteCount) &&
                    favoriteCount > 0 && (
                      <div className="vid-sound-nav-sep" />
                    )}
                  <div className={`vid-fx-item ${active === item.id ? 'on' : ''}`}>
                    <button
                      type="button"
                      className="vid-fx-pick"
                      onClick={() => setActive(item.id)}
                    >
                      {item.label}
                    </button>
                    <button
                      type="button"
                      className={`vid-fx-star ${favorite ? 'on' : ''}`}
                      onClick={() => onToggleFavorite?.(item.id)}
                      title={favorite ? tr('Favorit entfernen') : tr('Effekt als Favorit markieren')}
                      aria-label={`${favorite ? tr('Favorit entfernen') : tr('Effekt als Favorit markieren')}: ${item.label}`}
                      aria-pressed={favorite}
                    >
                      <Star size={11} fill={favorite ? 'currentColor' : 'none'} />
                    </button>
                    {item.id !== 'master' ? (
                      <button
                        type="button"
                        className={`vid-fx-dot ${(effects[item.id] as { on: boolean }).on ? 'on' : ''}`}
                        onClick={() => toggle(item.id as ToggleKey)}
                        title={tr('Effekt an- oder ausschalten')}
                        aria-label={tr('Effekt an- oder ausschalten')}
                        aria-pressed={(effects[item.id] as { on: boolean }).on}
                      >
                        <Power size={11} />
                      </button>
                    ) : (
                      <span className="vid-fx-dot on static" aria-hidden="true">
                        <Power size={11} />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </nav>

          <div className="vid-fx-main">
            <div className="vid-fx-head">
              <div>
                <h3>{effectsList.find((item) => item.id === active)?.label}</h3>
                <p>{effectsList.find((item) => item.id === active)?.desc}</p>
              </div>
              {active !== 'master' && powerButton(active as ToggleKey)}
            </div>

            {active === 'master' && (
              <div className="vid-fx-controls">
                <FxSlider
                  label={tr('Verstärkung')}
                  value={effects.master.gain}
                  min={0}
                  max={2}
                  step={0.01}
                  display={pct(effects.master.gain)}
                  onChange={(gain) => update('master', { gain })}
                />
                <FxSlider
                  label={tr('Weiche Begrenzung')}
                  value={effects.master.drive}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.master.drive)}
                  onChange={(drive) => update('master', { drive })}
                />
              </div>
            )}

            {active === 'distortion' && (
              <div className="vid-fx-controls">
                <FxSlider
                  label={tr('Drive')}
                  value={effects.distortion.drive}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.distortion.drive)}
                  onChange={(drive) => update('distortion', { drive })}
                />
                <FxSlider
                  label={tr('Mix')}
                  value={effects.distortion.mix}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.distortion.mix)}
                  onChange={(mix) => update('distortion', { mix })}
                />
              </div>
            )}

            {active === 'bitcrush' && (
              <div className="vid-fx-controls">
                <FxSlider
                  label={tr('Bitcrush-Menge')}
                  value={effects.bitcrush.amount}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.bitcrush.amount)}
                  onChange={(amount) => update('bitcrush', { amount })}
                />
                <FxSlider
                  label={tr('Mix')}
                  value={effects.bitcrush.mix}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.bitcrush.mix)}
                  onChange={(mix) => update('bitcrush', { mix })}
                />
              </div>
            )}

            {active === 'sidechain' && (
              <div className="vid-fx-controls">
                <FxSlider
                  label={tr('Rate (Hz)')}
                  value={effects.sidechain.rate}
                  min={1}
                  max={12}
                  step={0.1}
                  display={`${effects.sidechain.rate.toFixed(1)} Hz`}
                  onChange={(rate) => update('sidechain', { rate })}
                />
                <FxSlider
                  label={tr('Tiefe')}
                  value={effects.sidechain.depth}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.sidechain.depth)}
                  onChange={(depth) => update('sidechain', { depth })}
                />
              </div>
            )}

            {active === 'chorus' && (
              <div className="vid-fx-controls">
                <FxSlider
                  label={tr('Rate (Hz)')}
                  value={effects.chorus.rate}
                  min={0.05}
                  max={4}
                  step={0.05}
                  display={`${effects.chorus.rate.toFixed(2)} Hz`}
                  onChange={(rate) => update('chorus', { rate })}
                />
                <FxSlider
                  label={tr('Tiefe')}
                  value={effects.chorus.depth}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.chorus.depth)}
                  onChange={(depth) => update('chorus', { depth })}
                />
                <FxSlider
                  label={tr('Mix')}
                  value={effects.chorus.mix}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.chorus.mix)}
                  onChange={(mix) => update('chorus', { mix })}
                />
              </div>
            )}

            {active === 'flanger' && (
              <div className="vid-fx-controls">
                <FxSlider
                  label={tr('Rate (Hz)')}
                  value={effects.flanger.rate}
                  min={0.05}
                  max={4}
                  step={0.05}
                  display={`${effects.flanger.rate.toFixed(2)} Hz`}
                  onChange={(rate) => update('flanger', { rate })}
                />
                <FxSlider
                  label={tr('Tiefe')}
                  value={effects.flanger.depth}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.flanger.depth)}
                  onChange={(depth) => update('flanger', { depth })}
                />
                <FxSlider
                  label={tr('Rückkopplung')}
                  value={effects.flanger.feedback}
                  min={0}
                  max={0.9}
                  step={0.01}
                  display={pct(effects.flanger.feedback)}
                  onChange={(feedback) => update('flanger', { feedback })}
                />
                <FxSlider
                  label={tr('Mix')}
                  value={effects.flanger.mix}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.flanger.mix)}
                  onChange={(mix) => update('flanger', { mix })}
                />
              </div>
            )}

            {active === 'reverb' && (
              <div className="vid-fx-controls">
                <FxSlider
                  label={tr('Größe (s)')}
                  value={effects.reverb.size}
                  min={0.3}
                  max={6}
                  step={0.1}
                  display={secs(effects.reverb.size)}
                  onChange={(size) => update('reverb', { size })}
                />
                <FxSlider
                  label={tr('Mix')}
                  value={effects.reverb.mix}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.reverb.mix)}
                  onChange={(mix) => update('reverb', { mix })}
                />
              </div>
            )}

            {active === 'delay' && (
              <div className="vid-fx-controls">
                <FxSlider
                  label={tr('Zeit (s)')}
                  value={effects.delay.time}
                  min={0.02}
                  max={1.2}
                  step={0.01}
                  display={secs(effects.delay.time)}
                  onChange={(time) => update('delay', { time })}
                />
                <FxSlider
                  label={tr('Rückkopplung')}
                  value={effects.delay.feedback}
                  min={0}
                  max={0.9}
                  step={0.01}
                  display={pct(effects.delay.feedback)}
                  onChange={(feedback) => update('delay', { feedback })}
                />
                <FxSlider
                  label={tr('Mix')}
                  value={effects.delay.mix}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.delay.mix)}
                  onChange={(mix) => update('delay', { mix })}
                />
              </div>
            )}

            {active === 'autotune' && (
              <div className="vid-fx-controls">
                <FxSlider
                  label={tr('Geschwindigkeit')}
                  value={effects.autotune.speed}
                  min={1}
                  max={24}
                  step={0.5}
                  display={`${effects.autotune.speed.toFixed(1)} ×`}
                  onChange={(speed) => update('autotune', { speed })}
                />
                <FxSlider
                  label={tr('Korrekturstärke')}
                  value={effects.autotune.strength}
                  min={0}
                  max={1}
                  step={0.01}
                  display={pct(effects.autotune.strength)}
                  onChange={(strength) => update('autotune', { strength })}
                />
              </div>
            )}

            {active === 'filter' && (
              <div className="vid-fx-controls">
                <label className="vid-fx-select">
                  <span>{tr('Filtertyp')}</span>
                  <select
                    className="field"
                    value={effects.filter.type}
                    onChange={(event) =>
                      update('filter', {
                        type: event.target.value as VidMidiFilterType,
                      })
                    }
                  >
                    {(['lowpass', 'highpass', 'bandpass'] as const).map((type) => (
                      <option key={type} value={type}>
                        {filterLabels[type]}
                      </option>
                    ))}
                  </select>
                </label>
                <FxSlider
                  label={tr('Grenzfrequenz')}
                  value={effects.filter.cutoff}
                  min={80}
                  max={12000}
                  step={10}
                  display={`${Math.round(effects.filter.cutoff)} Hz`}
                  onChange={(cutoff) => update('filter', { cutoff })}
                />
                <FxSlider
                  label={tr('Resonanz')}
                  value={effects.filter.resonance}
                  min={0.1}
                  max={18}
                  step={0.1}
                  display={effects.filter.resonance.toFixed(1)}
                  onChange={(resonance) => update('filter', { resonance })}
                />
              </div>
            )}

            {active === 'compressor' && (
              <div className="vid-fx-controls">
                <FxSlider
                  label={tr('Schwelle (dB)')}
                  value={effects.compressor.threshold}
                  min={-48}
                  max={0}
                  step={1}
                  display={`${Math.round(effects.compressor.threshold)} dB`}
                  onChange={(threshold) => update('compressor', { threshold })}
                />
                <FxSlider
                  label={tr('Verhältnis')}
                  value={effects.compressor.ratio}
                  min={1}
                  max={20}
                  step={0.5}
                  display={`${effects.compressor.ratio.toFixed(1)} : 1`}
                  onChange={(ratio) => update('compressor', { ratio })}
                />
                <FxSlider
                  label={tr('Attack (s)')}
                  value={effects.compressor.attack}
                  min={0.001}
                  max={0.15}
                  step={0.001}
                  display={`${Math.round(effects.compressor.attack * 1000)} ms`}
                  onChange={(attack) => update('compressor', { attack })}
                />
                <FxSlider
                  label={tr('Release (s)')}
                  value={effects.compressor.release}
                  min={0.05}
                  max={1}
                  step={0.01}
                  display={secs(effects.compressor.release)}
                  onChange={(release) => update('compressor', { release })}
                />
                <FxSlider
                  label={tr('Makeup')}
                  value={effects.compressor.makeup}
                  min={0}
                  max={2}
                  step={0.01}
                  display={pct(effects.compressor.makeup)}
                  onChange={(makeup) => update('compressor', { makeup })}
                />
              </div>
            )}

            <p className="vid-fx-foot">
              {tr('Effekte wirken beim Abspielen und beim WebM-Rendern.')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

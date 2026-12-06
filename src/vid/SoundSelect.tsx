import { tr } from '../lib/i18n';
import { INSTRUMENT_GROUPS } from './sounds';
import type { VidInstrument } from './types';

interface SoundSelectProps {
  value: VidInstrument;
  onChange: (value: VidInstrument) => void;
  ariaLabel?: string;
}

export function SoundSelect({ value, onChange, ariaLabel }: SoundSelectProps) {
  return (
    <select
      className="field"
      value={value}
      onChange={(event) => onChange(event.target.value as VidInstrument)}
      aria-label={ariaLabel ?? tr('Klang')}
    >
      {INSTRUMENT_GROUPS.map((group) => (
        <optgroup key={group.label} label={tr(group.label)}>
          {group.sounds.map((sound) => (
            <option key={sound.id} value={sound.id}>
              {tr(sound.label)}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

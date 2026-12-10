import { useRef } from 'react';
import type { KeyboardEvent } from 'react';

/** What the picker needs of a level. A venue's `Level` fits. */
export interface FloorOption {
  readonly id: string;
  /** The text on the button, such as `L2`. */
  readonly shortName: string;
  /** The spoken name, such as `Level 2`. Defaults to the short name. */
  readonly name?: string;
  readonly disabled?: boolean;
}

export interface FloorPickerProps {
  levels: readonly FloorOption[];
  /** The active level's id. */
  value: string;
  onChange(levelId: string): void;
  /** Accessible name of the group. Default `Floor`. */
  label?: string;
  /** `top-down` lists the highest level first, as a lift panel does. Default `top-down`. */
  order?: 'top-down' | 'bottom-up';
  className?: string;
  /** Class of each button. The active one also carries `aria-pressed="true"`. */
  buttonClassName?: string;
}

const HIDDEN = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' } as const;
const FORWARD = new Set(['ArrowDown', 'ArrowRight']);
const BACKWARD = new Set(['ArrowUp', 'ArrowLeft']);

/** The index (in the order shown) to move focus to for an arrow, Home or End key, skipping disabled levels; -1 when the key means nothing. */
export function nextFloorIndex(options: readonly FloorOption[], from: number, key: string): number {
  const enabled = options.map((option, index) => (option.disabled ? -1 : index)).filter((index) => index >= 0);
  if (enabled.length === 0) return -1;
  if (key === 'Home') return enabled[0] as number;
  if (key === 'End') return enabled.at(-1) as number;
  if (!FORWARD.has(key) && !BACKWARD.has(key)) return -1;
  const delta = FORWARD.has(key) ? 1 : -1;
  const position = enabled.indexOf(from);
  return enabled[(position + delta + enabled.length) % enabled.length] as number;
}

/**
 * An unstyled floor picker: a group of toggle buttons, one per level, that you style with your own classes. The active
 * level is `aria-pressed`, the arrow keys, Home and End move focus between buttons, and Enter or Space picks one.
 * It holds no state: pass the active level and handle `onChange`, for example with `FloorController.setFloor`.
 */
export function FloorPicker(props: Readonly<FloorPickerProps>): React.JSX.Element {
  const { levels, value, onChange, label = 'Floor', order = 'top-down', className, buttonClassName } = props;
  const shown = order === 'top-down' ? [...levels].reverse() : [...levels];
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    const next = nextFloorIndex(shown, index, event.key);
    if (next < 0) return;
    event.preventDefault();
    refs.current[next]?.focus();
  };

  return (
    <fieldset aria-label={label} className={className} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <legend style={HIDDEN}>{label}</legend>
      {shown.map((level, index) => (
        <button
          key={level.id}
          ref={(element) => {
            refs.current[index] = element;
          }}
          type="button"
          className={buttonClassName}
          aria-pressed={level.id === value}
          aria-label={level.name ?? level.shortName}
          disabled={level.disabled}
          onClick={() => onChange(level.id)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          {level.shortName}
        </button>
      ))}
    </fieldset>
  );
}

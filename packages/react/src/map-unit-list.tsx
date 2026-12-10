import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { DEFAULT_MESSAGES } from '@wayfind-sdk/maplibre/interaction';
import { useVenueMap } from './venue-map-view.js';

export interface MapUnitListProps {
  className?: string;
  style?: CSSProperties;
  /**
   * Show the list. Default false: it is visually hidden until a button in it has keyboard focus, and always
   * available to screen readers. Needs `markers.css` for the hiding.
   */
  visible?: boolean;
}

type Unit = { id: string; name: string };

const sameUnits = (a: readonly Unit[], b: readonly Unit[]): boolean => a.length === b.length && a.every((unit, i) => unit.id === b[i]?.id && unit.name === b[i]?.name);

/**
 * The units in view on the current floor as a list of buttons, the text equivalent of the map (A1). It follows the
 * viewport and the floor; focusing a button rings the unit on the map and brings it into view, pressing it selects it.
 */
export function MapUnitList(props: Readonly<MapUnitListProps>): React.JSX.Element | null {
  const { className, style, visible = false } = props;
  const controller = useVenueMap();
  const [units, setUnits] = useState<readonly Unit[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const keepFocus = useRef(false);

  useEffect(() => {
    if (!controller) return undefined;
    const refresh = (): void => setUnits((before) => {
      const next = controller.getUnitsInView();
      return sameUnits(before, next) ? before : next;
    });
    refresh();
    setSelected(controller.getSelected());
    controller.map.on('moveend', refresh);
    controller.map.on('idle', refresh);
    // A floor change replaces the buttons. If focus was on one, it moves to the new first button instead of being lost.
    const offLevel = controller.on('levelchange', () => {
      keepFocus.current = listRef.current?.contains(document.activeElement) === true;
      refresh();
    });
    const offSelect = controller.on('select', (event) => setSelected(event.unitId));
    return () => {
      controller.map.off('moveend', refresh);
      controller.map.off('idle', refresh);
      offLevel();
      offSelect();
    };
  }, [controller]);

  useEffect(() => {
    if (!keepFocus.current) return;
    keepFocus.current = false;
    listRef.current?.querySelector('button')?.focus();
  }, [units]);

  if (!controller) return null;
  const label = { ...DEFAULT_MESSAGES, ...controller.messages }.unitList;
  const classes = [visible ? undefined : 'wf-sr-only', className].filter(Boolean).join(' ');
  return (
    <ul ref={listRef} aria-label={label} className={classes || undefined} style={style}>
      {units.map((unit) => (
        <li key={unit.id}>
          <button
            type="button"
            aria-pressed={selected === unit.id}
            onFocus={() => controller.setFocusedUnit(unit.id)}
            onBlur={() => controller.setFocusedUnit(null)}
            onClick={() => controller.select(selected === unit.id ? null : unit.id)}
          >
            {unit.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

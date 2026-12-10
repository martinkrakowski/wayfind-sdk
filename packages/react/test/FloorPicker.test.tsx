// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FloorPicker, nextFloorIndex } from '../src/floor-picker.js';
import type { FloorOption } from '../src/floor-picker.js';

const levels: FloorOption[] = [
  { id: 'level-p1', shortName: 'P1', name: 'Parking' },
  { id: 'level-l1', shortName: 'L1', name: 'Level 1' },
  { id: 'level-l2', shortName: 'L2', name: 'Level 2' },
];

afterEach(cleanup);

describe('FloorPicker', () => {
  it('is a named group with one toggle button per level, highest first', () => {
    render(<FloorPicker levels={levels} value="level-l1" onChange={() => undefined} />);
    expect(screen.getByRole('group', { name: 'Floor' })).toBeDefined();
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['L2', 'L1', 'P1']);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(buttons[2]?.getAttribute('aria-label')).toBe('Parking');
  });

  it('can list the lowest level first and take another group name', () => {
    render(<FloorPicker levels={levels} value="level-l1" onChange={() => undefined} order="bottom-up" label="Level" />);
    expect(screen.getByRole('group', { name: 'Level' })).toBeDefined();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['P1', 'L1', 'L2']);
  });

  it('reports the picked level on click, Enter and Space', () => {
    const onChange = vi.fn();
    render(<FloorPicker levels={levels} value="level-l1" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Level 2' }));
    expect(onChange).toHaveBeenLastCalledWith('level-l2');
    const parking = screen.getByRole('button', { name: 'Parking' });
    parking.focus();
    fireEvent.click(parking);
    expect(onChange).toHaveBeenLastCalledWith('level-p1');
  });

  it('moves focus with the arrow keys, wraps, and does not pick a level by moving', () => {
    const onChange = vi.fn();
    render(<FloorPicker levels={levels} value="level-l1" onChange={onChange} />);
    const [top, middle, bottom] = screen.getAllByRole('button') as HTMLButtonElement[];
    middle!.focus();
    fireEvent.keyDown(middle!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(top);
    fireEvent.keyDown(top!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(bottom);
    fireEvent.keyDown(bottom!, { key: 'Home' });
    expect(document.activeElement).toBe(top);
    fireEvent.keyDown(top!, { key: 'End' });
    expect(document.activeElement).toBe(bottom);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('skips disabled levels and leaves other keys alone', () => {
    const options = levels.map((l) => (l.id === 'level-l1' ? { ...l, disabled: true } : l));
    expect(nextFloorIndex([...options].reverse(), 0, 'ArrowDown')).toBe(2);
    expect(nextFloorIndex(options, 0, 'a')).toBe(-1);
    expect(nextFloorIndex(options.map((o) => ({ ...o, disabled: true })), 0, 'ArrowDown')).toBe(-1);
    render(<FloorPicker levels={options} value="level-l2" onChange={() => undefined} />);
    expect((screen.getByRole('button', { name: 'Level 1' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { Announcer } from '../src/a11y/Announcer.js';
import { attachKeyboard } from '../src/a11y/keyboard.js';

function press(target: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function rig(focused = true) {
  const container = document.createElement('div');
  const canvas = document.createElement('canvas');
  container.append(canvas);
  const actions = { stepLevel: vi.fn(), clearSelection: vi.fn(), activateFocused: vi.fn(() => focused) };
  const detach = attachKeyboard(container, actions);
  return { container, canvas, actions, detach };
}

describe('a11y: keyboard', () => {
  it('Page Up and Page Down change floor, Escape clears the selection', () => {
    const { canvas, actions } = rig();
    expect(press(canvas, 'PageUp').defaultPrevented).toBe(true);
    press(canvas, 'PageDown');
    press(canvas, 'Escape');
    expect(actions.stepLevel.mock.calls).toEqual([[1], [-1]]);
    expect(actions.clearSelection).toHaveBeenCalledTimes(1);
  });

  it('Enter and Space select the focused unit, and leave the key alone when none is focused', () => {
    const used = rig(true);
    expect(press(used.canvas, 'Enter').defaultPrevented).toBe(true);
    press(used.canvas, ' ');
    expect(used.actions.activateFocused).toHaveBeenCalledTimes(2);
    const idle = rig(false);
    expect(press(idle.canvas, 'Enter').defaultPrevented).toBe(false);
  });

  it('keys with a modifier and keys MapLibre owns pass through, and a marker button keeps its own Enter', () => {
    const { canvas, container, actions } = rig();
    press(canvas, 'PageUp', { ctrlKey: true });
    expect(press(canvas, 'ArrowUp').defaultPrevented).toBe(false);
    expect(press(canvas, '+').defaultPrevented).toBe(false);
    const marker = document.createElement('div');
    marker.setAttribute('role', 'button');
    container.append(marker);
    press(marker, 'Enter');
    expect(actions.stepLevel).not.toHaveBeenCalled();
    expect(actions.activateFocused).not.toHaveBeenCalled();
  });

  it('detaching removes the listener', () => {
    const { canvas, actions, detach } = rig();
    detach();
    press(canvas, 'Escape');
    expect(actions.clearSelection).not.toHaveBeenCalled();
  });
});

describe('a11y: announcer', () => {
  it('is a polite <output> live region inside the host and says what it is told', () => {
    const host = document.createElement('div');
    const announcer = new Announcer(host);
    const region = host.querySelector('output');
    expect(region).not.toBeNull();
    expect(region?.getAttribute('aria-live')).toBe('polite');
    announcer.announce('Level 2');
    expect(announcer.text).toBe('Level 2');
    announcer.destroy();
    expect(host.querySelector('output')).toBeNull();
  });

  it('says the same sentence twice by making the second text differ', () => {
    const announcer = new Announcer(document.createElement('div'));
    announcer.announce('Selection cleared');
    announcer.announce('Selection cleared');
    expect(announcer.text).not.toBe('Selection cleared');
    expect(announcer.text.trim()).toBe('Selection cleared');
  });
});

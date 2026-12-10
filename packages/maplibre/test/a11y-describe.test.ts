import { parseVenue } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MESSAGES, describeLevel, describeSelection, describeStep, fill, isListable, spaceName } from '../src/a11y/describe.js';

const venue = parseVenue(greenfieldCommons);

describe('a11y: messages', () => {
  it('fills placeholders and blanks unknown ones', () => {
    expect(fill('{a} and {b}', { a: 'x', b: 2 })).toBe('x and 2');
    expect(fill('{missing}!')).toBe('!');
  });

  it('describes a selection, a cleared selection, a floor and a step', () => {
    expect(describeSelection(DEFAULT_MESSAGES, 'Oakmere Optical')).toBe('Oakmere Optical selected');
    expect(describeSelection(DEFAULT_MESSAGES, undefined)).toBe('Selection cleared');
    const level = venue.levels[1];
    expect(describeLevel(DEFAULT_MESSAGES, venue, level?.id ?? '')).toMatch(/^Showing .+/);
    expect(describeStep(DEFAULT_MESSAGES, 0, 4, 'Turn left')).toBe('Step 1 of 4: Turn left');
  });

  it('every sentence can be replaced, for localisation', () => {
    const french = { ...DEFAULT_MESSAGES, selected: '{name} sélectionné', step: 'Étape {index} sur {count} : {text}' };
    expect(describeSelection(french, 'Café')).toBe('Café sélectionné');
    expect(describeStep(french, 1, 3, 'Tournez')).toBe('Étape 2 sur 3 : Tournez');
  });

  it('names a unit by its occupant, and lists only named public spaces', () => {
    const optical = venue.space('sp-oakmere-optical');
    if (!optical) throw new Error('fixture unit missing');
    expect(spaceName(venue, optical)).toBeTruthy();
    expect(isListable(venue, optical)).toBe(true);
    const walkway = venue.spaces.find((space) => space.category === 'walkway');
    if (!walkway) throw new Error('fixture walkway missing');
    expect(isListable(venue, walkway)).toBe(false);
  });
});

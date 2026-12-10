import { describe, expect, it } from 'vitest';
import { localize } from '@wayfind-sdk/core';

describe('localize', () => {
  it('localize: exact, language fallback, en fallback, first-key fallback', () => {
    const map = { de: 'Hallo', fr: 'Bonjour', 'pt-BR': 'Ola', en: 'Hello' };
    expect(localize('plain', ['fr'])).toBe('plain');
    expect(localize(undefined, ['fr'])).toBeUndefined();
    expect(localize(map, ['pt-BR'])).toBe('Ola');
    expect(localize(map, ['fr-CA'])).toBe('Bonjour');
    expect(localize(map, ['ja'])).toBe('Hello');
    expect(localize(map)).toBe('Hello');
    expect(localize({ de: 'Hallo', fr: 'Bonjour' }, ['ja'])).toBe('Hallo');
    expect(localize({}, ['en'])).toBeUndefined();
  });

  it('localize: requested locales are tried in order, and inherited keys are ignored', () => {
    expect(localize({ de: 'Hallo', fr: 'Bonjour' }, ['fr-CA', 'de'])).toBe('Bonjour');
    expect(localize({ de: 'Hallo' }, ['toString'])).toBe('Hallo');
  });
});

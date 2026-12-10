import { describe, expect, it } from 'vitest';

describe('smoke', () => {
  it('smoke: core index is importable', async () => {
    const core = await import('@wayfind-sdk/core');
    expect(core.AdapterError).toBeTypeOf('function');
    const error = new core.AdapterError('http', 'not found', 404);
    expect(error.code).toBe('http');
    expect(error.status).toBe(404);
    expect(error).toBeInstanceOf(Error);
  });
});

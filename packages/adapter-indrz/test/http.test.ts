import { AdapterError } from '@wayfind-sdk/core';
import { describe, expect, it } from 'vitest';
import { buildUrl, createHttp, itemsOf, recordsOf } from '../src/http.js';
import { BASE_URL, createFakeFetch } from './fake-fetch.js';

describe('http', () => {
  it('builds /api/v1/ URLs with and without a trailing slash on baseUrl', () => {
    expect(buildUrl('https://h.test', 'poi/')).toBe('https://h.test/api/v1/poi/');
    expect(buildUrl('https://h.test/', 'poi/')).toBe('https://h.test/api/v1/poi/');
    expect(buildUrl('https://h.test/maps//', '/poi/')).toBe('https://h.test/maps/api/v1/poi/');
  });

  it('sends the token header only when configured', async () => {
    const withToken = createFakeFetch({ 'poi/': 'poi-category.json' });
    await createHttp({ baseUrl: BASE_URL, token: 'secret-token', fetch: withToken.fetch }).getJson('poi/');
    expect(withToken.calls[0]?.headers.Authorization).toBe('Token secret-token');
    expect(withToken.calls[0]?.headers.Accept).toBe('application/json');

    const without = createFakeFetch({ 'poi/': 'poi-category.json' });
    await createHttp({ baseUrl: BASE_URL, fetch: without.fetch }).getJson('poi/');
    expect(Object.keys(without.calls[0]?.headers ?? {})).not.toContain('Authorization');
  });

  it('follows paginated next links', async () => {
    const fake = createFakeFetch({
      'buildings/1/floors/12/spaces/': 'spaces-paginated-page1.json',
      'buildings/1/floors/12/spaces/?page=2': 'spaces-paginated-page2.json',
    });
    const http = createHttp({ baseUrl: BASE_URL, token: 't', fetch: fake.fetch });
    const items = await http.getList('buildings/1/floors/12/spaces/');
    expect(items).toHaveLength(2);
    // The next link named another host; the request stays on the configured origin.
    expect(fake.calls.every((c) => c.url.startsWith(`${BASE_URL}/`))).toBe(true);
  });

  it('401 becomes AdapterError unauthorized without the token in the message', async () => {
    const fake = createFakeFetch({ 'poi/': { status: 401, body: '{"detail":"nope"}' } });
    const http = createHttp({ baseUrl: BASE_URL, token: 'secret-token', fetch: fake.fetch });
    const error = await http.getJson('poi/').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AdapterError);
    expect((error as AdapterError).code).toBe('unauthorized');
    expect((error as AdapterError).status).toBe(401);
    expect((error as AdapterError).message).not.toContain('secret-token');
  });

  it('invalid JSON becomes AdapterError bad-response', async () => {
    const fake = createFakeFetch({ 'poi/': { status: 200, body: '<html>' } });
    const error = await createHttp({ baseUrl: BASE_URL, fetch: fake.fetch }).getJson('poi/').catch((e: unknown) => e);
    expect((error as AdapterError).code).toBe('bad-response');
  });

  it('maps other failures to http, network and aborted', async () => {
    const fake = createFakeFetch({
      'a/': { status: 500, body: '' },
      'b/': new TypeError('connect ECONNREFUSED'),
    });
    const http = createHttp({ baseUrl: BASE_URL, fetch: fake.fetch });
    expect(((await http.getJson('a/').catch((e: unknown) => e)) as AdapterError).code).toBe('http');
    expect(((await http.getJson('b/').catch((e: unknown) => e)) as AdapterError).code).toBe('network');
    const controller = new AbortController();
    controller.abort();
    expect(((await http.getJson('a/', controller.signal).catch((e: unknown) => e)) as AdapterError).code).toBe('aborted');
  });

  it('rejects a list that is not a list and a base URL that is not http', async () => {
    const fake = createFakeFetch({ 'x/': { status: 200, body: '{"hello":1}' } });
    const http = createHttp({ baseUrl: BASE_URL, fetch: fake.fetch });
    expect(((await http.getList('x/').catch((e: unknown) => e)) as AdapterError).code).toBe('bad-response');
    expect(() => createHttp({ baseUrl: 'ftp://h.test', fetch: fake.fetch })).toThrow(TypeError);
  });

  it('reads bare arrays, results wrappers and feature collections', () => {
    expect(itemsOf([1, 2])).toEqual([1, 2]);
    expect(itemsOf({ results: [1] })).toEqual([1]);
    expect(itemsOf({ results: { features: [1] } })).toEqual([1]);
    expect(itemsOf({ features: [1] })).toEqual([1]);
    expect(itemsOf({})).toBeUndefined();
    expect(recordsOf({ features: [{ type: 'Feature', id: 7, geometry: null, properties: { a: 1 } }, 5] })).toEqual([
      { a: 1, id: 7, geometry: null },
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import { buildWsUrl } from './ws';

describe('buildWsUrl', () => {
  it('converts http and https base URLs to ws and wss /ws endpoints', () => {
    expect(buildWsUrl('http://localhost:8082')).toBe('ws://localhost:8082/ws');
    expect(buildWsUrl('http://localhost:8082/')).toBe('ws://localhost:8082/ws');
    expect(buildWsUrl('https://community.example.com')).toBe('wss://community.example.com/ws');
    expect(buildWsUrl('https://community.example.com///')).toBe('wss://community.example.com/ws');
  });

  it('rejects non-http(s) URLs so unsafe schemes are not used', () => {
    expect(() => buildWsUrl('ftp://example.com')).toThrow(/http/i);
    expect(() => buildWsUrl('')).toThrow(/http/i);
  });
});

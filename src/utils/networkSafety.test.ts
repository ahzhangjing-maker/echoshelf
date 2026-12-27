import { describe, expect, it } from 'vitest';
import { endpointHostLabel, isLocalEndpointUrl } from './networkSafety';

describe('isLocalEndpointUrl (P1-17)', () => {
  it('recognizes genuine local endpoints', () => {
    expect(isLocalEndpointUrl('http://localhost:8880/v1')).toBe(true);
    expect(isLocalEndpointUrl('http://127.0.0.1:11434/v1')).toBe(true);
    expect(isLocalEndpointUrl('http://0.0.0.0:1234/v1')).toBe(true);
    expect(isLocalEndpointUrl('http://[::1]:8080/v1')).toBe(true);
  });

  it('rejects lookalike hostnames and remote endpoints', () => {
    expect(isLocalEndpointUrl('http://localhost.evil.com/v1')).toBe(false);
    expect(isLocalEndpointUrl('http://127.0.0.1.evil.com/v1')).toBe(false);
    expect(isLocalEndpointUrl('https://api.openai.com/v1')).toBe(false);
    expect(isLocalEndpointUrl('https://localhost.example.com/api')).toBe(false);
    expect(isLocalEndpointUrl('')).toBe(false);
    expect(isLocalEndpointUrl(undefined)).toBe(false);
    expect(isLocalEndpointUrl('not a url')).toBe(false);
  });

  it('extracts a host label for consent keys', () => {
    expect(endpointHostLabel('https://api.openai.com/v1')).toBe('api.openai.com');
    expect(endpointHostLabel('http://localhost:8880/v1')).toBe('localhost:8880');
  });
});

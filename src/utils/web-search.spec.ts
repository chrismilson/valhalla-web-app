import { describe, it, expect, vi, afterEach } from 'vitest';
import { webSearchUrl } from './web-search';

const TEMPLATE = 'https://search.shlappas.com/search?q={query}';

describe('webSearchUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('should return null when the env var is unset', () => {
    vi.stubEnv('VITE_WEB_SEARCH_URL', '');

    expect(webSearchUrl('Brandenburg Gate')).toBeNull();
  });

  it('should substitute the url-encoded query into the template', () => {
    vi.stubEnv('VITE_WEB_SEARCH_URL', TEMPLATE);

    expect(webSearchUrl('Sydney Parliament House Post Office')).toBe(
      'https://search.shlappas.com/search?q=Sydney%20Parliament%20House%20Post%20Office'
    );
  });

  it('should encode special characters in the query', () => {
    vi.stubEnv('VITE_WEB_SEARCH_URL', TEMPLATE);

    expect(webSearchUrl("Mulligan's & Sons Café")).toBe(
      // encodeURIComponent leaves ' unencoded (legal in a query string)
      "https://search.shlappas.com/search?q=Mulligan's%20%26%20Sons%20Caf%C3%A9"
    );
  });

  it('should return null when the template lacks the {query} placeholder', () => {
    vi.stubEnv('VITE_WEB_SEARCH_URL', 'https://search.shlappas.com');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(webSearchUrl('Brandenburg Gate')).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
  });
});

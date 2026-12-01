// Optional web-search integration for the reverse-geocoded place label in
// the map click popup. VITE_WEB_SEARCH_URL is a URL template containing a
// `{query}` placeholder, e.g. a SearXNG instance:
//
//   https://search.shlappas.com/search?q={query}
//
// When set, the Place tab renders the place name as a link to a search for
// it (new tab). Unset — or set without the placeholder — no link is
// rendered; the plain-text label falls back.

const QUERY_PLACEHOLDER = '{query}';

export function webSearchUrl(query: string): string | null {
  const template = import.meta.env.VITE_WEB_SEARCH_URL;

  if (!template) {
    return null;
  }

  if (!template.includes(QUERY_PLACEHOLDER)) {
    console.warn(
      'VITE_WEB_SEARCH_URL is set but contains no {query} placeholder — ' +
        'place-name search links are disabled'
    );
    return null;
  }

  return template.replaceAll(QUERY_PLACEHOLDER, encodeURIComponent(query));
}

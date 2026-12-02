const centerCoords = import.meta.env.VITE_CENTER_COORDS?.split(',') || [];

export const DEFAULT_CENTER: [number, number] = [
  parseFloat(centerCoords[1] || '13.393707'),
  parseFloat(centerCoords[0] || '52.51831'),
];

export const DEFAULT_ZOOM = 10;

export const maxBounds: [[number, number], [number, number]] | undefined =
  undefined;

export const routeObjects = {
  color: '#3b82f6',
  alternativeColor: '#66a3ff',
  inactiveColor: '#66a3ff',
};

export const MAP_STYLE_STORAGE_KEY = 'selectedMapStyle';
export const CUSTOM_STYLE_STORAGE_KEY = 'customMapStyle';

const assetPath = (path: string) => `${import.meta.env.BASE_URL}${path}`;

// The only bundled style: protomaps schema, rendered client-side from the
// maps composition's PMTiles archive (see public/styles/pmtiles.json —
// source + glyphs + sprites all live on maps.shlappas.com). No external
// tile/style services. The dark flavor is the same style generated with
// protomaps' dark palette (public/styles/pmtiles-dark.json); the map picks
// the flavor matching the active theme.
export const MAP_STYLES = [
  {
    id: 'pmtiles',
    label: 'Protomaps',
    style: assetPath('styles/pmtiles.json'),
    darkStyle: assetPath('styles/pmtiles-dark.json'),
  },
] as const;

export const DEFAULT_MAP_STYLE = MAP_STYLES[0].style;
export const DEFAULT_MAP_STYLE_ID = MAP_STYLES[0].id;
export const MAP_STYLE_IDS = MAP_STYLES.map((s) => s.id);
export const CLICK_DELAY_MS = 200;
export const DOUBLE_TAP_THRESHOLD_MS = 300;

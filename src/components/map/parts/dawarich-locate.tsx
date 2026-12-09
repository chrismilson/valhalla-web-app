import { useCallback, useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { useControl } from 'react-map-gl/maplibre';
import { toast } from 'sonner';

import {
  useDawarichLocate,
  useDawarichLocationsQuery,
} from '@/hooks/use-dawarich-queries';
import type { LastKnownLocation } from '@/utils/dawarich';

interface DawarichLocateProps {
  /** Moves the map camera to the fetched locations (owned by the map). */
  flyToLocations: (locations: LastKnownLocation[]) => void;
}

// A stock-looking maplibre control: same ctrl-group chrome and the same
// official geolocate glyph as the browser-geolocation button it replaces, so
// it joins the same top-right control stack in the same position. It can't
// BE the stock GeolocateControl — that button is hardwired to
// navigator.geolocation (no click hook in react-map-gl), so the browser
// permission prompt would fire before we could intercept — but it keeps the
// exact placement and look. The click handler is a stable bridge to a ref
// that the React side re-points on every render.
class DawarichLocateControl implements maplibregl.IControl {
  onClick: () => void = () => {};

  private container: HTMLDivElement | null = null;

  onAdd(): HTMLElement {
    const container = document.createElement('div');
    container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    container.setAttribute('data-testid', 'dawarich-locate-control');

    const button = document.createElement('button');
    button.type = 'button';
    button.title = 'Last known locations (Dawarich)';
    button.setAttribute(
      'aria-label',
      'Show last known locations from Dawarich'
    );
    button.setAttribute('data-testid', 'dawarich-locate-button');
    button.addEventListener('click', () => this.onClick());
    button.disabled = true;
    // The geolocate class goes on the BUTTON: maplibre-gl.css defines the
    // glyph as `.maplibregl-ctrl button.maplibregl-ctrl-geolocate
    // .maplibregl-ctrl-icon { background-image: ... }` — exactly the DOM the
    // real GeolocateControl builds.
    button.className = 'maplibregl-ctrl-geolocate';

    const icon = document.createElement('span');
    // (the dark-mode invert rule in index.css covers the span)
    icon.className = 'maplibregl-ctrl-icon';
    icon.setAttribute('aria-hidden', 'true');
    button.appendChild(icon);

    container.appendChild(button);
    this.container = container;
    return container;
  }

  onRemove(): void {
    this.container?.parentNode?.removeChild(this.container);
    this.container = null;
  }

  /** Fetch-in-flight feedback: dim + disable instead of swapping the glyph
   * (the maplibre css icon is a static background image). */
  setLoading(loading: boolean): void {
    const button = this.container?.querySelector('button');
    if (!button) return;
    button.disabled = loading;
    button.style.opacity = loading ? '0.6' : '1';
  }
}

// The top-right locate button talks to Dawarich instead of the browser's
// geolocation API: it fetches the account's last known point plus the last
// shared positions of family members, marks them on the map and flies to
// them. With no API key (or a rejected one) useDawarichLocate sends the user
// to the Locations settings tab instead.
export const DawarichLocate = ({ flyToLocations }: DawarichLocateProps) => {
  const locate = useDawarichLocate();
  const { isFetching } = useDawarichLocationsQuery();
  const controlRef = useRef<DawarichLocateControl | null>(null);
  const clickRef = useRef<() => void>(() => {});

  useControl<DawarichLocateControl>(
    () => {
      const control = new DawarichLocateControl();
      control.onClick = () => clickRef.current();
      controlRef.current = control;
      return control;
    },
    { position: 'top-right' }
  );

  const handleClick = useCallback(async () => {
    const locations = await locate();
    if (!locations) return;
    if (locations.length === 0) {
      toast.info('Dawarich has no locations for you yet.');
      return;
    }
    flyToLocations(locations);
  }, [locate, flyToLocations]);

  // The DOM control persists across renders; keep its click bridge and
  // loading state pointed at the latest React state.
  useEffect(() => {
    clickRef.current = handleClick;
  }, [handleClick]);

  useEffect(() => {
    controlRef.current?.setLoading(isFetching);
  }, [isFetching]);

  return null;
};

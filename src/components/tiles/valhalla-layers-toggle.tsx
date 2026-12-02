import { useState, useEffect, useRef } from 'react';
import { useMap } from 'react-map-gl/maplibre';
import type { LayerSpecification, Map as MaplibreGLMap } from 'maplibre-gl';
import { useCommonStore } from '@/stores/common-store';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  VALHALLA_SOURCE_ID,
  VALHALLA_LAYERS,
  getValhallaSourceSpec,
} from './valhalla-layers';

interface ValhallaLayersToggleProps {
  customLayers: { layer: LayerSpecification; visible: boolean }[];
}

export const ValhallaLayersToggle = ({
  customLayers,
}: ValhallaLayersToggleProps) => {
  const { mainMap } = useMap();
  const mapReady = useCommonStore((state) => state.mapReady);
  const [enabled, setEnabled] = useState(false);

  // The valhalla source/layers are added imperatively, so a style swap
  // (e.g. the theme flipping light ↔ dark, which swaps the basemap style)
  // wipes them. Track the intended state in a ref and re-add on styledata,
  // exactly like the toggle-on path below.
  const enabledRef = useRef(false);
  const customLayersRef = useRef(customLayers);
  useEffect(() => {
    customLayersRef.current = customLayers;
  }, [customLayers]);

  const addValhallaLayers = (map: MaplibreGLMap) => {
    if (!map.getSource(VALHALLA_SOURCE_ID)) {
      map.addSource(VALHALLA_SOURCE_ID, getValhallaSourceSpec());
    }
    for (const layer of VALHALLA_LAYERS) {
      if (!map.getLayer(layer.id)) {
        map.addLayer(layer);
      }
    }
    for (const entry of customLayersRef.current) {
      const layerSource =
        'source' in entry.layer ? entry.layer.source : undefined;
      if (layerSource === VALHALLA_SOURCE_ID && !map.getLayer(entry.layer.id)) {
        try {
          map.addLayer(entry.layer);
          if (!entry.visible) {
            map.setLayoutProperty(entry.layer.id, 'visibility', 'none');
          }
        } catch {
          // skip
        }
      }
    }
  };

  useEffect(() => {
    if (!mainMap) return;

    const map = mainMap.getMap();

    const handleStyleData = () => {
      const hasSource = !!map.getSource(VALHALLA_SOURCE_ID);
      if (!hasSource && enabledRef.current) {
        addValhallaLayers(map);
        setEnabled(true);
      } else {
        setEnabled(hasSource);
      }
    };

    handleStyleData();
    map.on('styledata', handleStyleData);

    return () => {
      map.off('styledata', handleStyleData);
    };
  }, [mainMap]);

  const handleToggle = (checked: boolean) => {
    if (!mainMap || !mapReady) return;

    const map = mainMap.getMap();
    enabledRef.current = checked;
    setEnabled(checked);

    if (checked) {
      addValhallaLayers(map);
    } else {
      for (const layer of VALHALLA_LAYERS) {
        if (map.getLayer(layer.id)) {
          map.removeLayer(layer.id);
        }
      }

      for (const entry of customLayersRef.current) {
        const layerSource =
          'source' in entry.layer ? entry.layer.source : undefined;
        if (
          layerSource === VALHALLA_SOURCE_ID &&
          map.getLayer(entry.layer.id)
        ) {
          map.removeLayer(entry.layer.id);
        }
      }

      if (map.getSource(VALHALLA_SOURCE_ID)) {
        map.removeSource(VALHALLA_SOURCE_ID);
      }
    }
  };

  if (!mapReady) {
    return null;
  }

  return (
    <div className="flex items-center justify-between gap-3 p-3 bg-muted/50 rounded-md">
      <Label
        htmlFor="valhalla-layers-toggle"
        className="text-sm font-medium cursor-pointer"
      >
        Show Valhalla layers
      </Label>
      <Switch
        id="valhalla-layers-toggle"
        checked={enabled}
        onCheckedChange={handleToggle}
        className="data-[state=checked]:bg-green-600"
      />
    </div>
  );
};

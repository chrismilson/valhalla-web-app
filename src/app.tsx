import { MapProvider } from 'react-map-gl/maplibre';
import { MapComponent } from './components/map';
import { RoutePlanner } from './components/route-planner';
import { SettingsPanel } from './components/settings-panel/settings-panel';
import { Toaster } from '@/components/ui/sonner';
import { useSyncDawarichKeyLoader } from '@/hooks/use-sync-dawarich-key';
import { usePinnedListsSync } from '@/hooks/use-pinned-lists-sync';

export const App = () => {
  useSyncDawarichKeyLoader();
  usePinnedListsSync();

  return (
    <MapProvider>
      <MapComponent />
      <RoutePlanner />
      <SettingsPanel />
      <Toaster
        position="bottom-center"
        duration={5000}
        richColors
        mobileOffset={{ bottom: 'calc(1rem + var(--safe-bottom))' }}
      />
    </MapProvider>
  );
};

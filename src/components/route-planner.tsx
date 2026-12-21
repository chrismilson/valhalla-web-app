import { lazy, Suspense } from 'react';
import { DirectionsControl } from './directions/directions';
import { IsochronesControl } from './isochrones/isochrones';
import { DataInfoTable } from './data-info-table';
import { LocationsPanel } from './locations/locations-panel';
import { ListsPanel } from './lists/lists-panel';

const TilesControl = lazy(() =>
  import('./tiles/tiles').then((module) => ({ default: module.TilesControl }))
);
import { useCommonStore } from '@/stores/common-store';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { X } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useParams, useNavigate } from '@tanstack/react-router';
import { ProfilePicker } from './profile-picker';
import type { Profile } from '@/stores/common-store';
import { useDirectionsQuery } from '@/hooks/use-directions-queries';
import { useIsochronesQuery } from '@/hooks/use-isochrones-queries';
import { useDirectionsPermalink } from '@/hooks/use-directions-permalink';
import { useIsochronesPermalink } from '@/hooks/use-isochrones-permalink';

const TAB_CONFIG = {
  directions: {
    title: 'Directions',
    description: 'Plan a route between multiple locations',
  },
  lists: {
    title: 'Lists',
    description: 'Manage saved location lists',
  },
  locations: {
    title: 'Location',
    description: 'Location settings, e.g. the Dawarich API key',
  },
  isochrones: {
    title: 'Isochrones',
    description: 'Calculate reachable areas from a location',
  },
  tiles: {
    title: 'Tiles',
    description: 'View and manage map tiles',
  },
} as const;

export const RoutePlanner = () => {
  const { activeTab } = useParams({ from: '/$activeTab' });
  const navigate = useNavigate({ from: '/$activeTab' });
  const directionsPanelOpen = useCommonStore(
    (state) => state.directionsPanelOpen
  );
  const { refetch: refetchDirections } = useDirectionsQuery();
  const { refetch: refetchIsochrones } = useIsochronesQuery();
  const loading = useCommonStore((state) => state.loading);
  const toggleDirections = useCommonStore((state) => state.toggleDirections);

  // Lives here rather than in the tab panels, which unmount with the sidebar
  useDirectionsPermalink(activeTab === 'directions');
  useIsochronesPermalink(activeTab === 'isochrones');

  const tabConfig = TAB_CONFIG[activeTab as keyof typeof TAB_CONFIG];

  const handleTabChange = (value: string) => {
    navigate({ params: { activeTab: value }, hash: true });
  };

  const handleProfileChange = (value: Profile) => {
    navigate({
      search: (prev) => ({ ...prev, profile: value }),
      hash: true,
      replace: true,
    });

    if (activeTab === 'isochrones') {
      refetchIsochrones();
      setTimeout(() => {
        refetchDirections();
      }, 1000);
    } else {
      refetchDirections();
      setTimeout(() => {
        refetchIsochrones();
      }, 1000);
    }
  };

  return (
    <Sheet open={directionsPanelOpen} modal={false}>
      <Tabs
        value={activeTab}
        className="w-[400px]"
        onValueChange={handleTabChange}
      >
        <SheetContent
          side="left"
          className="w-[400px] max-h-screen gap-1 overflow-y-auto pt-[var(--safe-top)] pb-[var(--safe-bottom)] pl-[var(--safe-left)] sm:max-w-[unset]"
        >
          <SheetHeader className="justify-between">
            <TabsList>
              <TabsTrigger
                value="directions"
                data-testid="directions-tab-button"
                className="px-1.5"
              >
                Directions
              </TabsTrigger>
              <TabsTrigger
                value="lists"
                data-testid="lists-tab-button"
                className="px-1.5"
              >
                Lists
              </TabsTrigger>
              <TabsTrigger
                value="locations"
                data-testid="locations-tab-button"
                className="px-1.5"
              >
                Location
              </TabsTrigger>
              <TabsTrigger
                value="isochrones"
                data-testid="isochrones-tab-button"
                className="px-1.5"
              >
                Isochrones
              </TabsTrigger>
              <TabsTrigger
                value="tiles"
                data-testid="tiles-tab-button"
                className="px-1.5"
              >
                Tiles
              </TabsTrigger>
            </TabsList>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleDirections}
              data-testid="close-directions-button"
            >
              <X className="size-4" />
            </Button>
            <SheetTitle className="sr-only">{tabConfig.title}</SheetTitle>
            <SheetDescription className="sr-only">
              {tabConfig.description}
            </SheetDescription>
          </SheetHeader>

          {activeTab !== 'tiles' &&
            activeTab !== 'locations' &&
            activeTab !== 'lists' && (
              <div className="px-2 mb-1">
                <ProfilePicker
                  loading={loading}
                  onProfileChange={handleProfileChange}
                />
              </div>
            )}

          <TabsContent value="directions" className="flex flex-col gap-3 px-2">
            <DirectionsControl />
          </TabsContent>
          <TabsContent value="lists" className="flex flex-col gap-3 px-2">
            <ListsPanel />
          </TabsContent>
          <TabsContent value="locations" className="flex flex-col gap-3 px-2">
            <LocationsPanel />
          </TabsContent>
          <TabsContent value="isochrones" className="flex flex-col gap-3 px-2">
            <IsochronesControl />
          </TabsContent>
          <TabsContent
            value="tiles"
            className="flex flex-col gap-3 px-2 flex-1 overflow-hidden min-h-0"
          >
            <Suspense fallback={<div>Loading...</div>}>
              <TilesControl />
            </Suspense>
          </TabsContent>

          {activeTab !== 'tiles' && (
            <div className="mt-auto border-t-2 p-2">
              <DataInfoTable />
            </div>
          )}
        </SheetContent>
      </Tabs>
    </Sheet>
  );
};

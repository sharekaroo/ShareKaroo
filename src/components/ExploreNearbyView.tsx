import React, { useCallback, useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import {
  Bookmark,
  Check,
  Compass,
  Crosshair,
  ExternalLink,
  MapPin,
  Search,
  Send,
  Star,
} from 'lucide-react';
import { GLOBAL_HUBS, GlobalHub } from '../data/globalLocations';
import { AdvertisementItem, NearbyPlace, PublicProfile } from '../types/sharekaroo';
import { savePlaceOffline } from '../lib/offlineStore';
import { safeParseJson } from '../lib/imageUtils';
import { t } from '../i18n/translations';
import { SponsoredAdCard } from './SponsoredAdCard';

interface ExploreNearbyViewProps {
  language: string;
  isOnline: boolean;
  exploreAds?: AdvertisementItem[];
  allowExploreAds?: boolean;
  onAdImpression?: (ad: AdvertisementItem) => void;
  onAdCtaClick?: (ad: AdvertisementItem) => void;
  onVisitAdvertiser?: (advertiser: PublicProfile) => void;
  onOpenAdsStudio?: () => void;
  onBroadcastPlace: (place: NearbyPlace, coords: { lat: number; lng: number }) => void;
  onRefreshOffline: () => void;
  onTrackDiscovery: (region: string) => void;
}

const POI_FILTERS: { id: string; label: string; types: string[] }[] = [
  { id: 'all', label: 'All POIs', types: [] },
  { id: 'landmark', label: 'Landmarks & Culture', types: ['tourist_attraction', 'museum', 'park'] },
  { id: 'dining', label: 'Cafés & Dining', types: ['cafe', 'restaurant'] },
  { id: 'transit', label: 'Transit & Harbors', types: ['train_station', 'ferry_terminal', 'airport'] },
];

type AdvancedMarkerAnchor = ReturnType<typeof useAdvancedMarkerRef>[1];

const MarkerWithPopup: React.FC<{
  place: NearbyPlace;
  isSelected: boolean;
  onSelect: (place: NearbyPlace, marker: AdvancedMarkerAnchor) => void;
}> = ({ place, isSelected, onSelect }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  if (!place.location) return null;

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: place.location.latitude, lng: place.location.longitude }}
      onClick={() => onSelect(place, marker)}
    >
      <Pin
        background={isSelected ? '#0D9488' : '#0F172A'}
        borderColor={isSelected ? '#99F6E4' : '#FFFFFF'}
        glyphColor="#FFFFFF"
      />
    </AdvancedMarker>
  );
};

export const ExploreNearbyView: React.FC<ExploreNearbyViewProps> = ({
  language,
  isOnline,
  exploreAds = [],
  allowExploreAds = true,
  onAdImpression,
  onAdCtaClick,
  onVisitAdvertiser,
  onOpenAdsStudio,
  onBroadcastPlace,
  onRefreshOffline,
  onTrackDiscovery,
}) => {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const [center, setCenter] = useState<{ lat: number; lng: number }>({
    lat: GLOBAL_HUBS[0].lat,
    lng: GLOBAL_HUBS[0].lng,
  });
  const [activeHubName, setActiveHubName] = useState<string>(GLOBAL_HUBS[0].name);
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [searchText, setSearchText] = useState('');
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [selectedPlace, setSelectedPlace] = useState<NearbyPlace | null>(null);
  const [selectedMarker, setSelectedMarker] = useState<AdvancedMarkerAnchor>(null);

  const fetchNearby = useCallback(
    async (lat: number, lng: number, filterId: string, hubLabel?: string) => {
      if (!isOnline) {
        setErrorMsg('You are offline. Switch to Insights & Offline Vault to inspect saved places.');
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      try {
        const filterObj = POI_FILTERS.find((f) => f.id === filterId);
        const res = await fetch('/api/places/nearby', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            lat,
            lng,
            radius: 4000,
            includedTypes: filterObj?.types || [],
            languageCode: language,
          }),
        });
        const data = await safeParseJson<{
          error?: { status?: string; message?: string } | string;
          places?: NearbyPlace[];
        }>(res);
        const errStatus = typeof data?.error === 'object' ? data.error?.status : undefined;
        const errMsg = typeof data?.error === 'object' ? data.error?.message : data?.error;
        if (res.status === 429 || errStatus === 'RESOURCE_EXHAUSTED') {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setErrorMsg('Nearby Places quota reached for the demo key.');
          return;
        }
        if (!res.ok) {
          setErrorMsg(errMsg || 'Unable to query nearby places.');
          setPlaces([]);
          return;
        }
        setPlaces(Array.isArray(data.places) ? data.places : []);
        onTrackDiscovery(hubLabel || activeHubName);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Network error loading places.');
      } finally {
        setLoading(false);
      }
    },
    [isOnline, language, activeHubName, onTrackDiscovery]
  );

  useEffect(() => {
    fetchNearby(center.lat, center.lng, activeFilter, activeHubName);
  }, []); // initial load once

  const handleUseLiveGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Browser geolocation is unavailable.');
      return;
    }
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCenter(next);
        setActiveHubName('Live GPS Coordinates');
        setSelectedPlace(null);
        fetchNearby(next.lat, next.lng, activeFilter, 'Live GPS');
      },
      () => {
        setLoading(false);
        setErrorMsg('Location access denied. Select any global city, island, or village below.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSelectHub = (hub: GlobalHub) => {
    const next = { lat: hub.lat, lng: hub.lng };
    setCenter(next);
    setActiveHubName(`${hub.name}, ${hub.country}`);
    setSelectedPlace(null);
    fetchNearby(next.lat, next.lng, activeFilter, hub.country);
  };

  const handleTextSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchText.trim() || !isOnline) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/places/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ textQuery: searchText.trim(), languageCode: language }),
      });
      const data = await safeParseJson<{
        error?: { status?: string; message?: string } | string;
        places?: NearbyPlace[];
      }>(res);
      const errStatus = typeof data?.error === 'object' ? data.error?.status : undefined;
      const errMsg = typeof data?.error === 'object' ? data.error?.message : data?.error;
      if (res.status === 429 || errStatus === 'RESOURCE_EXHAUSTED') {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        setErrorMsg('Places search quota reached.');
        return;
      }
      if (!res.ok) {
        setErrorMsg(errMsg || 'Place search failed.');
        return;
      }
      const list: NearbyPlace[] = Array.isArray(data.places) ? data.places : [];
      setPlaces(list);
      if (list[0]?.location) {
        setCenter({
          lat: list[0].location.latitude,
          lng: list[0].location.longitude,
        });
        setActiveHubName(searchText.trim());
      }
      onTrackDiscovery(searchText.trim());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Search error.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveOffline = async (place: NearbyPlace) => {
    await savePlaceOffline(place);
    setSavedIds((prev) => ({ ...prev, [place.id]: true }));
    onRefreshOffline();
  };

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {t(language, 'nearbyTitle')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
              {activeHubName} · {center.lat.toFixed(4)}, {center.lng.toFixed(4)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleUseLiveGps}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Crosshair className="w-4 h-4" />
            <span>{t(language, 'useMyGps')}</span>
          </button>
        </div>

        {/* Global Search + Type Filters */}
        <div className="flex flex-col md:flex-row gap-3">
          <form onSubmit={handleTextSearch} className="flex-1 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search any city, island, village, or landmark globally..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
              />
            </div>
            <button
              type="submit"
              disabled={!searchText.trim() || loading}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 min-h-[40px]"
            >
              Search
            </button>
          </form>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
            {POI_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setActiveFilter(f.id);
                  fetchNearby(center.lat, center.lng, f.id, activeHubName);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  activeFilter === f.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Connected Cities, Islands & Villages Quick Selector */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {GLOBAL_HUBS.map((hub) => (
            <button
              key={hub.id}
              type="button"
              onClick={() => handleSelectHub(hub)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeHubName.startsWith(hub.name)
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {hub.name} · <span className="capitalize text-slate-400">{hub.settlementType}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Map Canvas */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-slate-900">
        {mapsApiKey ? (
          <div className="w-full h-[380px] sm:h-[440px]">
            <APIProvider apiKey={mapsApiKey} language={language} region="US">
              <GoogleMap
                center={center}
                zoom={13}
                mapId="DEMO_MAP_ID"
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                className="w-full h-full"
              >
                {places.map((place) => (
                  <MarkerWithPopup
                    key={place.id}
                    place={place}
                    isSelected={selectedPlace?.id === place.id}
                    onSelect={(p, marker) => {
                      setSelectedPlace(p);
                      setSelectedMarker(marker);
                    }}
                  />
                ))}

                {selectedPlace && selectedMarker && (
                  <InfoWindow
                    anchor={selectedMarker}
                    onCloseClick={() => setSelectedPlace(null)}
                  >
                    <div className="p-1 max-w-[220px] text-slate-900">
                      <p className="text-xs font-bold">{selectedPlace.displayName?.text}</p>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {selectedPlace.formattedAddress}
                      </p>
                      {selectedPlace.googleMapsUri && (
                        <a
                          href={selectedPlace.googleMapsUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-semibold text-teal-700 underline"
                        >
                          Open in Google Maps
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            </APIProvider>
          </div>
        ) : (
          <div className="h-[260px] flex flex-col items-center justify-center p-6 text-center bg-slate-50 dark:bg-slate-950">
            <Compass className="w-8 h-8 text-teal-600 dark:text-teal-400 mb-2" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Interactive Map Canvas Ready
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md">
              Map tiles render automatically when <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> is active in the runtime environment. Nearby GPS coordinate discovery remains active below.
            </p>
          </div>
        )}
      </div>

      {allowExploreAds && exploreAds.length > 0 && (
        <SponsoredAdCard
          ad={exploreAds[0]}
          variant="banner"
          onImpression={onAdImpression}
          onCtaClick={(clicked) => onAdCtaClick?.(clicked)}
          onVisitAdvertiser={onVisitAdvertiser}
          onOpenAdsStudio={onOpenAdsStudio}
        />
      )}

      {/* Results List */}
      {errorMsg && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 animate-pulse space-y-2"
            >
              <div className="h-4 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {places.map((place) => {
            const isSaved = Boolean(savedIds[place.id]);
            return (
              <div
                key={place.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {place.displayName?.text || 'Point of Interest'}
                    </h3>
                    {typeof place.rating === 'number' && (
                      <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                        <Star className="w-3.5 h-3.5 fill-current" />
                        {place.rating.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {place.primaryTypeDisplayName?.text || place.primaryType || 'Location'}
                    {place.formattedAddress ? ` · ${place.formattedAddress}` : ''}
                  </p>
                  {place.location && (
                    <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-1.5 flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      {place.location.latitude.toFixed(5)}, {place.location.longitude.toFixed(5)}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onBroadcastPlace(place, center)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 transition-colors min-h-[36px]"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t(language, 'broadcastFinding')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSaveOffline(place)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
                  >
                    {isSaved ? <Check className="w-3.5 h-3.5 text-teal-600" /> : <Bookmark className="w-3.5 h-3.5" />}
                    <span>{isSaved ? t(language, 'savedOffline') : t(language, 'saveOffline')}</span>
                  </button>

                  {place.googleMapsUri && (
                    <a
                      href={place.googleMapsUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      <span>Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

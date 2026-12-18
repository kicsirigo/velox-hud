import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  LocateFixed,
  MapPin,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { vincentyDistanceMeters } from '../../core/geo/distance';
import { DISTANCE_UNIT_LABELS, formatDistance } from '../../core/telemetry/units';
import type {
  DistanceUnit,
  ParkingSpot,
  PermissionStatusState,
  SignalState,
  TrackPoint,
} from '../../core/types';
import 'leaflet/dist/leaflet.css';

export interface LiveMapViewProps {
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly accuracyMeters?: number | null;
  readonly headingDeg: number;
  readonly signalState?: SignalState;
  readonly permissionState?: PermissionStatusState;
  readonly sourceError?: string | null;
  readonly isSimulated?: boolean;
  readonly trackPoints: readonly TrackPoint[];
  readonly parkingSpot: ParkingSpot | null;
  readonly distanceUnit: DistanceUnit;
  readonly onLocateMe?: () => Promise<boolean>;
  readonly onSaveParking: () => Promise<boolean>;
  readonly onClearParking: () => Promise<void>;
}

const DEFAULT_CENTER: [number, number] = [47.4979, 19.0402];

export function LiveMapView({
  latitude,
  longitude,
  accuracyMeters = null,
  headingDeg,
  signalState = 'lost',
  permissionState = 'prompt',
  sourceError = null,
  isSimulated = false,
  trackPoints,
  parkingSpot,
  distanceUnit,
  onLocateMe,
  onSaveParking,
  onClearParking,
}: LiveMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<import('leaflet').Map | null>(null);
  const polylineRef = useRef<import('leaflet').Polyline | null>(null);
  const accuracyCircleRef = useRef<import('leaflet').Circle | null>(null);
  const pulseRingRef = useRef<import('leaflet').CircleMarker | null>(null);
  const positionMarkerRef = useRef<import('leaflet').CircleMarker | null>(null);
  const headingLineRef = useRef<import('leaflet').Polyline | null>(null);
  const parkingMarkerRef = useRef<import('leaflet').CircleMarker | null>(null);
  const leafletRef = useRef<typeof import('leaflet') | null>(null);
  const hasCenteredOnceRef = useRef(false);

  const [mapReady, setMapReady] = useState(false);
  const [following, setFollowing] = useState(true);
  const [locating, setLocating] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [tileError, setTileError] = useState(false);

  const hasFix = latitude !== null && longitude !== null;

  useEffect(() => {
    const onOnline = () => {
      setIsOffline(false);
      setTileError(false);
    };
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Initialize Leaflet dynamically
  useEffect(() => {
    let cancelled = false;

    async function initMap() {
      if (!mapContainerRef.current || mapInstanceRef.current) {
        return;
      }
      const L = await import('leaflet');
      if (cancelled || !mapContainerRef.current) {
        return;
      }
      leafletRef.current = L;

      const startLat = latitude ?? DEFAULT_CENTER[0];
      const startLon = longitude ?? DEFAULT_CENTER[1];

      const map = L.map(mapContainerRef.current, {
        center: [startLat, startLon],
        zoom: hasFix ? 16 : 13,
        zoomControl: true,
        attributionControl: true,
      });

      const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      });
      tiles.on('tileerror', () => {
        setTileError(true);
      });
      tiles.addTo(map);

      // Pause auto-follow when user manually pans/drags the map
      map.on('dragstart', () => {
        setFollowing(false);
      });

      mapInstanceRef.current = map;
      if (hasFix) {
        hasCenteredOnceRef.current = true;
      }
      setMapReady(true);
    }

    void initMap();

    return () => {
      cancelled = true;
      setMapReady(false);
      hasCenteredOnceRef.current = false;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        polylineRef.current = null;
        accuracyCircleRef.current = null;
        pulseRingRef.current = null;
        positionMarkerRef.current = null;
        headingLineRef.current = null;
        parkingMarkerRef.current = null;
      }
    };
  }, []);

  // Update live position dot, pulsing accuracy ring, heading cone, and polyline
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapInstanceRef.current;
    if (!mapReady || !L || !map) {
      return;
    }

    if (latitude !== null && longitude !== null) {
      const pos: [number, number] = [latitude, longitude];
      const radiusMeters =
        accuracyMeters !== null && Number.isFinite(accuracyMeters) && accuracyMeters > 0
          ? Math.max(8, Math.min(accuracyMeters, 500))
          : 15;

      // Accuracy radius circle (meters)
      if (!accuracyCircleRef.current) {
        accuracyCircleRef.current = L.circle(pos, {
          radius: radiusMeters,
          color: '#3B82F6',
          weight: 1.5,
          opacity: 0.45,
          fillColor: '#3B82F6',
          fillOpacity: 0.14,
          interactive: false,
        }).addTo(map);
      } else {
        accuracyCircleRef.current.setLatLng(pos);
        accuracyCircleRef.current.setRadius(radiusMeters);
      }

      // Pulsing halo ring around live position dot
      if (!pulseRingRef.current) {
        pulseRingRef.current = L.circleMarker(pos, {
          radius: 15,
          color: '#3B82F6',
          weight: 2,
          opacity: 0.55,
          fillColor: '#3B82F6',
          fillOpacity: 0.2,
          className: 'velox-gps-pulse',
          interactive: false,
        }).addTo(map);
      } else {
        pulseRingRef.current.setLatLng(pos);
      }

      // Crisp inner live position dot
      if (!positionMarkerRef.current) {
        positionMarkerRef.current = L.circleMarker(pos, {
          radius: 7,
          color: '#FFFFFF',
          weight: 2.5,
          fillColor: '#3B82F6',
          fillOpacity: 1,
        }).addTo(map);
      } else {
        positionMarkerRef.current.setLatLng(pos);
      }

      // Short heading vector cone
      const rad = (headingDeg * Math.PI) / 180;
      const tipLat = latitude + 0.0008 * Math.cos(rad);
      const tipLon =
        longitude + (0.0008 * Math.sin(rad)) / Math.max(0.2, Math.cos((latitude * Math.PI) / 180));
      const coneCoords: [number, number][] = [pos, [tipLat, tipLon]];

      if (!headingLineRef.current) {
        headingLineRef.current = L.polyline(coneCoords, {
          color: '#F59E0B',
          weight: 4,
          opacity: 0.9,
          interactive: false,
        }).addTo(map);
      } else {
        headingLineRef.current.setLatLngs(coneCoords);
      }

      if (following) {
        if (!hasCenteredOnceRef.current) {
          hasCenteredOnceRef.current = true;
          map.setView(pos, Math.max(map.getZoom(), 16), { animate: false });
        } else {
          map.panTo(pos, { animate: false });
        }
      }
    }

    if (trackPoints.length > 1) {
      const coords = trackPoints.map((pt): [number, number] => [pt.latitude, pt.longitude]);
      if (!polylineRef.current) {
        polylineRef.current = L.polyline(coords, {
          color: '#3B82F6',
          weight: 4,
          opacity: 0.85,
        }).addTo(map);
      } else {
        polylineRef.current.setLatLngs(coords);
      }
    } else if (polylineRef.current) {
      polylineRef.current.remove();
      polylineRef.current = null;
    }
  }, [mapReady, latitude, longitude, accuracyMeters, headingDeg, trackPoints, following]);

  // Update parking spot marker
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapInstanceRef.current;
    if (!mapReady || !L || !map) {
      return;
    }

    if (parkingSpot) {
      const pos: [number, number] = [parkingSpot.latitude, parkingSpot.longitude];
      if (!parkingMarkerRef.current) {
        parkingMarkerRef.current = L.circleMarker(pos, {
          radius: 9,
          color: '#FFFFFF',
          weight: 2,
          fillColor: '#22C55E',
          fillOpacity: 0.95,
        })
          .bindTooltip('Parked Vehicle')
          .addTo(map);
      } else {
        parkingMarkerRef.current.setLatLng(pos);
      }
    } else if (parkingMarkerRef.current) {
      parkingMarkerRef.current.remove();
      parkingMarkerRef.current = null;
    }
  }, [mapReady, parkingSpot]);

  const handleLocateMe = useCallback(async () => {
    setFollowing(true);

    const map = mapInstanceRef.current;
    if (map && latitude !== null && longitude !== null) {
      hasCenteredOnceRef.current = true;
      map.setView([latitude, longitude], Math.max(map.getZoom(), 16), { animate: true });
    }

    if (onLocateMe) {
      setLocating(true);
      try {
        await onLocateMe();
      } finally {
        setLocating(false);
      }
    }
  }, [latitude, longitude, onLocateMe]);

  const distanceToParkingMeters =
    parkingSpot && latitude !== null && longitude !== null
      ? vincentyDistanceMeters(latitude, longitude, parkingSpot.latitude, parkingSpot.longitude)
      : null;

  const isDenied = permissionState === 'denied';
  const isUnsupported = permissionState === 'unsupported';
  const distUnitLabel = DISTANCE_UNIT_LABELS[distanceUnit];
  const parkingDistanceLabel =
    distanceToParkingMeters !== null
      ? distanceToParkingMeters < 1000 && distanceUnit === 'km'
        ? `${Math.round(distanceToParkingMeters)} m`
        : `${formatDistance(distanceToParkingMeters, distanceUnit, 2)} ${distUnitLabel}`
      : null;

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col gap-2">
      {(isOffline || tileError) && (
        <div
          role="status"
          aria-live="polite"
          className="flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium velox-elevated"
          style={{ color: 'var(--status-warn)' }}
        >
          <WifiOff size={15} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          <span className="truncate">
            Map tiles unavailable offline. Core GNSS speedometer &amp; track logging remain active.
          </span>
        </div>
      )}

      {/* Full-Bleed Map Stage with Touch Isolation & Floating Overlays */}
      <div
        className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border touch-none overscroll-none"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
        }}
      >
        <div
          ref={mapContainerRef}
          aria-label="Live GPS map"
          className="h-full w-full touch-none overscroll-none"
        />

        {/* Top-Right GPS Status Pill / Permission Prompt */}
        <div className="pointer-events-none absolute right-2.5 top-2.5 z-[1000] flex max-w-[calc(100%-5rem)] flex-col items-end gap-1.5">
          {!hasFix ? (
            <div
              role="status"
              aria-live="polite"
              data-testid="map-gps-status"
              className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-lg backdrop-blur-sm"
              style={{
                backgroundColor: 'rgba(10, 10, 14, 0.88)',
                borderColor: isDenied ? 'var(--status-alert)' : 'var(--border-subtle)',
                color: isDenied ? 'var(--status-alert)' : 'var(--text-primary)',
              }}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  isDenied || isUnsupported ? '' : 'velox-gps-pulse'
                }`}
                style={{
                  backgroundColor:
                    isDenied || isUnsupported ? 'var(--status-alert)' : 'var(--status-warn)',
                }}
                aria-hidden="true"
              />
              <span>
                {isDenied
                  ? 'Location permission denied'
                  : isUnsupported
                    ? 'GPS unavailable on this device'
                    : sourceError
                      ? sourceError
                      : 'Locating GPS…'}
              </span>
              {(isDenied || sourceError) && !isUnsupported && onLocateMe && (
                <button
                  type="button"
                  onClick={() => void handleLocateMe()}
                  disabled={locating}
                  className="velox-touch-target inline-flex items-center rounded-lg px-2.5 text-xs font-bold velox-accent-btn disabled:opacity-60"
                >
                  Enable Location
                </button>
              )}
            </div>
          ) : (
            <div
              role="status"
              aria-live="polite"
              data-testid="map-gps-status"
              className="flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-semibold shadow-md backdrop-blur-sm velox-tabular"
              style={{
                backgroundColor: 'rgba(10, 10, 14, 0.82)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  backgroundColor: isSimulated
                    ? 'var(--color-accent)'
                    : signalState === 'locked'
                      ? 'var(--status-lock)'
                      : '#3B82F6',
                }}
                aria-hidden="true"
              />
              <span>
                {isSimulated
                  ? 'SIM GPS'
                  : accuracyMeters !== null && Number.isFinite(accuracyMeters)
                    ? `GPS ±${Math.round(accuracyMeters)}m`
                    : 'GPS Active'}
              </span>
            </div>
          )}
        </div>

        {/* Bottom-Left Floating Translucent Parking Pin Pill (clears OSM attribution) */}
        <div
          data-testid="map-parking-pill"
          className="absolute bottom-10 left-3 z-[1000] flex max-w-[calc(100%-5.5rem)] items-center gap-1.5 rounded-full border px-2 py-1 text-xs font-semibold shadow-lg backdrop-blur-md"
          style={{
            backgroundColor: 'rgba(10, 10, 14, 0.84)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          {parkingSpot ? (
            <>
              <MapPin
                size={14}
                strokeWidth={2}
                aria-hidden="true"
                className="ml-1 shrink-0"
                style={{ color: 'var(--status-lock)' }}
              />
              <span className="truncate velox-tabular">
                {parkingDistanceLabel ? `Car: ${parkingDistanceLabel}` : 'Car Pinned'}
              </span>
              <span aria-hidden="true" style={{ color: 'var(--text-secondary)' }}>
                ·
              </span>
              <button
                type="button"
                onClick={() => void onClearParking()}
                aria-label="Clear saved parking pin"
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full px-2 text-xs font-semibold transition-colors"
                style={{ color: 'var(--status-alert)' }}
              >
                <Trash2 size={13} strokeWidth={2} aria-hidden="true" />
                <span>Clear</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void onSaveParking()}
              disabled={!hasFix}
              aria-label="Save current location as parking pin"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition-colors disabled:opacity-45"
              style={{ color: 'var(--text-primary)' }}
            >
              <MapPin
                size={14}
                strokeWidth={2}
                aria-hidden="true"
                style={{ color: 'var(--color-accent)' }}
              />
              <span>Pin Car</span>
            </button>
          )}
        </div>

        {/* Bottom-Right Accessible Locate Me / Follow GPS Button (>= 48x48px, clears OSM attribution) */}
        <button
          type="button"
          onClick={() => void handleLocateMe()}
          aria-label={
            following ? 'Following GPS location — tap to re-center' : 'Locate me and follow GPS'
          }
          aria-pressed={following}
          title={following ? 'Following GPS' : 'Locate Me'}
          className={`velox-touch-target absolute bottom-10 right-3 z-[1000] inline-flex items-center justify-center rounded-xl border shadow-lg transition-colors ${
            following && hasFix ? 'velox-accent-btn' : 'velox-elevated'
          }`}
          style={
            following && hasFix
              ? { borderColor: 'transparent' }
              : {
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }
          }
        >
          {following && hasFix ? (
            <LocateFixed
              size={22}
              strokeWidth={2}
              aria-hidden="true"
              className={locating ? 'animate-pulse' : undefined}
            />
          ) : (
            <Crosshair
              size={22}
              strokeWidth={2}
              aria-hidden="true"
              className={locating ? 'animate-pulse' : undefined}
            />
          )}
        </button>
      </div>
    </div>
  );
}

export default LiveMapView;

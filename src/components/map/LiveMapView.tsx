import { useEffect, useRef, useState } from 'react';
import { MapPin, Navigation, Trash2, WifiOff } from 'lucide-react';
import { vincentyDistanceMeters } from '../../core/geo/distance';
import { formatDistance } from '../../core/telemetry/units';
import type { DistanceUnit, ParkingSpot, TrackPoint } from '../../core/types';
import 'leaflet/dist/leaflet.css';

export interface LiveMapViewProps {
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly headingDeg: number;
  readonly trackPoints: readonly TrackPoint[];
  readonly parkingSpot: ParkingSpot | null;
  readonly distanceUnit: DistanceUnit;
  readonly onSaveParking: () => Promise<boolean>;
  readonly onClearParking: () => Promise<void>;
}

const DEFAULT_CENTER: [number, number] = [47.4979, 19.0402];

export function LiveMapView({
  latitude,
  longitude,
  headingDeg,
  trackPoints,
  parkingSpot,
  distanceUnit,
  onSaveParking,
  onClearParking,
}: LiveMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<import('leaflet').Map | null>(null);
  const polylineRef = useRef<import('leaflet').Polyline | null>(null);
  const positionMarkerRef = useRef<import('leaflet').CircleMarker | null>(null);
  const headingLineRef = useRef<import('leaflet').Polyline | null>(null);
  const parkingMarkerRef = useRef<import('leaflet').CircleMarker | null>(null);
  const leafletRef = useRef<typeof import('leaflet') | null>(null);

  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [tileError, setTileError] = useState(false);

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
        zoom: 15,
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

      mapInstanceRef.current = map;
    }

    void initMap();

    return () => {
      cancelled = true;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        polylineRef.current = null;
        positionMarkerRef.current = null;
        headingLineRef.current = null;
        parkingMarkerRef.current = null;
      }
    };
  }, []);

  // Update position, heading cone, and polyline
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapInstanceRef.current;
    if (!L || !map) {
      return;
    }

    if (latitude !== null && longitude !== null) {
      const pos: [number, number] = [latitude, longitude];
      if (!positionMarkerRef.current) {
        positionMarkerRef.current = L.circleMarker(pos, {
          radius: 8,
          color: '#FFFFFF',
          weight: 2,
          fillColor: '#F59E0B',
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
        }).addTo(map);
      } else {
        headingLineRef.current.setLatLngs(coneCoords);
      }

      map.panTo(pos, { animate: false });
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
  }, [latitude, longitude, headingDeg, trackPoints]);

  // Update parking spot marker
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapInstanceRef.current;
    if (!L || !map) {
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
  }, [parkingSpot]);

  const distanceToParkingMeters =
    parkingSpot && latitude !== null && longitude !== null
      ? vincentyDistanceMeters(latitude, longitude, parkingSpot.latitude, parkingSpot.longitude)
      : null;

  return (
    <div className="flex h-full min-h-[380px] w-full flex-col gap-3">
      {(isOffline || tileError) && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium velox-elevated"
          style={{ color: 'var(--status-warn)' }}
        >
          <WifiOff size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          <span>
            Map tiles unavailable offline. Core GNSS speedometer, track logging, and parking coordinates remain fully active.
          </span>
        </div>
      )}

      <div
        ref={mapContainerRef}
        aria-label="Live GPS map"
        className="relative min-h-[300px] flex-1 overflow-hidden rounded-2xl border"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3 velox-surface">
        <div className="flex items-center gap-2 text-xs">
          <Navigation size={16} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
          <div>
            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              {parkingSpot ? 'Parking Pin Saved' : 'No Parking Pin'}
            </div>
            <div className="velox-tabular" style={{ color: 'var(--text-secondary)' }}>
              {distanceToParkingMeters !== null
                ? `${formatDistance(distanceToParkingMeters, distanceUnit, 2)} from car`
                : parkingSpot
                  ? `${parkingSpot.latitude.toFixed(5)}, ${parkingSpot.longitude.toFixed(5)}`
                  : 'Save current GNSS coordinates to mark your car'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void onSaveParking()}
            disabled={latitude === null || longitude === null}
            aria-label="Save current location as parking pin"
            className="velox-touch-target inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold velox-accent-btn disabled:opacity-45"
          >
            <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Pin Car</span>
          </button>

          {parkingSpot && (
            <button
              type="button"
              onClick={() => void onClearParking()}
              aria-label="Clear saved parking pin"
              className="velox-touch-target inline-flex items-center justify-center rounded-xl velox-elevated"
              style={{ color: 'var(--status-alert)' }}
            >
              <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default LiveMapView;

import '@testing-library/jest-dom/vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockDragHandlers: Array<() => void> = [];
const mockMap = {
  on: vi.fn((event: string, cb: () => void) => {
    if (event === 'dragstart') {
      mockDragHandlers.push(cb);
    }
    return mockMap;
  }),
  setView: vi.fn(),
  panTo: vi.fn(),
  getZoom: vi.fn(() => 15),
  remove: vi.fn(),
};

const mockTileLayer = {
  on: vi.fn(),
  addTo: vi.fn(),
};

const mockCircle = {
  addTo: vi.fn(() => mockCircle),
  setLatLng: vi.fn(),
  setRadius: vi.fn(),
  remove: vi.fn(),
};

const mockCircleMarker = {
  addTo: vi.fn(() => mockCircleMarker),
  setLatLng: vi.fn(),
  bindTooltip: vi.fn(() => mockCircleMarker),
  remove: vi.fn(),
};

const mockPolyline = {
  addTo: vi.fn(() => mockPolyline),
  setLatLngs: vi.fn(),
  remove: vi.fn(),
};

const leafletMock = {
  map: vi.fn(() => mockMap),
  tileLayer: vi.fn(() => mockTileLayer),
  circle: vi.fn(() => mockCircle),
  circleMarker: vi.fn(() => mockCircleMarker),
  polyline: vi.fn(() => mockPolyline),
};

vi.mock('leaflet', () => ({
  default: leafletMock,
  ...leafletMock,
}));

import { LiveMapView } from '../../src/components/map/LiveMapView';

describe('LiveMapView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDragHandlers.length = 0;
  });

  it('shows Locating GPS status pill when no fix is present and triggers onLocateMe on Locate Me click', async () => {
    const user = userEvent.setup();
    const onLocateMe = vi.fn().mockResolvedValue(true);

    render(
      <LiveMapView
        latitude={null}
        longitude={null}
        headingDeg={0}
        trackPoints={[]}
        parkingSpot={null}
        distanceUnit="km"
        onLocateMe={onLocateMe}
        onSaveParking={vi.fn().mockResolvedValue(false)}
        onClearParking={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByTestId('map-gps-status')).toHaveTextContent(/locating gps/i);

    const locateBtn = screen.getByRole('button', { name: /locate me|following gps/i });
    expect(locateBtn).toBeInTheDocument();

    await user.click(locateBtn);
    expect(onLocateMe).toHaveBeenCalledTimes(1);
  });

  it('shows permission denied banner with Enable Location button when permissionState is denied', async () => {
    const user = userEvent.setup();
    const onLocateMe = vi.fn().mockResolvedValue(true);

    render(
      <LiveMapView
        latitude={null}
        longitude={null}
        headingDeg={0}
        permissionState="denied"
        trackPoints={[]}
        parkingSpot={null}
        distanceUnit="km"
        onLocateMe={onLocateMe}
        onSaveParking={vi.fn().mockResolvedValue(false)}
        onClearParking={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByTestId('map-gps-status')).toHaveTextContent(/location permission denied/i);

    const enableBtn = screen.getByRole('button', { name: /enable location/i });
    await user.click(enableBtn);
    expect(onLocateMe).toHaveBeenCalledTimes(1);
  });

  it('renders live accuracy ring, position dot, and heading cone as soon as a fix is present even without recording', async () => {
    render(
      <LiveMapView
        latitude={47.4979}
        longitude={19.0402}
        accuracyMeters={8}
        headingDeg={90}
        signalState="locked"
        permissionState="granted"
        trackPoints={[]}
        parkingSpot={null}
        distanceUnit="km"
        onLocateMe={vi.fn().mockResolvedValue(true)}
        onSaveParking={vi.fn().mockResolvedValue(true)}
        onClearParking={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByTestId('map-gps-status')).toHaveTextContent(/GPS ±8m/);

    await waitFor(() => {
      expect(leafletMock.circle).toHaveBeenCalledWith(
        [47.4979, 19.0402],
        expect.objectContaining({ radius: 8 }),
      );
      // Pulsing halo + inner position dot
      expect(leafletMock.circleMarker).toHaveBeenCalledTimes(2);
      // Heading vector cone
      expect(leafletMock.polyline).toHaveBeenCalledTimes(1);
    });
  });

  it('pauses auto-follow when user drags the map and re-centers when Locate Me is tapped', async () => {
    const user = userEvent.setup();
    const onLocateMe = vi.fn().mockResolvedValue(true);

    render(
      <LiveMapView
        latitude={47.5}
        longitude={19.05}
        accuracyMeters={12}
        headingDeg={180}
        signalState="locked"
        permissionState="granted"
        trackPoints={[]}
        parkingSpot={null}
        distanceUnit="km"
        onLocateMe={onLocateMe}
        onSaveParking={vi.fn().mockResolvedValue(true)}
        onClearParking={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await waitFor(() => {
      expect(mockMap.on).toHaveBeenCalledWith('dragstart', expect.any(Function));
    });

    const locateBtn = screen.getByRole('button', { name: /following gps|locate me/i });
    expect(locateBtn).toHaveAttribute('aria-pressed', 'true');

    // Simulate user dragging the Leaflet map
    act(() => {
      mockDragHandlers.forEach((cb) => cb());
    });

    expect(locateBtn).toHaveAttribute('aria-pressed', 'false');

    // Tap Locate Me -> re-enables auto-follow, calls setView & onLocateMe
    await user.click(locateBtn);

    expect(locateBtn).toHaveAttribute('aria-pressed', 'true');
    expect(mockMap.setView).toHaveBeenCalledWith([47.5, 19.05], 16, { animate: true });
    expect(onLocateMe).toHaveBeenCalledTimes(1);
  });

  it('renders floating single-row parking pill with Pin Car and Clear actions', async () => {
    const user = userEvent.setup();
    const onSaveParking = vi.fn().mockResolvedValue(true);
    const onClearParking = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <LiveMapView
        latitude={47.5}
        longitude={19.05}
        accuracyMeters={6}
        headingDeg={90}
        signalState="locked"
        permissionState="granted"
        trackPoints={[]}
        parkingSpot={null}
        distanceUnit="km"
        onLocateMe={vi.fn().mockResolvedValue(true)}
        onSaveParking={onSaveParking}
        onClearParking={onClearParking}
      />,
    );

    const pill = screen.getByTestId('map-parking-pill');
    expect(pill).toHaveTextContent(/pin car/i);
    await user.click(screen.getByRole('button', { name: /save current location as parking pin/i }));
    expect(onSaveParking).toHaveBeenCalledTimes(1);

    rerender(
      <LiveMapView
        latitude={47.501}
        longitude={19.05}
        accuracyMeters={6}
        headingDeg={90}
        signalState="locked"
        permissionState="granted"
        trackPoints={[]}
        parkingSpot={{
          latitude: 47.5,
          longitude: 19.05,
          savedAtMs: 1_700_000_000_000,
          accuracyMeters: 5,
        }}
        distanceUnit="km"
        onLocateMe={vi.fn().mockResolvedValue(true)}
        onSaveParking={onSaveParking}
        onClearParking={onClearParking}
      />,
    );

    expect(screen.getByTestId('map-parking-pill')).toHaveTextContent(/Car:\s*\d+\s*m/i);
    await user.click(screen.getByRole('button', { name: /clear saved parking pin/i }));
    expect(onClearParking).toHaveBeenCalledTimes(1);
  });
});

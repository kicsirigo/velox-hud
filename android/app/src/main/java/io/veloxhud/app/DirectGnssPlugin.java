package io.veloxhud.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.GnssStatus;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

/**
 * Pure offline hardware GNSS plugin backed directly by Android's LocationManager.GPS_PROVIDER
 * and GnssStatus.Callback. Avoids Google Play Services FusedLocationProviderClient and
 * SettingsClient so the app never prompts for Wi-Fi / Google Location Accuracy.
 */
@CapacitorPlugin(
    name = "DirectGnss",
    permissions = {
        @Permission(
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            },
            alias = "location"
        )
    }
)
public class DirectGnssPlugin extends Plugin {

    private static final long MIN_TIME_MS = 250L;
    private static final float MIN_DISTANCE_METERS = 0f;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private LocationListener locationListener;
    private GnssStatus.Callback gnssStatusCallback;
    private volatile int satellitesUsed = 0;
    private volatile int satellitesVisible = 0;

    @PluginMethod
    public void startWatch(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context unavailable");
            return;
        }

        if (!hasFineLocationPermission(context)) {
            call.reject("Location permission denied");
            return;
        }

        LocationManager locationManager = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (locationManager == null) {
            call.reject("LocationManager unavailable");
            return;
        }

        if (!locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            call.reject("GPS provider is disabled");
            return;
        }

        mainHandler.post(() -> registerHardwareGnss(context, locationManager, call));
    }

    @PluginMethod
    public void stopWatch(PluginCall call) {
        mainHandler.post(() -> {
            unregisterHardwareGnss();
            call.resolve();
        });
    }

    @PluginMethod
    @SuppressLint("MissingPermission")
    public void getLastKnownFix(PluginCall call) {
        Context context = getContext();
        if (context == null || !hasFineLocationPermission(context)) {
            call.resolve(unavailableResult());
            return;
        }

        LocationManager locationManager = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (locationManager == null) {
            call.resolve(unavailableResult());
            return;
        }

        try {
            Location lastKnown = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            if (lastKnown == null) {
                call.resolve(unavailableResult());
                return;
            }
            JSObject result = locationToJSObject(lastKnown);
            result.put("available", true);
            call.resolve(result);
        } catch (SecurityException | IllegalArgumentException ex) {
            call.resolve(unavailableResult());
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            unregisterHardwareGnss();
        } else {
            mainHandler.post(this::unregisterHardwareGnss);
        }
        super.handleOnDestroy();
    }

    @SuppressLint("MissingPermission")
    private void registerHardwareGnss(
        @NonNull Context context,
        @NonNull LocationManager locationManager,
        @NonNull PluginCall call
    ) {
        unregisterHardwareGnss();

        LocationListener listener = new LocationListener() {
            @Override
            public void onLocationChanged(@NonNull Location location) {
                notifyListeners("gnssFix", locationToJSObject(location));
            }

            @Override
            public void onProviderEnabled(@NonNull String provider) {}

            @Override
            public void onProviderDisabled(@NonNull String provider) {}

            @SuppressWarnings("deprecation")
            @Override
            public void onStatusChanged(String provider, int status, Bundle extras) {}
        };

        try {
            locationManager.requestLocationUpdates(
                LocationManager.GPS_PROVIDER,
                MIN_TIME_MS,
                MIN_DISTANCE_METERS,
                listener,
                Looper.getMainLooper()
            );
            locationListener = listener;
        } catch (SecurityException | IllegalArgumentException ex) {
            call.reject(ex.getMessage() != null ? ex.getMessage() : "Failed to start GPS watch", ex);
            return;
        }

        registerGnssStatus(context, locationManager);

        try {
            Location lastKnown = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            if (lastKnown != null) {
                notifyListeners("gnssFix", locationToJSObject(lastKnown));
            }
        } catch (SecurityException | IllegalArgumentException ignored) {
            // Live updates will still arrive once satellites lock.
        }

        JSObject result = new JSObject();
        result.put("watching", true);
        call.resolve(result);
    }

    @SuppressLint("MissingPermission")
    private void registerGnssStatus(@NonNull Context context, @NonNull LocationManager locationManager) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) {
            return;
        }

        GnssStatus.Callback callback = new GnssStatus.Callback() {
            @Override
            public void onSatelliteStatusChanged(@NonNull GnssStatus status) {
                int total = status.getSatelliteCount();
                int used = 0;
                for (int i = 0; i < total; i++) {
                    if (status.usedInFix(i)) {
                        used++;
                    }
                }
                satellitesVisible = total;
                satellitesUsed = used;
            }

            @Override
            public void onStopped() {
                satellitesUsed = 0;
                satellitesVisible = 0;
            }
        };

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                locationManager.registerGnssStatusCallback(
                    ContextCompat.getMainExecutor(context),
                    callback
                );
            } else {
                registerGnssStatusLegacy(locationManager, callback);
            }
            gnssStatusCallback = callback;
        } catch (SecurityException ignored) {
            gnssStatusCallback = null;
        }
    }

    @SuppressLint("MissingPermission")
    @SuppressWarnings("deprecation")
    private void registerGnssStatusLegacy(
        @NonNull LocationManager locationManager,
        @NonNull GnssStatus.Callback callback
    ) {
        locationManager.registerGnssStatusCallback(callback, mainHandler);
    }

    private void unregisterHardwareGnss() {
        Context context = getContext();
        LocationManager locationManager =
            context != null ? (LocationManager) context.getSystemService(Context.LOCATION_SERVICE) : null;

        if (locationListener != null) {
            if (locationManager != null) {
                try {
                    locationManager.removeUpdates(locationListener);
                } catch (SecurityException ignored) {
                    // Best-effort cleanup.
                }
            }
            locationListener = null;
        }

        if (gnssStatusCallback != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            if (locationManager != null) {
                try {
                    locationManager.unregisterGnssStatusCallback(gnssStatusCallback);
                } catch (SecurityException ignored) {
                    // Best-effort cleanup.
                }
            }
            gnssStatusCallback = null;
        }

        satellitesUsed = 0;
        satellitesVisible = 0;
    }

    private boolean hasFineLocationPermission(@NonNull Context context) {
        return (
            ActivityCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    private JSObject unavailableResult() {
        JSObject result = new JSObject();
        result.put("available", false);
        return result;
    }

    private JSObject locationToJSObject(@NonNull Location location) {
        JSObject obj = new JSObject();
        obj.put("latitude", location.getLatitude());
        obj.put("longitude", location.getLongitude());
        obj.put("accuracyMeters", location.hasAccuracy() ? (double) location.getAccuracy() : 999.0);
        if (location.hasSpeed()) {
            obj.put("dopplerSpeedMs", (double) location.getSpeed());
        }
        if (location.hasBearing()) {
            obj.put("headingDeg", (double) location.getBearing());
        }
        if (location.hasAltitude()) {
            obj.put("altitudeMeters", location.getAltitude());
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && location.hasVerticalAccuracy()) {
            obj.put("altitudeAccuracyMeters", (double) location.getVerticalAccuracyMeters());
        }
        long timestamp = location.getTime();
        obj.put("timestampMs", timestamp > 0L ? timestamp : System.currentTimeMillis());
        obj.put("satellitesUsed", satellitesUsed);
        obj.put("satellitesVisible", satellitesVisible);
        return obj;
    }
}

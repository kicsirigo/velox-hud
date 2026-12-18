package io.veloxhud.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.Display;
import android.view.Surface;
import android.view.WindowManager;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Hardware 9-axis Android compass plugin backed by SensorManager (TYPE_ROTATION_VECTOR
 * with TYPE_ACCELEROMETER + TYPE_MAGNETIC_FIELD fallback).
 *
 * Uses continuous horizontal projection of screen-top and back-camera vectors to remain
 * free of gimbal lock across flat, handheld, and upright windshield-mount orientations in
 * all four screen rotations, with GeomagneticField declination for True North.
 */
@CapacitorPlugin(name = "NativeCompass")
public class NativeCompassPlugin extends Plugin implements SensorEventListener {

    private static final long MIN_EMIT_INTERVAL_MS = 33L; // ~30 Hz bridge rate
    private static final double CIRCULAR_SMOOTH_ALPHA = 0.28;
    private static final float FALLBACK_ACCEL_ALPHA = 0.85f;
    private static final float FALLBACK_MAG_ALPHA = 0.80f;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final float[] rotationMatrix = new float[9];
    private final float[] fallbackGravity = new float[3];
    private final float[] fallbackMagnetic = new float[3];
    private boolean hasFallbackGravity = false;
    private boolean hasFallbackMagnetic = false;

    private SensorManager sensorManager;
    private boolean watching = false;
    private boolean usingRotationVector = false;

    private boolean hasSmoothed = false;
    private double smoothSin = 0.0;
    private double smoothCos = 1.0;
    private long lastEmitMs = 0L;
    private volatile float declinationDeg = 0f;
    private volatile int sensorAccuracy = SensorManager.SENSOR_STATUS_ACCURACY_MEDIUM;

    @PluginMethod
    public void startWatch(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context unavailable");
            return;
        }

        SensorManager sm = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
        if (sm == null) {
            call.reject("SensorManager unavailable");
            return;
        }

        mainHandler.post(() -> {
            stopSensorsInternal();
            sensorManager = sm;
            hasSmoothed = false;
            hasFallbackGravity = false;
            hasFallbackMagnetic = false;
            lastEmitMs = 0L;

            seedDeclinationFromLastKnownGps(context);

            Sensor rotSensor = sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
            if (rotSensor != null) {
                usingRotationVector = true;
                watching = sm.registerListener(this, rotSensor, SensorManager.SENSOR_DELAY_GAME);
            } else {
                usingRotationVector = false;
                Sensor accel = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
                Sensor mag = sm.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD);
                if (accel == null || mag == null) {
                    call.reject("Compass sensors unavailable on this device");
                    return;
                }
                boolean aOk = sm.registerListener(this, accel, SensorManager.SENSOR_DELAY_GAME);
                boolean mOk = sm.registerListener(this, mag, SensorManager.SENSOR_DELAY_GAME);
                watching = aOk && mOk;
            }

            if (!watching) {
                stopSensorsInternal();
                call.reject("Failed to register compass sensor listener");
                return;
            }

            JSObject res = new JSObject();
            res.put("watching", true);
            res.put("sensor", usingRotationVector ? "rotation_vector" : "accel_mag");
            call.resolve(res);
        });
    }

    @PluginMethod
    public void stopWatch(PluginCall call) {
        mainHandler.post(() -> {
            stopSensorsInternal();
            call.resolve();
        });
    }

    @PluginMethod
    public void setLocation(PluginCall call) {
        Double lat = call.getDouble("latitude");
        Double lon = call.getDouble("longitude");
        Double alt = call.getDouble("altitudeMeters", 0.0);
        if (lat != null && lon != null && Double.isFinite(lat) && Double.isFinite(lon)) {
            float altMeters = alt != null && Double.isFinite(alt) ? alt.floatValue() : 0f;
            updateDeclination(lat.floatValue(), lon.floatValue(), altMeters);
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            stopSensorsInternal();
        } else {
            mainHandler.post(this::stopSensorsInternal);
        }
        super.handleOnDestroy();
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        if (
            sensor != null &&
            (sensor.getType() == Sensor.TYPE_ROTATION_VECTOR ||
                sensor.getType() == Sensor.TYPE_MAGNETIC_FIELD)
        ) {
            sensorAccuracy = accuracy;
        }
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (!watching || event == null || event.values == null) {
            return;
        }

        boolean matrixReady = false;
        int type = event.sensor.getType();
        if (type == Sensor.TYPE_ROTATION_VECTOR && event.values.length >= 3) {
            SensorManager.getRotationMatrixFromVector(rotationMatrix, event.values);
            matrixReady = true;
        } else if (type == Sensor.TYPE_ACCELEROMETER && event.values.length >= 3) {
            if (!hasFallbackGravity) {
                fallbackGravity[0] = event.values[0];
                fallbackGravity[1] = event.values[1];
                fallbackGravity[2] = event.values[2];
                hasFallbackGravity = true;
            } else {
                fallbackGravity[0] =
                    FALLBACK_ACCEL_ALPHA * fallbackGravity[0] +
                    (1f - FALLBACK_ACCEL_ALPHA) * event.values[0];
                fallbackGravity[1] =
                    FALLBACK_ACCEL_ALPHA * fallbackGravity[1] +
                    (1f - FALLBACK_ACCEL_ALPHA) * event.values[1];
                fallbackGravity[2] =
                    FALLBACK_ACCEL_ALPHA * fallbackGravity[2] +
                    (1f - FALLBACK_ACCEL_ALPHA) * event.values[2];
            }
            if (hasFallbackMagnetic) {
                matrixReady = SensorManager.getRotationMatrix(
                    rotationMatrix,
                    null,
                    fallbackGravity,
                    fallbackMagnetic
                );
            }
        } else if (type == Sensor.TYPE_MAGNETIC_FIELD && event.values.length >= 3) {
            if (!hasFallbackMagnetic) {
                fallbackMagnetic[0] = event.values[0];
                fallbackMagnetic[1] = event.values[1];
                fallbackMagnetic[2] = event.values[2];
                hasFallbackMagnetic = true;
            } else {
                fallbackMagnetic[0] =
                    FALLBACK_MAG_ALPHA * fallbackMagnetic[0] +
                    (1f - FALLBACK_MAG_ALPHA) * event.values[0];
                fallbackMagnetic[1] =
                    FALLBACK_MAG_ALPHA * fallbackMagnetic[1] +
                    (1f - FALLBACK_MAG_ALPHA) * event.values[1];
                fallbackMagnetic[2] =
                    FALLBACK_MAG_ALPHA * fallbackMagnetic[2] +
                    (1f - FALLBACK_MAG_ALPHA) * event.values[2];
            }
            if (hasFallbackGravity) {
                matrixReady = SensorManager.getRotationMatrix(
                    rotationMatrix,
                    null,
                    fallbackGravity,
                    fallbackMagnetic
                );
            }
        }

        if (!matrixReady) {
            return;
        }

        Double magneticHeading = computeTiltCompensatedAzimuth(rotationMatrix, getDisplayRotation());
        if (magneticHeading == null || !Double.isFinite(magneticHeading)) {
            return;
        }

        double trueHeading = normalizeDeg(magneticHeading + declinationDeg);
        double rad = Math.toRadians(trueHeading);
        double s = Math.sin(rad);
        double c = Math.cos(rad);

        if (!hasSmoothed) {
            smoothSin = s;
            smoothCos = c;
            hasSmoothed = true;
        } else {
            smoothSin = smoothSin + (s - smoothSin) * CIRCULAR_SMOOTH_ALPHA;
            smoothCos = smoothCos + (c - smoothCos) * CIRCULAR_SMOOTH_ALPHA;
        }

        long nowMs = System.currentTimeMillis();
        if (lastEmitMs != 0L && nowMs - lastEmitMs < MIN_EMIT_INTERVAL_MS) {
            return;
        }
        lastEmitMs = nowMs;

        double smoothedDeg = normalizeDeg(Math.toDegrees(Math.atan2(smoothSin, smoothCos)));

        JSObject payload = new JSObject();
        payload.put("headingDeg", smoothedDeg);
        payload.put("magneticHeadingDeg", magneticHeading);
        payload.put("declinationDeg", (double) declinationDeg);
        payload.put("accuracy", sensorAccuracy);
        payload.put("timestampMs", nowMs);
        notifyListeners("compassHeading", payload);
    }

    /**
     * Computes tilt-compensated magnetic azimuth (0..360 deg, 0=North, 90=East)
     * directly from device-to-world ENU rotation matrix R.
     */
    private static Double computeTiltCompensatedAzimuth(float[] r, int displayRotation) {
        // Screen top-edge unit vector in world ENU (East = row 0, North = row 1)
        float topE;
        float topN;
        switch (displayRotation) {
            case Surface.ROTATION_90:
                // Landscape left: old right edge (+X) is now top of screen
                topE = r[0];
                topN = r[3];
                break;
            case Surface.ROTATION_180:
                topE = -r[1];
                topN = -r[4];
                break;
            case Surface.ROTATION_270:
                // Landscape right: old left edge (-X) is now top of screen
                topE = -r[0];
                topN = -r[3];
                break;
            case Surface.ROTATION_0:
            default:
                topE = r[1];
                topN = r[4];
                break;
        }

        // Back camera (-Z) unit vector in world ENU
        float backE = -r[2];
        float backN = -r[5];
        // Dot product of screen normal (+Z) with world Up
        float screenUp = r[8];

        float fwdE;
        float fwdN;
        if (screenUp >= 0f) {
            fwdE = screenUp * topE + backE;
            fwdN = screenUp * topN + backN;
        } else {
            fwdE = backE;
            fwdN = backN;
        }

        if (Math.hypot(fwdE, fwdN) < 0.15) {
            // Device facing nearly straight down; fall back to screen-top vector
            fwdE = screenUp >= 0f ? topE : -topE;
            fwdN = screenUp >= 0f ? topN : -topN;
        }

        if (Math.hypot(fwdE, fwdN) < 1e-4) {
            return null;
        }

        return normalizeDeg(Math.toDegrees(Math.atan2(fwdE, fwdN)));
    }

    private static double normalizeDeg(double deg) {
        double m = deg % 360.0;
        return m < 0.0 ? m + 360.0 : m;
    }

    private int getDisplayRotation() {
        Activity activity = getActivity();
        if (activity != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Display display = activity.getDisplay();
                if (display != null) {
                    return display.getRotation();
                }
            } else {
                WindowManager wm = (WindowManager) activity.getSystemService(Context.WINDOW_SERVICE);
                if (wm != null) {
                    Display legacyDisplay = getLegacyDisplay(wm);
                    if (legacyDisplay != null) {
                        return legacyDisplay.getRotation();
                    }
                }
            }
        }
        return Surface.ROTATION_0;
    }

    @SuppressWarnings("deprecation")
    private static Display getLegacyDisplay(@NonNull WindowManager wm) {
        return wm.getDefaultDisplay();
    }

    @SuppressLint("MissingPermission")
    private void seedDeclinationFromLastKnownGps(@NonNull Context context) {
        if (
            ActivityCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return;
        }
        try {
            LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
            if (lm != null) {
                Location last = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER);
                if (last != null) {
                    updateDeclination(
                        (float) last.getLatitude(),
                        (float) last.getLongitude(),
                        last.hasAltitude() ? (float) last.getAltitude() : 0f
                    );
                }
            }
        } catch (SecurityException | IllegalArgumentException ignored) {
            // Optional magnetic declination; magnetic north still works cleanly.
        }
    }

    private void updateDeclination(float lat, float lon, float altMeters) {
        try {
            GeomagneticField field = new GeomagneticField(lat, lon, altMeters, System.currentTimeMillis());
            float decl = field.getDeclination();
            if (Float.isFinite(decl)) {
                declinationDeg = decl;
            }
        } catch (IllegalArgumentException ignored) {
            // Ignore out-of-range coordinates.
        }
    }

    private void stopSensorsInternal() {
        watching = false;
        if (sensorManager != null) {
            try {
                sensorManager.unregisterListener(this);
            } catch (Exception ignored) {
                // Best-effort cleanup.
            }
            sensorManager = null;
        }
    }
}

package io.veloxhud.app.ui.screens

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Color as AndroidColor
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.DirectionsCar
import androidx.compose.material.icons.rounded.LocalParking
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import io.veloxhud.app.core.geo.GeoMath
import io.veloxhud.app.core.model.AppSettings
import io.veloxhud.app.core.model.LiveGaugeState
import io.veloxhud.app.core.model.TelemetrySnapshot
import io.veloxhud.app.core.model.ThemeMode
import io.veloxhud.app.core.model.TrackPoint
import io.veloxhud.app.core.units.UnitConversions
import io.veloxhud.app.ui.theme.LocalVeloxColors
import org.osmdroid.events.MapListener
import org.osmdroid.events.ScrollEvent
import org.osmdroid.events.ZoomEvent
import org.osmdroid.tileprovider.tilesource.TileSourceFactory
import org.osmdroid.util.GeoPoint
import org.osmdroid.views.CustomZoomButtonsController
import org.osmdroid.views.MapView
import org.osmdroid.views.overlay.Marker
import org.osmdroid.views.overlay.Polygon
import org.osmdroid.views.overlay.Polyline
import kotlin.math.roundToInt

private val DEFAULT_FALLBACK_GEO = GeoPoint(47.4979, 19.0402) // Budapest fallback before first GNSS fix

/**
 * Dark automotive ColorMatrix filter for standard OpenStreetMap tiles:
 * inverts brightness while rotating hue 180 deg so water stays cool dark blue,
 * parks stay muted dark green, and streets remain crisp without any API key.
 */
private val DARK_MAP_COLOR_FILTER: ColorMatrixColorFilter by lazy {
    val invert = ColorMatrix(
        floatArrayOf(
            -0.88f, 0f, 0f, 0f, 236f,
            0f, -0.88f, 0f, 0f, 238f,
            0f, 0f, -0.86f, 0f, 244f,
            0f, 0f, 0f, 1f, 0f,
        ),
    )
    val hueFlip = ColorMatrix(
        floatArrayOf(
            -0.333f, 0.667f, 0.667f, 0f, 0f,
            0.667f, -0.333f, 0.667f, 0f, 0f,
            0.667f, 0.667f, -0.333f, 0f, 0f,
            0f, 0f, 0f, 1f, 0f,
        ),
    )
    invert.postConcat(hueFlip)
    ColorMatrixColorFilter(invert)
}

internal fun applyMapTheme(mapView: MapView, themeMode: ThemeMode) {
    if (mapView.tileProvider.tileSource.name() != TileSourceFactory.MAPNIK.name()) {
        mapView.setTileSource(TileSourceFactory.MAPNIK)
    }
    val tilesOverlay = mapView.overlayManager.tilesOverlay
    when (themeMode) {
        ThemeMode.OLED_DARK -> {
            tilesOverlay.setColorFilter(DARK_MAP_COLOR_FILTER)
            tilesOverlay.loadingBackgroundColor = AndroidColor.BLACK
            tilesOverlay.loadingLineColor = AndroidColor.parseColor("#1F2937")
        }

        ThemeMode.DAYLIGHT_LIGHT -> {
            tilesOverlay.setColorFilter(null)
            tilesOverlay.loadingBackgroundColor = AndroidColor.parseColor("#F1F5F9")
            tilesOverlay.loadingLineColor = AndroidColor.parseColor("#CBD5E1")
        }
    }
}

internal fun createCirclePinDrawable(
    context: Context,
    fillArgb: Int,
    strokeArgb: Int,
    label: String? = null,
    sizeDp: Float = 26f,
): BitmapDrawable {
    val density = context.resources.displayMetrics.density
    val sizePx = (sizeDp * density).roundToInt().coerceAtLeast(24)
    val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
    val canvas = AndroidCanvas(bitmap)
    val cx = sizePx * 0.5f
    val cy = sizePx * 0.5f
    val radius = sizePx * 0.40f

    val haloPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = AndroidColor.argb(
            64,
            AndroidColor.red(fillArgb),
            AndroidColor.green(fillArgb),
            AndroidColor.blue(fillArgb),
        )
    }
    canvas.drawCircle(cx, cy, sizePx * 0.49f, haloPaint)

    val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = fillArgb
    }
    canvas.drawCircle(cx, cy, radius, fillPaint)

    val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 2.4f * density
        color = strokeArgb
    }
    canvas.drawCircle(cx, cy, radius, strokePaint)

    if (!label.isNullOrEmpty()) {
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = AndroidColor.WHITE
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            textSize = sizePx * 0.44f
        }
        val baseline = cy - (textPaint.ascent() + textPaint.descent()) * 0.5f
        canvas.drawText(label, cx, baseline, textPaint)
    }

    return BitmapDrawable(context.resources, bitmap)
}

@Composable
fun MapScreen(
    snapshot: TelemetrySnapshot,
    liveGauge: LiveGaugeState,
    settings: AppSettings,
    liveTrackPoints: List<TrackPoint>,
    onLocateNow: () -> Unit,
    onPinCarHere: () -> Unit,
    onClearParkingPin: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var followUser by remember { mutableStateOf(true) }
    var hasCenteredOnce by remember { mutableStateOf(false) }

    val blueDotIcon = remember(context) {
        createCirclePinDrawable(
            context = context,
            fillArgb = AndroidColor.parseColor("#2563EB"),
            strokeArgb = AndroidColor.WHITE,
            label = null,
            sizeDp = 24f,
        )
    }
    val parkingPinIcon = remember(context, colors.accent) {
        createCirclePinDrawable(
            context = context,
            fillArgb = colors.accent.toArgb(),
            strokeArgb = AndroidColor.WHITE,
            label = "P",
            sizeDp = 32f,
        )
    }

    val mapView = remember(context) {
        MapView(context).apply {
            applyMapTheme(this, settings.themeMode)
            setMultiTouchControls(true)
            zoomController.setVisibility(CustomZoomButtonsController.Visibility.NEVER)
            minZoomLevel = 3.0
            maxZoomLevel = 19.0
            controller.setZoom(15.5)
            controller.setCenter(DEFAULT_FALLBACK_GEO)
            addMapListener(
                object : MapListener {
                    override fun onScroll(event: ScrollEvent?): Boolean {
                        if (event != null && (event.x != 0 || event.y != 0)) {
                            followUser = false
                        }
                        return false
                    }

                    override fun onZoom(event: ZoomEvent?): Boolean = false
                },
            )
        }
    }

    val accuracyCircle = remember(mapView) {
        Polygon(mapView).apply {
            fillPaint.color = AndroidColor.argb(38, 37, 99, 235)
            outlinePaint.color = AndroidColor.argb(140, 59, 130, 246)
            outlinePaint.strokeWidth = 3f
            setInfoWindow(null)
        }
    }
    val trackPolyline = remember(mapView) {
        Polyline(mapView).apply {
            outlinePaint.strokeWidth = 9f
            outlinePaint.strokeCap = Paint.Cap.ROUND
            outlinePaint.strokeJoin = Paint.Join.ROUND
            setInfoWindow(null)
        }
    }
    val locationMarker = remember(mapView) {
        Marker(mapView).apply {
            setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_CENTER)
            icon = blueDotIcon
            setInfoWindow(null)
        }
    }
    val parkingMarker = remember(mapView) {
        Marker(mapView).apply {
            setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_CENTER)
            title = "Parked Car"
        }
    }

    DisposableEffect(lifecycleOwner, mapView) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> mapView.onResume()
                Lifecycle.Event.ON_PAUSE -> mapView.onPause()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        mapView.onResume()
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            mapView.onPause()
            mapView.onDetach()
        }
    }

    val speedText = UnitConversions.formatSpeed(liveGauge.speedMs, settings.speedUnit, decimals = 0)
    val headingNorm = ((liveGauge.cumulativeHeadingDeg % 360f) + 360f) % 360f
    val cardinal = GeoMath.bearingToCardinal(headingNorm, 16)

    val parkingPin = settings.parkingPin
    val parkingDistanceText = remember(snapshot.latitude, snapshot.longitude, parkingPin, settings.distanceUnit) {
        val lat = snapshot.latitude
        val lon = snapshot.longitude
        if (lat != null && lon != null && parkingPin != null) {
            val distM = GeoMath.haversineMeters(lat, lon, parkingPin.latitude, parkingPin.longitude)
            if (distM < 1_000.0) {
                "${distM.roundToInt()} m"
            } else {
                "${UnitConversions.formatDistance(distM, settings.distanceUnit, 1)} ${settings.distanceUnit.label}"
            }
        } else {
            null
        }
    }

    Box(modifier = modifier.fillMaxSize()) {
        AndroidView(
            factory = { mapView },
            update = { view ->
                applyMapTheme(view, settings.themeMode)

                val overlays = view.overlays
                overlays.clear()

                // 1. Live track polyline
                if (liveTrackPoints.size >= 2) {
                    trackPolyline.outlinePaint.color = colors.accent.toArgb()
                    trackPolyline.setPoints(
                        liveTrackPoints.map { GeoPoint(it.latitude, it.longitude) },
                    )
                    overlays.add(trackPolyline)
                }

                // 2. Accuracy circle + live GPS marker
                val lat = snapshot.latitude
                val lon = snapshot.longitude
                if (lat != null && lon != null) {
                    val currentGeo = GeoPoint(lat, lon)
                    val accM = (snapshot.accuracyMeters ?: 12f).coerceIn(3f, 250f)
                    accuracyCircle.points = Polygon.pointsAsCircle(currentGeo, accM.toDouble())
                    overlays.add(accuracyCircle)

                    locationMarker.position = currentGeo
                    locationMarker.icon = blueDotIcon
                    overlays.add(locationMarker)

                    if (!hasCenteredOnce) {
                        view.controller.setZoom(16.0)
                        view.controller.setCenter(currentGeo)
                        hasCenteredOnce = true
                    } else if (followUser) {
                        view.controller.animateTo(currentGeo)
                    }
                }

                // 3. Optional Parking Pin marker
                if (parkingPin != null) {
                    parkingMarker.position = GeoPoint(parkingPin.latitude, parkingPin.longitude)
                    parkingMarker.icon = parkingPinIcon
                    overlays.add(parkingMarker)
                }

                view.invalidate()
            },
            modifier = Modifier.fillMaxSize(),
        )

        // Top-left live speed & heading HUD pill
        Row(
            modifier = Modifier
                .align(Alignment.TopStart)
                .padding(12.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(colors.bgSurface.copy(alpha = 0.92f))
                .border(1.dp, colors.borderSubtle, RoundedCornerShape(12.dp))
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                text = speedText,
                style = TextStyle(
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Black,
                    fontSize = 24.sp,
                    fontFeatureSettings = "tnum",
                    color = if (snapshot.isOverspeed) colors.statusAlert else colors.textPrimary,
                ),
                maxLines = 1,
            )
            Text(
                text = settings.speedUnit.label.uppercase(),
                style = TextStyle(
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                    fontSize = 10.sp,
                    color = colors.accent,
                ),
                modifier = Modifier.padding(bottom = 3.dp),
                maxLines = 1,
            )
            Text(
                text = "· ${headingNorm.roundToInt().toString().padStart(3, '0')}° $cardinal",
                style = TextStyle(
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 11.sp,
                    fontFeatureSettings = "tnum",
                    color = colors.textSecondary,
                ),
                modifier = Modifier.padding(bottom = 2.dp),
                maxLines = 1,
            )
        }

        // Top-right Parking Pin distance badge when pinned
        if (parkingPin != null) {
            Row(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(12.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(colors.bgSurface.copy(alpha = 0.92f))
                    .border(1.dp, colors.accent.copy(alpha = 0.7f), RoundedCornerShape(12.dp))
                    .clickable(
                        role = Role.Button,
                        onClickLabel = "Center on parked car",
                        onClick = {
                            followUser = false
                            mapView.controller.animateTo(GeoPoint(parkingPin.latitude, parkingPin.longitude))
                        },
                    )
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.DirectionsCar,
                    contentDescription = "Parked car",
                    tint = colors.accent,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = parkingDistanceText ?: "PINNED",
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                        fontFeatureSettings = "tnum",
                        color = colors.textPrimary,
                    ),
                    maxLines = 1,
                )
            }
        }

        // Bottom-right floating cockpit controls (Pin Car / Clear Pin + Locate Me)
        Column(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            horizontalAlignment = Alignment.End,
        ) {
            Row(
                modifier = Modifier
                    .sizeIn(minWidth = 48.dp, minHeight = 48.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(
                        if (parkingPin != null) colors.statusWarn.copy(alpha = 0.92f) else colors.bgSurface.copy(alpha = 0.94f),
                    )
                    .border(
                        width = 1.dp,
                        color = if (parkingPin != null) colors.statusWarn else colors.borderSubtle,
                        shape = RoundedCornerShape(14.dp),
                    )
                    .clickable(
                        role = Role.Button,
                        onClickLabel = if (parkingPin != null) "Clear parking pin" else "Pin parked car here",
                        onClick = {
                            if (parkingPin != null) onClearParkingPin() else onPinCarHere()
                        },
                    )
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.LocalParking,
                    contentDescription = null,
                    tint = if (parkingPin != null) androidx.compose.ui.graphics.Color.Black else colors.accent,
                    modifier = Modifier.size(18.dp),
                )
                Text(
                    text = if (parkingPin != null) "CLEAR PIN" else "PIN CAR",
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        letterSpacing = 0.8.sp,
                        color = if (parkingPin != null) androidx.compose.ui.graphics.Color.Black else colors.textPrimary,
                    ),
                    maxLines = 1,
                )
            }

            Box(
                modifier = Modifier
                    .size(52.dp)
                    .clip(CircleShape)
                    .background(if (followUser) colors.accent else colors.bgSurface.copy(alpha = 0.95f))
                    .border(
                        width = 1.dp,
                        color = if (followUser) colors.accent else colors.borderSubtle,
                        shape = CircleShape,
                    )
                    .clickable(
                        role = Role.Button,
                        onClickLabel = "Locate me",
                        onClick = {
                            followUser = true
                            onLocateNow()
                            val lat = snapshot.latitude
                            val lon = snapshot.longitude
                            if (lat != null && lon != null) {
                                mapView.controller.animateTo(GeoPoint(lat, lon))
                                if (mapView.zoomLevelDouble < 15.0) {
                                    mapView.controller.setZoom(16.0)
                                }
                            }
                        },
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.MyLocation,
                    contentDescription = "Locate me",
                    tint = if (followUser) colors.onAccent else colors.textPrimary,
                    modifier = Modifier.size(22.dp),
                )
            }
        }
    }
}

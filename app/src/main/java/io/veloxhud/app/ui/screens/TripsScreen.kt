package io.veloxhud.app.ui.screens

import android.graphics.Color as AndroidColor
import android.graphics.Paint
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.FileUpload
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Restore
import androidx.compose.material.icons.rounded.Route
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import io.veloxhud.app.core.model.AppSettings
import io.veloxhud.app.core.model.TrackPoint
import io.veloxhud.app.core.model.TripRecord
import io.veloxhud.app.core.units.UnitConversions
import io.veloxhud.app.ui.theme.LocalVeloxColors
import org.osmdroid.util.BoundingBox
import org.osmdroid.util.GeoPoint
import org.osmdroid.views.CustomZoomButtonsController
import org.osmdroid.views.MapView
import org.osmdroid.views.overlay.Marker
import org.osmdroid.views.overlay.Polyline
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun TripsScreen(
    trips: List<TripRecord>,
    replayTrip: TripRecord?,
    replayPoints: List<TrackPoint>,
    settings: AppSettings,
    isRecording: Boolean,
    onOpenReplay: (TripRecord) -> Unit,
    onCloseReplay: () -> Unit,
    onExportGpx: (TripRecord) -> Unit,
    onDeleteTrip: (String) -> Unit,
    onImportGpx: () -> Unit,
    onExportBackup: () -> Unit,
    onImportBackup: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current
    var pendingDeleteTrip by remember { mutableStateOf<TripRecord?>(null) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // Header action row: Import GPX, Backup JSON, Restore JSON
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TripHeaderActionButton(
                icon = Icons.Rounded.FileUpload,
                label = "Import GPX",
                onClick = onImportGpx,
                modifier = Modifier.weight(1f),
            )
            TripHeaderActionButton(
                icon = Icons.Rounded.Save,
                label = "Backup",
                onClick = onExportBackup,
                modifier = Modifier.weight(1f),
            )
            TripHeaderActionButton(
                icon = Icons.Rounded.Restore,
                label = "Restore",
                onClick = onImportBackup,
                modifier = Modifier.weight(1f),
            )
        }

        if (trips.isEmpty()) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .background(colors.bgSurface)
                        .border(1.dp, colors.borderSubtle, RoundedCornerShape(18.dp))
                        .padding(horizontal = 24.dp, vertical = 32.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Route,
                        contentDescription = null,
                        tint = colors.accent,
                        modifier = Modifier.size(40.dp),
                    )
                    Text(
                        text = if (isRecording) "Recording Drive…" else "No Recorded Trips Yet",
                        style = TextStyle(
                            fontFamily = FontFamily.SansSerif,
                            fontWeight = FontWeight.Bold,
                            fontSize = 17.sp,
                            color = colors.textPrimary,
                        ),
                        textAlign = TextAlign.Center,
                    )
                    Text(
                        text = if (isRecording) {
                            "Stop Log in the top bar when you finish driving to save this route to your local Room logbook."
                        } else {
                            "Tap Log in the top bar to start recording your drive with GPX track points, or import an existing GPX route."
                        },
                        style = TextStyle(
                            fontFamily = FontFamily.SansSerif,
                            fontSize = 13.sp,
                            lineHeight = 19.sp,
                            color = colors.textSecondary,
                        ),
                        textAlign = TextAlign.Center,
                    )
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(items = trips, key = { it.id }) { trip ->
                    TripRecordCard(
                        trip = trip,
                        settings = settings,
                        onReplay = { onOpenReplay(trip) },
                        onExportGpx = { onExportGpx(trip) },
                        onRequestDelete = { pendingDeleteTrip = trip },
                    )
                }
            }
        }
    }

    // Delete confirmation dialog
    pendingDeleteTrip?.let { target ->
        AlertDialog(
            onDismissRequest = { pendingDeleteTrip = null },
            containerColor = colors.bgSurface,
            titleContentColor = colors.textPrimary,
            textContentColor = colors.textSecondary,
            title = { Text("Delete Trip?") },
            text = {
                Text("Permanently remove \"${target.name}\" and its ${target.pointCount} GPS track points?")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onDeleteTrip(target.id)
                        pendingDeleteTrip = null
                    },
                ) {
                    Text(
                        text = "DELETE",
                        color = colors.statusAlert,
                        fontWeight = FontWeight.Bold,
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingDeleteTrip = null }) {
                    Text("CANCEL", color = colors.textSecondary)
                }
            },
        )
    }

    // Interactive osmdroid Route Replay Dialog
    if (replayTrip != null) {
        TripReplayDialog(
            trip = replayTrip,
            points = replayPoints,
            settings = settings,
            onExportGpx = { onExportGpx(replayTrip) },
            onDismiss = onCloseReplay,
        )
    }
}

@Composable
private fun TripHeaderActionButton(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current
    Row(
        modifier = modifier
            .sizeIn(minHeight = 44.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(colors.bgSurface)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(12.dp))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = colors.accent,
            modifier = Modifier.size(16.dp),
        )
        Text(
            text = label,
            style = TextStyle(
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.SemiBold,
                fontSize = 11.sp,
                color = colors.textPrimary,
            ),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun TripRecordCard(
    trip: TripRecord,
    settings: AppSettings,
    onReplay: () -> Unit,
    onExportGpx: () -> Unit,
    onRequestDelete: () -> Unit,
) {
    val colors = LocalVeloxColors.current
    val dateLabel = remember(trip.startedAtMs) {
        SimpleDateFormat("MMM d, yyyy · HH:mm", Locale.US).format(Date(trip.startedAtMs))
    }
    val durationText = remember(trip.startedAtMs, trip.endedAtMs) {
        UnitConversions.formatDuration((trip.endedAtMs - trip.startedAtMs).coerceAtLeast(0L))
    }
    val distanceText = "${UnitConversions.formatDistance(trip.distanceMeters, settings.distanceUnit, 2)} ${settings.distanceUnit.label}"
    val maxText = "${UnitConversions.formatSpeed(trip.maxSpeedMs, settings.speedUnit, 0)} ${settings.speedUnit.label}"
    val avgText = "${UnitConversions.formatSpeed(trip.avgSpeedMs, settings.speedUnit, 0)} ${settings.speedUnit.label}"

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(colors.bgSurface)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(14.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = trip.name,
                    style = TextStyle(
                        fontFamily = FontFamily.SansSerif,
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp,
                        color = colors.textPrimary,
                    ),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = "$dateLabel · ${trip.pointCount} pts",
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontSize = 11.sp,
                        fontFeatureSettings = "tnum",
                        color = colors.textSecondary,
                    ),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        // Stats bar
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            TripMiniStat("DIST", distanceText, Modifier.weight(1f))
            TripMiniStat("TIME", durationText, Modifier.weight(1f))
            TripMiniStat("MAX", maxText, Modifier.weight(1f))
            TripMiniStat("AVG", avgText, Modifier.weight(1f))
        }

        // Actions row
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .sizeIn(minHeight = 40.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(colors.accent)
                    .clickable(role = Role.Button, onClick = onReplay)
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Map,
                    contentDescription = null,
                    tint = colors.onAccent,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = "REPLAY",
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        letterSpacing = 0.8.sp,
                        color = colors.onAccent,
                    ),
                    maxLines = 1,
                )
            }

            Row(
                modifier = Modifier
                    .sizeIn(minWidth = 84.dp, minHeight = 40.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(colors.bgElevated)
                    .border(1.dp, colors.borderSubtle, RoundedCornerShape(10.dp))
                    .clickable(role = Role.Button, onClick = onExportGpx)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Download,
                    contentDescription = null,
                    tint = colors.textPrimary,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = "GPX",
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        color = colors.textPrimary,
                    ),
                    maxLines = 1,
                )
            }

            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(colors.statusAlert.copy(alpha = 0.14f))
                    .border(1.dp, colors.statusAlert.copy(alpha = 0.45f), RoundedCornerShape(10.dp))
                    .clickable(
                        role = Role.Button,
                        onClickLabel = "Delete trip",
                        onClick = onRequestDelete,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Delete,
                    contentDescription = "Delete trip",
                    tint = colors.statusAlert,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
    }
}

@Composable
private fun TripMiniStat(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .background(colors.bgElevated)
            .padding(horizontal = 6.dp, vertical = 6.dp),
    ) {
        Text(
            text = label,
            style = TextStyle(
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.Bold,
                fontSize = 9.sp,
                letterSpacing = 0.8.sp,
                color = colors.textSecondary,
            ),
            maxLines = 1,
        )
        Text(
            text = value,
            style = TextStyle(
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
                fontSize = 11.sp,
                fontFeatureSettings = "tnum",
                color = colors.textPrimary,
            ),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun TripReplayDialog(
    trip: TripRecord,
    points: List<TrackPoint>,
    settings: AppSettings,
    onExportGpx: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = LocalVeloxColors.current
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    val startIcon = remember(context) {
        createCirclePinDrawable(
            context = context,
            fillArgb = AndroidColor.parseColor("#10B981"),
            strokeArgb = AndroidColor.WHITE,
            label = "S",
            sizeDp = 28f,
        )
    }
    val endIcon = remember(context) {
        createCirclePinDrawable(
            context = context,
            fillArgb = AndroidColor.parseColor("#EF4444"),
            strokeArgb = AndroidColor.WHITE,
            label = "E",
            sizeDp = 28f,
        )
    }

    val replayMapView = remember(context, trip.id) {
        MapView(context).apply {
            setTileSource(tileSourceForTheme(settings.themeMode))
            setMultiTouchControls(true)
            zoomController.setVisibility(CustomZoomButtonsController.Visibility.NEVER)
            minZoomLevel = 3.0
            maxZoomLevel = 19.0
        }
    }

    DisposableEffect(lifecycleOwner, replayMapView) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> replayMapView.onResume()
                Lifecycle.Event.ON_PAUSE -> replayMapView.onPause()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        replayMapView.onResume()
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            replayMapView.onPause()
            replayMapView.onDetach()
        }
    }

    val durationText = UnitConversions.formatDuration((trip.endedAtMs - trip.startedAtMs).coerceAtLeast(0L))
    val distText = "${UnitConversions.formatDistance(trip.distanceMeters, settings.distanceUnit, 2)} ${settings.distanceUnit.label}"
    val maxText = "${UnitConversions.formatSpeed(trip.maxSpeedMs, settings.speedUnit, 0)} ${settings.speedUnit.label}"
    val avgText = "${UnitConversions.formatSpeed(trip.avgSpeedMs, settings.speedUnit, 0)} ${settings.speedUnit.label}"

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(14.dp)
                .clip(RoundedCornerShape(18.dp))
                .background(colors.bgSurface)
                .border(1.dp, colors.borderSubtle, RoundedCornerShape(18.dp)),
        ) {
            // Replay header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = trip.name,
                        style = TextStyle(
                            fontFamily = FontFamily.SansSerif,
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp,
                            color = colors.textPrimary,
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = "Route Replay · ${points.size} track points",
                        style = TextStyle(
                            fontFamily = FontFamily.Monospace,
                            fontSize = 11.sp,
                            color = colors.textSecondary,
                        ),
                        maxLines = 1,
                    )
                }

                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(colors.bgElevated)
                        .clickable(role = Role.Button, onClickLabel = "Close replay", onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Close replay",
                        tint = colors.textPrimary,
                    )
                }
            }

            // Map viewport
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                AndroidView(
                    factory = { replayMapView },
                    update = { map ->
                        map.overlays.clear()
                        val geoPoints = points.map { GeoPoint(it.latitude, it.longitude) }
                        if (geoPoints.isNotEmpty()) {
                            if (geoPoints.size >= 2) {
                                val line = Polyline(map).apply {
                                    outlinePaint.color = colors.accent.toArgb()
                                    outlinePaint.strokeWidth = 10f
                                    outlinePaint.strokeCap = Paint.Cap.ROUND
                                    outlinePaint.strokeJoin = Paint.Join.ROUND
                                    setPoints(geoPoints)
                                    setInfoWindow(null)
                                }
                                map.overlays.add(line)
                            }

                            val startMarker = Marker(map).apply {
                                position = geoPoints.first()
                                setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_CENTER)
                                icon = startIcon
                                title = "Start"
                            }
                            map.overlays.add(startMarker)

                            if (geoPoints.size >= 2) {
                                val endMarker = Marker(map).apply {
                                    position = geoPoints.last()
                                    setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_CENTER)
                                    icon = endIcon
                                    title = "Finish"
                                }
                                map.overlays.add(endMarker)
                            }

                            map.post {
                                if (geoPoints.size >= 2) {
                                    val bbox = BoundingBox.fromGeoPoints(geoPoints)
                                    if (bbox.latitudeSpan > 1e-5 || bbox.longitudeSpan > 1e-5) {
                                        map.zoomToBoundingBox(bbox, false, 96)
                                    } else {
                                        map.controller.setZoom(16.0)
                                        map.controller.setCenter(geoPoints.first())
                                    }
                                } else {
                                    map.controller.setZoom(16.0)
                                    map.controller.setCenter(geoPoints.first())
                                }
                                map.invalidate()
                            }
                        }
                        map.invalidate()
                    },
                    modifier = Modifier.fillMaxSize(),
                )
            }

            // Bottom stats + GPX export bar
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TripMiniStat("DIST", distText, Modifier.weight(1f))
                    TripMiniStat("TIME", durationText, Modifier.weight(1f))
                    TripMiniStat("MAX", maxText, Modifier.weight(1f))
                    TripMiniStat("AVG", avgText, Modifier.weight(1f))
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .sizeIn(minHeight = 44.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(colors.accent)
                            .clickable(role = Role.Button, onClick = onExportGpx)
                            .padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "EXPORT GPX",
                            style = TextStyle(
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.sp,
                                letterSpacing = 1.sp,
                                color = colors.onAccent,
                            ),
                        )
                    }
                    Box(
                        modifier = Modifier
                            .sizeIn(minWidth = 88.dp, minHeight = 44.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(colors.bgElevated)
                            .border(1.dp, colors.borderSubtle, RoundedCornerShape(12.dp))
                            .clickable(role = Role.Button, onClick = onDismiss)
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "CLOSE",
                            style = TextStyle(
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.sp,
                                color = colors.textPrimary,
                            ),
                        )
                    }
                }
            }
        }
    }
}

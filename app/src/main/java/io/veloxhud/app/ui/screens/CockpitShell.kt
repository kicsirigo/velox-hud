package io.veloxhud.app.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Explore
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.FullscreenExit
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Route
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.veloxhud.app.core.model.AppSettings
import io.veloxhud.app.core.model.AppTab
import io.veloxhud.app.core.model.SignalState
import io.veloxhud.app.core.model.TelemetrySnapshot
import io.veloxhud.app.core.model.TripRecord
import io.veloxhud.app.core.model.resolveAccentArgb
import io.veloxhud.app.ui.theme.LocalVeloxColors
import io.veloxhud.app.ui.theme.VeloxTheme
import io.veloxhud.app.ui.theme.oledBurnInShift
import io.veloxhud.app.viewmodel.TelemetryViewModel
import kotlin.math.roundToInt

@Composable
fun CockpitShell(
    viewModel: TelemetryViewModel,
    onRequestLocationPermission: () -> Unit,
    onShareScreenshot: () -> Unit,
    onExportTripGpx: (TripRecord) -> Unit,
    onImportGpx: () -> Unit,
    onExportBackup: () -> Unit,
    onImportBackup: () -> Unit,
) {
    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val snapshot by viewModel.snapshot.collectAsStateWithLifecycle()
    val liveGauge by viewModel.liveGauge.collectAsStateWithLifecycle()
    val liveTrackPoints by viewModel.liveTrackPoints.collectAsStateWithLifecycle()
    val trips by viewModel.trips.collectAsStateWithLifecycle()
    val replayTrip by viewModel.replayTrip.collectAsStateWithLifecycle()
    val replayPoints by viewModel.replayPoints.collectAsStateWithLifecycle()
    val hasLocationPermission by viewModel.hasLocationPermission.collectAsStateWithLifecycle()
    val isImmersive by viewModel.isImmersive.collectAsStateWithLifecycle()
    val statusBanner by viewModel.statusBanner.collectAsStateWithLifecycle()

    var activeTab by rememberSaveable { mutableStateOf(AppTab.SPEED) }
    var showSettingsSheet by rememberSaveable { mutableStateOf(false) }

    val accentArgb = resolveAccentArgb(settings.accentPresetId, settings.customAccentArgb)

    VeloxTheme(
        themeMode = settings.themeMode,
        accentArgb = accentArgb,
    ) {
        val colors = LocalVeloxColors.current

        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .background(colors.bgCanvas)
                .oledBurnInShift(settings.oledShiftEnabled)
                .windowInsetsPadding(WindowInsets.safeDrawing),
        ) {
            val isLandscape = maxWidth > maxHeight

            Column(modifier = Modifier.fillMaxSize()) {
                // Top Cockpit Bar
                CockpitTopBar(
                    settings = settings,
                    snapshot = snapshot,
                    hasLocationPermission = hasLocationPermission,
                    isImmersive = isImmersive,
                    compact = isLandscape,
                    onSignalPillClick = {
                        if (!settings.demoModeEnabled && !hasLocationPermission) {
                            onRequestLocationPermission()
                        } else {
                            viewModel.locateNow()
                        }
                    },
                    onToggleRecording = viewModel::toggleRecording,
                    onShareScreenshot = onShareScreenshot,
                    onToggleImmersive = viewModel::toggleImmersive,
                    onOpenSettings = { showSettingsSheet = true },
                )

                // Dismissible Status Banner
                AnimatedVisibility(
                    visible = statusBanner != null,
                    enter = fadeIn(),
                    exit = fadeOut(),
                ) {
                    statusBanner?.let { bannerText ->
                        StatusBannerStrip(
                            message = bannerText,
                            onDismiss = viewModel::clearStatusBanner,
                        )
                    }
                }

                // Active Cockpit Screen
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                ) {
                    when (activeTab) {
                        AppTab.SPEED -> SpeedScreen(
                            snapshot = snapshot,
                            liveGauge = liveGauge,
                            settings = settings,
                            onSetGaugeMode = viewModel::setGaugeMode,
                            onResetTrip = viewModel::resetTrip,
                            modifier = Modifier.fillMaxSize(),
                        )

                        AppTab.DYNAMICS -> DynamicsScreen(
                            snapshot = snapshot,
                            liveGauge = liveGauge,
                            settings = settings,
                            onCycleCardinalSize = viewModel::cycleCardinalSize,
                            onResetPeakG = viewModel::resetPeakG,
                            onTareInclinometer = viewModel::calibrateImu,
                            modifier = Modifier.fillMaxSize(),
                        )

                        AppTab.MAP -> MapScreen(
                            snapshot = snapshot,
                            liveGauge = liveGauge,
                            settings = settings,
                            liveTrackPoints = liveTrackPoints,
                            onLocateNow = viewModel::locateNow,
                            onPinCarHere = viewModel::pinCarHere,
                            onClearParkingPin = viewModel::clearParkingPin,
                            modifier = Modifier.fillMaxSize(),
                        )

                        AppTab.TRIPS -> TripsScreen(
                            trips = trips,
                            replayTrip = replayTrip,
                            replayPoints = replayPoints,
                            settings = settings,
                            isRecording = snapshot.isRecording,
                            onOpenReplay = viewModel::openTripReplay,
                            onCloseReplay = viewModel::closeTripReplay,
                            onExportGpx = onExportTripGpx,
                            onDeleteTrip = viewModel::deleteTrip,
                            onImportGpx = onImportGpx,
                            onExportBackup = onExportBackup,
                            onImportBackup = onImportBackup,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                }

                // 4-Tab Bottom Navigation Bar (Speed | Dynamics | Map | Trips)
                CockpitBottomNavBar(
                    activeTab = activeTab,
                    compactLandscape = isLandscape,
                    onSelectTab = { activeTab = it },
                )
            }

            if (showSettingsSheet) {
                SettingsSheet(
                    settings = settings,
                    onUpdateSettings = viewModel::updateSettings,
                    onSetOdometerMeters = viewModel::setOdometerMeters,
                    onDismiss = { showSettingsSheet = false },
                )
            }
        }
    }
}

@Composable
private fun CockpitTopBar(
    settings: AppSettings,
    snapshot: TelemetrySnapshot,
    hasLocationPermission: Boolean,
    isImmersive: Boolean,
    compact: Boolean,
    onSignalPillClick: () -> Unit,
    onToggleRecording: () -> Unit,
    onShareScreenshot: () -> Unit,
    onToggleImmersive: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val colors = LocalVeloxColors.current
    val buttonSize = if (compact) 36.dp else 40.dp

    val (dotColor, signalText) = when {
        settings.demoModeEnabled -> colors.accent to "DEMO · ${settings.demoScenario.label}"
        !hasLocationPermission -> colors.statusAlert to "Grant GPS"
        snapshot.signalState == SignalState.LOCKED -> {
            val acc = snapshot.accuracyMeters?.roundToInt()
            val sats = snapshot.satellitesUsed
            val label = buildString {
                append("GPS")
                if (acc != null) append(" ±${acc}m")
                if (sats != null && sats > 0) append(" · ${sats}s")
            }
            colors.statusOk to label
        }

        snapshot.signalState == SignalState.WEAK -> {
            val acc = snapshot.accuracyMeters?.roundToInt()
            val label = if (acc != null) "Weak ±${acc}m" else "Weak GPS"
            colors.statusWarn to label
        }

        else -> colors.statusAlert to "Searching…"
    }

    val pulseTransition = rememberInfiniteTransition(label = "recPulse")
    val recDotAlpha by pulseTransition.animateFloat(
        initialValue = 1f,
        targetValue = 0.25f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 650, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "recDotAlpha",
    )

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(
                horizontal = 10.dp,
                vertical = if (compact) 4.dp else 6.dp,
            ),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        // Left: GNSS Lock Pill
        Row(
            modifier = Modifier
                .weight(1f)
                .sizeIn(minHeight = buttonSize)
                .clip(RoundedCornerShape(10.dp))
                .background(colors.bgSurface)
                .border(1.dp, colors.borderSubtle, RoundedCornerShape(10.dp))
                .clickable(
                    role = Role.Button,
                    onClickLabel = "GPS status",
                    onClick = onSignalPillClick,
                )
                .padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(8.dp)
                    .clip(CircleShape)
                    .background(dotColor),
            )
            Text(
                text = signalText,
                style = TextStyle(
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 11.sp,
                    fontFeatureSettings = "tnum",
                    color = colors.textPrimary,
                ),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        // Right: REC / Log toggle
        val recording = snapshot.isRecording
        Row(
            modifier = Modifier
                .sizeIn(minWidth = 56.dp, minHeight = buttonSize)
                .clip(RoundedCornerShape(10.dp))
                .background(
                    if (recording) colors.statusAlert.copy(alpha = 0.22f) else colors.bgSurface,
                )
                .border(
                    width = 1.dp,
                    color = if (recording) colors.statusAlert else colors.borderSubtle,
                    shape = RoundedCornerShape(10.dp),
                )
                .clickable(
                    role = Role.Button,
                    onClickLabel = if (recording) "Stop trip recording" else "Start trip recording",
                    onClick = onToggleRecording,
                )
                .padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(8.dp)
                    .clip(CircleShape)
                    .background(
                        if (recording) {
                            colors.statusAlert.copy(alpha = recDotAlpha)
                        } else {
                            colors.textSecondary.copy(alpha = 0.7f)
                        },
                    ),
            )
            Text(
                text = if (recording) "REC" else "Log",
                style = TextStyle(
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                    fontSize = 11.sp,
                    letterSpacing = 0.5.sp,
                    color = if (recording) colors.statusAlert else colors.textPrimary,
                ),
                maxLines = 1,
            )
        }

        // Share Screenshot button
        TopBarIconButton(
            icon = Icons.Rounded.Share,
            contentDescription = "Share dashboard snapshot",
            size = buttonSize,
            active = false,
            onClick = onShareScreenshot,
        )

        // Immersive Fullscreen toggle button
        TopBarIconButton(
            icon = if (isImmersive) Icons.Rounded.FullscreenExit else Icons.Rounded.Fullscreen,
            contentDescription = if (isImmersive) "Exit fullscreen" else "Enter fullscreen",
            size = buttonSize,
            active = isImmersive,
            onClick = onToggleImmersive,
        )

        // Settings button
        TopBarIconButton(
            icon = Icons.Rounded.Settings,
            contentDescription = "Open settings",
            size = buttonSize,
            active = false,
            onClick = onOpenSettings,
        )
    }
}

@Composable
private fun TopBarIconButton(
    icon: ImageVector,
    contentDescription: String,
    size: androidx.compose.ui.unit.Dp,
    active: Boolean,
    onClick: () -> Unit,
) {
    val colors = LocalVeloxColors.current
    Box(
        modifier = Modifier
            .size(size)
            .clip(RoundedCornerShape(10.dp))
            .background(if (active) colors.accent.copy(alpha = 0.2f) else colors.bgSurface)
            .border(
                width = 1.dp,
                color = if (active) colors.accent else colors.borderSubtle,
                shape = RoundedCornerShape(10.dp),
            )
            .clickable(
                role = Role.Button,
                onClickLabel = contentDescription,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = if (active) colors.accent else colors.textPrimary,
            modifier = Modifier.size(19.dp),
        )
    }
}

@Composable
private fun StatusBannerStrip(
    message: String,
    onDismiss: () -> Unit,
) {
    val colors = LocalVeloxColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 2.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(colors.bgElevated)
            .border(1.dp, colors.accent.copy(alpha = 0.55f), RoundedCornerShape(10.dp))
            .clickable(role = Role.Button, onClickLabel = "Dismiss message", onClick = onDismiss)
            .padding(horizontal = 12.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = message,
            style = TextStyle(
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.Medium,
                fontSize = 12.sp,
                color = colors.textPrimary,
            ),
            modifier = Modifier.weight(1f),
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(modifier = Modifier.width(8.dp))
        Icon(
            imageVector = Icons.Rounded.Close,
            contentDescription = "Dismiss",
            tint = colors.textSecondary,
            modifier = Modifier.size(16.dp),
        )
    }
}

@Composable
private fun CockpitBottomNavBar(
    activeTab: AppTab,
    compactLandscape: Boolean,
    onSelectTab: (AppTab) -> Unit,
) {
    val colors = LocalVeloxColors.current
    val tabs = listOf(
        Triple(AppTab.SPEED, "Speed", Icons.Rounded.Speed),
        Triple(AppTab.DYNAMICS, "Dynamics", Icons.Rounded.Explore),
        Triple(AppTab.MAP, "Map", Icons.Rounded.Map),
        Triple(AppTab.TRIPS, "Trips", Icons.Rounded.Route),
    )

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(colors.bgSurface)
            .border(width = 1.dp, color = colors.borderSubtle)
            .padding(horizontal = 6.dp, vertical = if (compactLandscape) 3.dp else 5.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        tabs.forEach { (tab, label, icon) ->
            val selected = tab == activeTab
            val tint = if (selected) colors.accent else colors.textSecondary
            val containerBg = if (selected) colors.accent.copy(alpha = 0.14f) else Color.Transparent

            if (compactLandscape) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .height(36.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(containerBg)
                        .clickable(
                            role = Role.Tab,
                            onClickLabel = label,
                            onClick = { onSelectTab(tab) },
                        )
                        .padding(horizontal = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = label,
                        tint = tint,
                        modifier = Modifier.size(17.dp),
                    )
                    Text(
                        text = label.uppercase(),
                        style = TextStyle(
                            fontFamily = FontFamily.Monospace,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                            fontSize = 10.sp,
                            letterSpacing = 0.6.sp,
                            color = tint,
                        ),
                        maxLines = 1,
                    )
                }
            } else {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(containerBg)
                        .clickable(
                            role = Role.Tab,
                            onClickLabel = label,
                            onClick = { onSelectTab(tab) },
                        ),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = label,
                        tint = tint,
                        modifier = Modifier.size(20.dp),
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = label.uppercase(),
                        style = TextStyle(
                            fontFamily = FontFamily.Monospace,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            fontSize = 9.sp,
                            letterSpacing = 0.7.sp,
                            color = tint,
                        ),
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

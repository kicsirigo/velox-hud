package io.veloxhud.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.veloxhud.app.core.model.AppSettings
import io.veloxhud.app.core.model.GaugeMode
import io.veloxhud.app.core.model.LiveGaugeState
import io.veloxhud.app.core.model.TelemetrySnapshot
import io.veloxhud.app.core.units.UnitConversions
import io.veloxhud.app.ui.gauges.AnalogSpeedometerCanvas
import io.veloxhud.app.ui.gauges.DigitalSpeedCluster
import io.veloxhud.app.ui.theme.LocalVeloxColors

@Composable
fun SpeedScreen(
    snapshot: TelemetrySnapshot,
    liveGauge: LiveGaugeState,
    settings: AppSettings,
    onSetGaugeMode: (GaugeMode) -> Unit,
    onResetTrip: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val speedDisplayValue = UnitConversions.msToSpeed(liveGauge.speedMs, settings.speedUnit)
    val odometerText = UnitConversions.formatOdometer(snapshot.odometerMeters, settings.distanceUnit)

    val tripValue = UnitConversions.formatDistance(snapshot.tripDistanceMeters, settings.distanceUnit, decimals = 1)
    val maxSpeedValue = UnitConversions.formatSpeed(snapshot.maxSpeedMs, settings.speedUnit, decimals = 0)
    val avgSpeedValue = UnitConversions.formatSpeed(snapshot.movingAvgSpeedMs, settings.speedUnit, decimals = 0)
    val rawAltitudeMeters = if (settings.mslCorrectionEnabled) {
        snapshot.altitudeMslMeters ?: snapshot.altitudeEllipsoidalMeters
    } else {
        snapshot.altitudeEllipsoidalMeters
    }
    val altitudeValue = if (rawAltitudeMeters != null && rawAltitudeMeters.isFinite()) {
        UnitConversions.metersToAltitude(rawAltitudeMeters, settings.altitudeUnit).toInt().toString()
    } else {
        "--"
    }
    val altitudeLabel = if (settings.mslCorrectionEnabled) "ALT MSL" else "ALT"

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 12.dp, vertical = 6.dp),
    ) {
        val isLandscape = maxWidth > maxHeight
        val availableHeight = maxHeight

        if (isLandscape) {
            Row(
                modifier = Modifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier
                        .weight(1.15f)
                        .fillMaxHeight(),
                    contentAlignment = Alignment.Center,
                ) {
                    ActiveSpeedGauge(
                        speedValue = speedDisplayValue,
                        settings = settings,
                        isOverspeed = snapshot.isOverspeed,
                        odometerText = odometerText,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                Column(
                    modifier = Modifier
                        .weight(0.85f)
                        .fillMaxHeight(),
                    verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    GaugeModeTogglePill(
                        selectedMode = settings.gaugeMode,
                        onSelectMode = onSetGaugeMode,
                    )

                    TelemetryStatGrid(
                        tripValue = tripValue,
                        distanceUnit = settings.distanceUnit.label,
                        maxSpeedValue = maxSpeedValue,
                        avgSpeedValue = avgSpeedValue,
                        speedUnit = settings.speedUnit.label,
                        altitudeLabel = altitudeLabel,
                        altitudeValue = altitudeValue,
                        altitudeUnit = settings.altitudeUnit.label,
                        compact = availableHeight < 340.dp,
                    )

                    ResetTripButton(
                        onClick = onResetTrip,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        } else {
            Column(
                modifier = Modifier.fillMaxSize(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    GaugeModeTogglePill(
                        selectedMode = settings.gaugeMode,
                        onSelectMode = onSetGaugeMode,
                    )
                    ResetTripButton(onClick = onResetTrip)
                }

                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(vertical = 6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    ActiveSpeedGauge(
                        speedValue = speedDisplayValue,
                        settings = settings,
                        isOverspeed = snapshot.isOverspeed,
                        odometerText = odometerText,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                TelemetryStatGrid(
                    tripValue = tripValue,
                    distanceUnit = settings.distanceUnit.label,
                    maxSpeedValue = maxSpeedValue,
                    avgSpeedValue = avgSpeedValue,
                    speedUnit = settings.speedUnit.label,
                    altitudeLabel = altitudeLabel,
                    altitudeValue = altitudeValue,
                    altitudeUnit = settings.altitudeUnit.label,
                    compact = availableHeight < 580.dp,
                )
            }
        }
    }
}

@Composable
private fun ActiveSpeedGauge(
    speedValue: Float,
    settings: AppSettings,
    isOverspeed: Boolean,
    odometerText: String,
    modifier: Modifier = Modifier,
) {
    when (settings.gaugeMode) {
        GaugeMode.ANALOG -> AnalogSpeedometerCanvas(
            speedValue = speedValue,
            maxSpeedScale = settings.maxSpeedScale,
            unitLabel = settings.speedUnit.label,
            dialStyle = settings.dialStyle,
            needleStyle = settings.needleStyle,
            isOverspeed = isOverspeed,
            showOdometer = settings.showOdometer,
            odometerText = odometerText,
            distanceUnitLabel = settings.distanceUnit.label,
            modifier = modifier,
        )

        GaugeMode.DIGITAL -> DigitalSpeedCluster(
            speedValue = speedValue,
            maxSpeedScale = settings.maxSpeedScale,
            unitLabel = settings.speedUnit.label,
            isOverspeed = isOverspeed,
            showOdometer = settings.showOdometer,
            odometerText = odometerText,
            distanceUnitLabel = settings.distanceUnit.label,
            modifier = modifier,
        )
    }
}

@Composable
private fun GaugeModeTogglePill(
    selectedMode: GaugeMode,
    onSelectMode: (GaugeMode) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(colors.bgSurface)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(12.dp))
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        GaugeMode.entries.forEach { mode ->
            val selected = mode == selectedMode
            val label = if (mode == GaugeMode.ANALOG) "ANALOG" else "DIGITAL"
            Box(
                modifier = Modifier
                    .sizeIn(minWidth = 74.dp, minHeight = 36.dp)
                    .clip(RoundedCornerShape(9.dp))
                    .background(if (selected) colors.accent else colors.bgSurface)
                    .clickable(
                        role = Role.Tab,
                        onClickLabel = "Switch to $label speedometer",
                        onClick = { onSelectMode(mode) },
                    )
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        letterSpacing = 0.8.sp,
                        color = if (selected) colors.onAccent else colors.textSecondary,
                    ),
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
private fun ResetTripButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current
    Box(
        modifier = modifier
            .sizeIn(minWidth = 44.dp, minHeight = 40.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(colors.bgSurface)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(10.dp))
            .clickable(
                role = Role.Button,
                onClickLabel = "Reset current trip",
                onClick = onClick,
            )
            .padding(horizontal = 12.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = "RESET TRIP",
            style = TextStyle(
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
                fontSize = 11.sp,
                letterSpacing = 0.8.sp,
                color = colors.textSecondary,
            ),
            maxLines = 1,
        )
    }
}

@Composable
private fun TelemetryStatGrid(
    tripValue: String,
    distanceUnit: String,
    maxSpeedValue: String,
    avgSpeedValue: String,
    speedUnit: String,
    altitudeLabel: String,
    altitudeValue: String,
    altitudeUnit: String,
    compact: Boolean,
) {
    val gap = if (compact) 6.dp else 8.dp
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(gap),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(gap),
        ) {
            TelemetryStatCard(
                label = "TRIP",
                value = tripValue,
                unit = distanceUnit,
                compact = compact,
                modifier = Modifier.weight(1f),
            )
            TelemetryStatCard(
                label = "MAX",
                value = maxSpeedValue,
                unit = speedUnit,
                compact = compact,
                modifier = Modifier.weight(1f),
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(gap),
        ) {
            TelemetryStatCard(
                label = "AVG",
                value = avgSpeedValue,
                unit = speedUnit,
                compact = compact,
                modifier = Modifier.weight(1f),
            )
            TelemetryStatCard(
                label = altitudeLabel,
                value = altitudeValue,
                unit = altitudeUnit,
                compact = compact,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun TelemetryStatCard(
    label: String,
    value: String,
    unit: String,
    compact: Boolean,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(colors.bgSurface)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(12.dp))
            .padding(
                horizontal = if (compact) 10.dp else 12.dp,
                vertical = if (compact) 6.dp else 10.dp,
            ),
        verticalArrangement = Arrangement.Center,
    ) {
        Text(
            text = label,
            style = TextStyle(
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.Bold,
                fontSize = 10.sp,
                letterSpacing = 1.1.sp,
                color = colors.textSecondary,
            ),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(modifier = Modifier.height(if (compact) 1.dp else 3.dp))
        Row(
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = value,
                style = TextStyle(
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                    fontSize = if (compact) 18.sp else 22.sp,
                    fontFeatureSettings = "tnum",
                    color = colors.textPrimary,
                ),
                maxLines = 1,
                softWrap = false,
            )
            Text(
                text = unit.uppercase(),
                style = TextStyle(
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 10.sp,
                    color = colors.textSecondary,
                ),
                modifier = Modifier.padding(bottom = 2.dp),
                maxLines = 1,
            )
        }
    }
}

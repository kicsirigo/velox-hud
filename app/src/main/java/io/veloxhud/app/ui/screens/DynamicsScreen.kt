package io.veloxhud.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.veloxhud.app.core.model.AppSettings
import io.veloxhud.app.core.model.LiveGaugeState
import io.veloxhud.app.core.model.TelemetrySnapshot
import io.veloxhud.app.ui.gauges.CompassDialCanvas
import io.veloxhud.app.ui.gauges.GForceMeterCanvas
import io.veloxhud.app.ui.gauges.InclinometerCanvas
import io.veloxhud.app.ui.theme.LocalVeloxColors

@Composable
fun DynamicsScreen(
    snapshot: TelemetrySnapshot,
    liveGauge: LiveGaugeState,
    settings: AppSettings,
    onCycleCardinalSize: () -> Unit,
    onResetPeakG: () -> Unit,
    onTareInclinometer: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val liveHeadingDeg = ((liveGauge.cumulativeHeadingDeg % 360f) + 360f) % 360f

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 12.dp, vertical = 6.dp),
    ) {
        val isLandscape = maxWidth > maxHeight

        if (isLandscape) {
            // Sleek 3-panel horizontal cockpit grid — zero scroll, zero clipping
            Row(
                modifier = Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                DynamicsPanelCard(
                    title = "COMPASS",
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                ) {
                    CompassDialCanvas(
                        headingDeg = liveHeadingDeg,
                        cumulativeHeadingDeg = liveGauge.cumulativeHeadingDeg,
                        cardinalSize = settings.cardinalSize,
                        onCycleSize = onCycleCardinalSize,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                DynamicsPanelCard(
                    title = "G-FORCE",
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                ) {
                    GForceMeterCanvas(
                        longitudinalG = liveGauge.longitudinalG,
                        lateralG = liveGauge.lateralG,
                        totalG = liveGauge.totalG,
                        peakG = snapshot.imu.peakG,
                        onResetPeak = onResetPeakG,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                DynamicsPanelCard(
                    title = "INCLINOMETER",
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                ) {
                    InclinometerCanvas(
                        rollDeg = liveGauge.rollDeg,
                        pitchDeg = liveGauge.pitchDeg,
                        onTare = onTareInclinometer,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        } else {
            // Portrait vertical instrument stack with generous legible dials
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                DynamicsPanelCard(
                    title = "COMPASS · TRUE NORTH",
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(276.dp),
                ) {
                    CompassDialCanvas(
                        headingDeg = liveHeadingDeg,
                        cumulativeHeadingDeg = liveGauge.cumulativeHeadingDeg,
                        cardinalSize = settings.cardinalSize,
                        onCycleSize = onCycleCardinalSize,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                DynamicsPanelCard(
                    title = "G-FORCE TELEMETRY",
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(292.dp),
                ) {
                    GForceMeterCanvas(
                        longitudinalG = liveGauge.longitudinalG,
                        lateralG = liveGauge.lateralG,
                        totalG = liveGauge.totalG,
                        peakG = snapshot.imu.peakG,
                        onResetPeak = onResetPeakG,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                DynamicsPanelCard(
                    title = "PITCH & ROLL INCLINOMETER",
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(292.dp),
                ) {
                    InclinometerCanvas(
                        rollDeg = liveGauge.rollDeg,
                        pitchDeg = liveGauge.pitchDeg,
                        onTare = onTareInclinometer,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
    }
}

@Composable
private fun DynamicsPanelCard(
    title: String,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val colors = LocalVeloxColors.current
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(colors.bgSurface)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(16.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            text = title,
            style = TextStyle(
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.Bold,
                fontSize = 10.sp,
                letterSpacing = 1.2.sp,
                color = colors.textSecondary,
            ),
            maxLines = 1,
        )
        content()
    }
}

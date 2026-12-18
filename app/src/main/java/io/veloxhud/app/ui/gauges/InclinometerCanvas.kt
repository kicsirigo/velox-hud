package io.veloxhud.app.ui.gauges

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableFloatState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.sp
import io.veloxhud.app.ui.theme.LocalVeloxColors
import java.util.Locale
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.sin

private const val INCLINO_RESPONSE_RATE = 14f
private const val INCLINO_WARN_DEG = 20f
private const val INCLINO_ALERT_DEG = 30f
private const val INCLINO_MAX_PITCH_DISPLAY = 45f

@Composable
fun InclinometerCanvas(
    rollDeg: Float,
    pitchDeg: Float,
    onTare: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current

    val latestRoll by rememberUpdatedState(rollDeg)
    val latestPitch by rememberUpdatedState(pitchDeg)

    val smoothRollState = remember { mutableFloatStateOf(rollDeg) }
    val smoothPitchState = remember { mutableFloatStateOf(pitchDeg) }

    LaunchedEffect(Unit) {
        var lastNanos = 0L
        while (true) {
            withFrameNanos { frameNanos ->
                if (lastNanos != 0L) {
                    val dtSec = ((frameNanos - lastNanos) / 1_000_000_000f).coerceIn(0f, 0.1f)
                    val alpha = 1f - exp(-INCLINO_RESPONSE_RATE * dtSec)

                    val curRoll = smoothRollState.floatValue
                    val tgtRoll = latestRoll
                    val dRoll = tgtRoll - curRoll
                    val nextRoll = if (abs(dRoll) < 0.02f) tgtRoll else curRoll + dRoll * alpha
                    if (nextRoll != curRoll) smoothRollState.floatValue = nextRoll

                    val curPitch = smoothPitchState.floatValue
                    val tgtPitch = latestPitch
                    val dPitch = tgtPitch - curPitch
                    val nextPitch = if (abs(dPitch) < 0.02f) tgtPitch else curPitch + dPitch * alpha
                    if (nextPitch != curPitch) smoothPitchState.floatValue = nextPitch
                }
                lastNanos = frameNanos
            }
        }
    }

    val ladderLabelPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            fontFeatureSettings = "tnum"
        }
    }
    val clipCirclePath = remember { Path() }
    val vehicleBodyPath = remember { Path() }
    val rollPointerPath = remember { Path() }
    val pitchChevronPath = remember { Path() }

    val rollFormatted = remember(rollDeg) { formatSignedDegrees(rollDeg) }
    val pitchFormatted = remember(pitchDeg) { formatSignedDegrees(pitchDeg) }
    val rollColor = angleSeverityColor(rollDeg, colors.accent, colors.statusWarn, colors.statusAlert)
    val pitchColor = angleSeverityColor(pitchDeg, colors.accent, colors.statusWarn, colors.statusAlert)

    val semanticSummary = "Inclinometer roll $rollFormatted, pitch $pitchFormatted"

    BoxWithConstraints(
        modifier = modifier.semantics { contentDescription = semanticSummary },
        contentAlignment = Alignment.Center,
    ) {
        val wideLandscape = maxWidth != Dp.Infinity &&
            maxHeight != Dp.Infinity &&
            maxWidth > maxHeight * 1.35f

        if (wideLandscape) {
            Row(
                modifier = Modifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                    contentAlignment = Alignment.Center,
                ) {
                    HorizonInstrumentCanvas(
                        smoothRollState = smoothRollState,
                        smoothPitchState = smoothPitchState,
                        ladderLabelPaint = ladderLabelPaint,
                        clipCirclePath = clipCirclePath,
                        vehicleBodyPath = vehicleBodyPath,
                        rollPointerPath = rollPointerPath,
                        pitchChevronPath = pitchChevronPath,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                Column(
                    modifier = Modifier.padding(end = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    horizontalAlignment = Alignment.End,
                ) {
                    AngleMetricBlock(label = "ROLL", value = rollFormatted, color = rollColor, alignEnd = true)
                    AngleMetricBlock(label = "PITCH", value = pitchFormatted, color = pitchColor, alignEnd = true)
                    ZeroTareButton(onTare = onTare)
                }
            }
        } else {
            Column(
                modifier = Modifier.fillMaxSize(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    contentAlignment = Alignment.Center,
                ) {
                    HorizonInstrumentCanvas(
                        smoothRollState = smoothRollState,
                        smoothPitchState = smoothPitchState,
                        ladderLabelPaint = ladderLabelPaint,
                        clipCirclePath = clipCirclePath,
                        vehicleBodyPath = vehicleBodyPath,
                        rollPointerPath = rollPointerPath,
                        pitchChevronPath = pitchChevronPath,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    AngleMetricBlock(label = "ROLL", value = rollFormatted, color = rollColor, alignEnd = false)
                    AngleMetricBlock(label = "PITCH", value = pitchFormatted, color = pitchColor, alignEnd = false)
                    ZeroTareButton(onTare = onTare)
                }
            }
        }
    }
}

@Composable
private fun HorizonInstrumentCanvas(
    smoothRollState: MutableFloatState,
    smoothPitchState: MutableFloatState,
    ladderLabelPaint: Paint,
    clipCirclePath: Path,
    vehicleBodyPath: Path,
    rollPointerPath: Path,
    pitchChevronPath: Path,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current

    BoxWithConstraints(
        modifier = modifier,
        contentAlignment = Alignment.Center,
    ) {
        val squareSize = when {
            maxWidth != Dp.Infinity && maxHeight != Dp.Infinity -> min(maxWidth, maxHeight)
            maxWidth != Dp.Infinity -> maxWidth
            maxHeight != Dp.Infinity -> maxHeight
            else -> 200.dp
        }

        Box(modifier = Modifier.size(squareSize), contentAlignment = Alignment.Center) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val roll = smoothRollState.floatValue
                val pitch = smoothPitchState.floatValue

                val halfDim = size.minDimension * 0.5f
                if (halfDim <= 8f) return@Canvas

                // Reserve a sleek vertical pitch ladder bar on the right rim without clipping the square bounds
                val horizonCenter = Offset(size.width * 0.45f, size.height * 0.52f)
                val horizonR = halfDim * 0.78f
                val maxTilt = max(abs(roll), abs(pitch))
                val activeColor = angleSeverityColor(maxTilt, colors.accent, colors.statusWarn, colors.statusAlert)

                val clampedPitch = pitch.coerceIn(-INCLINO_MAX_PITCH_DISPLAY, INCLINO_MAX_PITCH_DISPLAY)
                val pitchOffsetPx = (clampedPitch / INCLINO_MAX_PITCH_DISPLAY) * (horizonR * 0.72f)

                // 1. Clipped Artificial Horizon & Pitch Ladder
                clipCirclePath.reset()
                clipCirclePath.addOval(
                    Rect(
                        left = horizonCenter.x - horizonR,
                        top = horizonCenter.y - horizonR,
                        right = horizonCenter.x + horizonR,
                        bottom = horizonCenter.y + horizonR,
                    ),
                )

                clipPath(clipCirclePath) {
                    val span = horizonR * 2.6f
                    rotate(degrees = -roll, pivot = horizonCenter) {
                        val horizonY = horizonCenter.y + pitchOffsetPx

                        // Upper sky hemisphere
                        drawRect(
                            brush = Brush.verticalGradient(
                                colors = if (colors.isDark) {
                                    listOf(Color(0xFF0A1424), Color(0xFF0F223B))
                                } else {
                                    listOf(Color(0xFFDCEBFA), Color(0xFFF0F6FC))
                                },
                                startY = horizonY - span,
                                endY = horizonY,
                            ),
                            topLeft = Offset(horizonCenter.x - span, horizonY - span),
                            size = Size(span * 2f, span),
                        )

                        // Lower ground hemisphere
                        drawRect(
                            brush = Brush.verticalGradient(
                                colors = if (colors.isDark) {
                                    listOf(Color(0xFF1B1612), Color(0xFF090706))
                                } else {
                                    listOf(Color(0xFFE5DFD5), Color(0xFFCBC1B2))
                                },
                                startY = horizonY,
                                endY = horizonY + span,
                            ),
                            topLeft = Offset(horizonCenter.x - span, horizonY),
                            size = Size(span * 2f, span),
                        )

                        // Crisp artificial horizon line
                        drawLine(
                            color = activeColor,
                            start = Offset(horizonCenter.x - span, horizonY),
                            end = Offset(horizonCenter.x + span, horizonY),
                            strokeWidth = horizonR * 0.022f,
                        )

                        // Pitch ladder rungs inside horizon (-30° to +30° every 10°)
                        ladderLabelPaint.textSize = (horizonR * 0.11f).coerceAtLeast(8f)
                        val labelBaseline = -(ladderLabelPaint.ascent() + ladderLabelPaint.descent()) * 0.5f

                        for (deg in -30..30 step 10) {
                            if (deg == 0) continue
                            val rungY = horizonY - (deg / INCLINO_MAX_PITCH_DISPLAY) * (horizonR * 0.72f)
                            val rungHalfW = if (abs(deg) % 20 == 0) horizonR * 0.24f else horizonR * 0.15f
                            val rungColor = angleSeverityColor(
                                deg.toFloat(),
                                colors.textPrimary.copy(alpha = 0.65f),
                                colors.statusWarn,
                                colors.statusAlert,
                            )

                            drawLine(
                                color = rungColor,
                                start = Offset(horizonCenter.x - rungHalfW, rungY),
                                end = Offset(horizonCenter.x + rungHalfW, rungY),
                                strokeWidth = horizonR * 0.014f,
                                cap = StrokeCap.Round,
                            )

                            if (abs(deg) == 20 || abs(deg) == 30) {
                                ladderLabelPaint.color = rungColor.toArgb()
                                val labelX = horizonCenter.x + rungHalfW + horizonR * 0.12f
                                drawContext.canvas.nativeCanvas.drawText(
                                    abs(deg).toString(),
                                    labelX,
                                    rungY + labelBaseline,
                                    ladderLabelPaint,
                                )
                            }
                        }
                    }
                }

                // 2. Machined outer bezel around horizon aperture
                drawCircle(
                    color = colors.borderSubtle,
                    radius = horizonR,
                    center = horizonCenter,
                    style = Stroke(width = halfDim * 0.018f),
                )

                // 3. Top roll-bank degree scale (-45° to +45° with amber 20° and red 30° ticks)
                val rollArcR = horizonR * 1.09f
                for (deg in -45..45 step 5) {
                    val isMajor = deg % 15 == 0 || abs(deg) == 20 || abs(deg) == 30
                    val rad = (deg - 90.0) * (PI / 180.0)
                    val c = cos(rad).toFloat()
                    val s = sin(rad).toFloat()
                    val len = if (isMajor) horizonR * 0.08f else horizonR * 0.042f
                    val tickColor = when {
                        abs(deg) >= 30 -> colors.statusAlert
                        abs(deg) >= 20 -> colors.statusWarn
                        deg == 0 -> colors.textPrimary
                        else -> colors.textSecondary.copy(alpha = 0.65f)
                    }
                    drawLine(
                        color = tickColor,
                        start = Offset(horizonCenter.x + (rollArcR - len) * c, horizonCenter.y + (rollArcR - len) * s),
                        end = Offset(horizonCenter.x + rollArcR * c, horizonCenter.y + rollArcR * s),
                        strokeWidth = if (isMajor) halfDim * 0.014f else halfDim * 0.008f,
                        cap = StrokeCap.Round,
                    )
                }

                // Live rotating roll pointer triangle along top arc
                val clampedRollPointer = roll.coerceIn(-45f, 45f)
                rotate(degrees = clampedRollPointer, pivot = horizonCenter) {
                    val ptrTipY = horizonCenter.y - horizonR * 0.99f
                    val ptrBaseY = horizonCenter.y - horizonR * 0.89f
                    val ptrHalfW = horizonR * 0.065f
                    rollPointerPath.reset()
                    rollPointerPath.moveTo(horizonCenter.x, ptrTipY)
                    rollPointerPath.lineTo(horizonCenter.x - ptrHalfW, ptrBaseY)
                    rollPointerPath.lineTo(horizonCenter.x + ptrHalfW, ptrBaseY)
                    rollPointerPath.close()
                    drawPath(
                        path = rollPointerPath,
                        color = angleSeverityColor(roll, colors.accent, colors.statusWarn, colors.statusAlert),
                    )
                }

                // 4. Centered precision vehicle roll silhouette + level wing reticle
                val bodyW = horizonR * 0.54f
                val bodyH = horizonR * 0.24f
                val roofW = bodyW * 0.56f
                val baseY = horizonCenter.y + bodyH * 0.42f
                val beltY = horizonCenter.y - bodyH * 0.05f
                val roofY = horizonCenter.y - bodyH * 0.56f

                vehicleBodyPath.reset()
                vehicleBodyPath.moveTo(horizonCenter.x - bodyW * 0.5f, baseY)
                vehicleBodyPath.lineTo(horizonCenter.x - bodyW * 0.5f, beltY)
                vehicleBodyPath.lineTo(horizonCenter.x - roofW * 0.5f, roofY)
                vehicleBodyPath.lineTo(horizonCenter.x + roofW * 0.5f, roofY)
                vehicleBodyPath.lineTo(horizonCenter.x + bodyW * 0.5f, beltY)
                vehicleBodyPath.lineTo(horizonCenter.x + bodyW * 0.5f, baseY)
                vehicleBodyPath.close()

                val silhouetteStroke = angleSeverityColor(roll, colors.textPrimary, colors.statusWarn, colors.statusAlert)
                drawPath(
                    path = vehicleBodyPath,
                    color = colors.bgCanvas.copy(alpha = 0.72f),
                )
                drawPath(
                    path = vehicleBodyPath,
                    color = silhouetteStroke,
                    style = Stroke(width = horizonR * 0.022f),
                )

                // Left & right tire silhouettes
                val wheelW = bodyW * 0.18f
                val wheelH = bodyH * 0.36f
                drawRoundRect(
                    color = silhouetteStroke,
                    topLeft = Offset(horizonCenter.x - bodyW * 0.44f, baseY - wheelH * 0.2f),
                    size = Size(wheelW, wheelH),
                    cornerRadius = CornerRadius(wheelW * 0.25f, wheelW * 0.25f),
                )
                drawRoundRect(
                    color = silhouetteStroke,
                    topLeft = Offset(horizonCenter.x + bodyW * 0.44f - wheelW, baseY - wheelH * 0.2f),
                    size = Size(wheelW, wheelH),
                    cornerRadius = CornerRadius(wheelW * 0.25f, wheelW * 0.25f),
                )

                // Fixed horizontal wing-level reference tabs on left & right of vehicle
                drawLine(
                    color = activeColor,
                    start = Offset(horizonCenter.x - horizonR * 0.86f, horizonCenter.y),
                    end = Offset(horizonCenter.x - bodyW * 0.62f, horizonCenter.y),
                    strokeWidth = horizonR * 0.024f,
                    cap = StrokeCap.Round,
                )
                drawLine(
                    color = activeColor,
                    start = Offset(horizonCenter.x + bodyW * 0.62f, horizonCenter.y),
                    end = Offset(horizonCenter.x + horizonR * 0.86f, horizonCenter.y),
                    strokeWidth = horizonR * 0.024f,
                    cap = StrokeCap.Round,
                )

                // 5. Dedicated vertical Pitch Ladder Bar along the right side
                val barX = size.width * 0.90f
                val barTop = horizonCenter.y - horizonR * 0.78f
                val barBottom = horizonCenter.y + horizonR * 0.78f
                val barHalfH = (barBottom - barTop) * 0.5f

                // Track spine
                drawLine(
                    color = colors.borderSubtle,
                    start = Offset(barX, barTop),
                    end = Offset(barX, barBottom),
                    strokeWidth = halfDim * 0.016f,
                    cap = StrokeCap.Round,
                )

                // Pitch bar ticks (-30°, -20°, -10°, 0°, +10°, +20°, +30°)
                for (deg in -30..30 step 10) {
                    val y = horizonCenter.y - (deg / 35f) * barHalfH
                    val tickW = if (deg == 0) halfDim * 0.07f else halfDim * 0.045f
                    val tickColor = angleSeverityColor(
                        deg.toFloat(),
                        colors.textSecondary,
                        colors.statusWarn,
                        colors.statusAlert,
                    )
                    drawLine(
                        color = tickColor,
                        start = Offset(barX - tickW, y),
                        end = Offset(barX + tickW * 0.5f, y),
                        strokeWidth = if (deg == 0) halfDim * 0.016f else halfDim * 0.011f,
                        cap = StrokeCap.Round,
                    )
                }

                // Live sliding pitch chevron pointer
                val clampedBarPitch = pitch.coerceIn(-35f, 35f)
                val chevronY = horizonCenter.y - (clampedBarPitch / 35f) * barHalfH
                val pitchIndicatorColor = angleSeverityColor(
                    pitch,
                    colors.accent,
                    colors.statusWarn,
                    colors.statusAlert,
                )
                val chevW = halfDim * 0.068f
                val chevHalfH = halfDim * 0.045f
                pitchChevronPath.reset()
                pitchChevronPath.moveTo(barX - halfDim * 0.02f, chevronY)
                pitchChevronPath.lineTo(barX - halfDim * 0.02f - chevW, chevronY - chevHalfH)
                pitchChevronPath.lineTo(barX - halfDim * 0.02f - chevW, chevronY + chevHalfH)
                pitchChevronPath.close()
                drawPath(path = pitchChevronPath, color = pitchIndicatorColor)
            }
        }
    }
}

private fun formatSignedDegrees(deg: Float): String {
    val clean = if (abs(deg) < 0.05f) 0f else deg
    return String.format(Locale.US, "%+.1f°", clean)
}

private fun angleSeverityColor(
    angleDeg: Float,
    normal: Color,
    warn: Color,
    alert: Color,
): Color {
    val magnitude = abs(angleDeg)
    return when {
        magnitude > INCLINO_ALERT_DEG -> alert
        magnitude > INCLINO_WARN_DEG -> warn
        else -> normal
    }
}

@Composable
private fun AngleMetricBlock(
    label: String,
    value: String,
    color: Color,
    alignEnd: Boolean,
) {
    val colors = LocalVeloxColors.current
    Column(
        horizontalAlignment = if (alignEnd) Alignment.End else Alignment.Start,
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
        )
        Text(
            text = value,
            style = TextStyle(
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp,
                fontFeatureSettings = "tnum",
                color = color,
            ),
            maxLines = 1,
        )
    }
}

@Composable
private fun ZeroTareButton(onTare: () -> Unit) {
    val colors = LocalVeloxColors.current
    Box(
        modifier = Modifier
            .sizeIn(minWidth = 44.dp, minHeight = 44.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(colors.bgElevated)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(10.dp))
            .clickable(
                role = Role.Button,
                onClickLabel = "Zero tare inclinometer",
                onClick = onTare,
            )
            .padding(horizontal = 14.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = "ZERO",
            style = TextStyle(
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
                fontSize = 11.sp,
                letterSpacing = 1.0.sp,
                color = colors.textPrimary,
            ),
            maxLines = 1,
        )
    }
}

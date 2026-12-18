package io.veloxhud.app.ui.gauges

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import io.veloxhud.app.core.model.DialStyle
import io.veloxhud.app.core.model.NeedleStyle
import io.veloxhud.app.ui.theme.LocalVeloxColors
import io.veloxhud.app.ui.theme.VeloxColors
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.roundToInt
import kotlin.math.sin

private const val SWEEP_START_DEG = 135f
private const val SWEEP_TOTAL_DEG = 270f
private const val REDLINE_START_FRACTION = 0.82f
private const val NEEDLE_RESPONSE_RATE = 14f

@Composable
fun AnalogSpeedometerCanvas(
    speedValue: Float,
    maxSpeedScale: Int,
    unitLabel: String,
    dialStyle: DialStyle,
    needleStyle: NeedleStyle,
    isOverspeed: Boolean,
    showOdometer: Boolean,
    odometerText: String,
    distanceUnitLabel: String,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current
    val safeMaxScale = maxSpeedScale.coerceAtLeast(20)
    val clampedTargetSpeed = speedValue.coerceAtLeast(0f)

    val latestTargetSpeed by rememberUpdatedState(clampedTargetSpeed)
    val latestOverspeed by rememberUpdatedState(isOverspeed)

    val animatedSpeedState = remember { mutableFloatStateOf(clampedTargetSpeed) }
    val overspeedPulseState = remember { mutableFloatStateOf(0f) }

    LaunchedEffect(Unit) {
        var lastNanos = 0L
        while (true) {
            withFrameNanos { frameNanos ->
                if (lastNanos != 0L) {
                    val dtSec = ((frameNanos - lastNanos) / 1_000_000_000f).coerceIn(0f, 0.1f)
                    val alpha = 1f - exp(-NEEDLE_RESPONSE_RATE * dtSec)
                    val current = animatedSpeedState.floatValue
                    val target = latestTargetSpeed
                    val diff = target - current
                    if (abs(diff) < 0.01f) {
                        if (current != target) animatedSpeedState.floatValue = target
                    } else {
                        animatedSpeedState.floatValue = current + diff * alpha
                    }
                }
                if (latestOverspeed) {
                    val sec = (frameNanos / 1_000_000_000.0)
                    overspeedPulseState.floatValue = (0.5 + 0.5 * sin(sec * 6.5)).toFloat()
                } else if (overspeedPulseState.floatValue != 0f) {
                    overspeedPulseState.floatValue = 0f
                }
                lastNanos = frameNanos
            }
        }
    }

    val tickLabelPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            fontFeatureSettings = "tnum"
        }
    }
    val speedReadoutPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            fontFeatureSettings = "tnum"
        }
    }
    val unitPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            letterSpacing = 0.14f
        }
    }
    val odoDigitPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            fontFeatureSettings = "tnum"
        }
    }
    val odoUnitPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.LEFT
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            letterSpacing = 0.08f
        }
    }
    val needlePath = remember { Path() }
    val odometerDrums = remember(odometerText) { parseOdometerDrums(odometerText) }

    val semanticText = "${clampedTargetSpeed.roundToInt()} $unitLabel"

    BoxWithConstraints(
        modifier = modifier.semantics { contentDescription = semanticText },
        contentAlignment = Alignment.Center,
    ) {
        val gaugeSize = when {
            maxWidth != Dp.Infinity && maxHeight != Dp.Infinity -> min(maxWidth, maxHeight)
            maxWidth != Dp.Infinity -> maxWidth
            maxHeight != Dp.Infinity -> maxHeight
            else -> 280.dp
        }

        Box(
            modifier = Modifier.size(gaugeSize),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val displaySpeed = animatedSpeedState.floatValue
                val pulse = overspeedPulseState.floatValue

                val radius = size.minDimension * 0.5f
                if (radius <= 8f) return@Canvas
                val center = Offset(size.width * 0.5f, size.height * 0.5f)
                val dialRadius = radius * 0.95f

                val rawFraction = displaySpeed / safeMaxScale.toFloat()
                val arcFraction = rawFraction.coerceIn(0f, 1f)
                val needleFraction = rawFraction.coerceIn(0f, 1.03f)
                val needleAngleDeg = SWEEP_START_DEG + needleFraction * SWEEP_TOTAL_DEG
                val inRedline = rawFraction >= REDLINE_START_FRACTION
                val activeColor = when {
                    isOverspeed || inRedline -> colors.statusAlert
                    else -> colors.accent
                }

                // 1. Overspeed subtle outer halo
                if (isOverspeed) {
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                colors.statusAlert.copy(alpha = 0.0f),
                                colors.statusAlert.copy(alpha = 0.08f + 0.14f * pulse),
                                colors.statusAlert.copy(alpha = 0.0f),
                            ),
                            center = center,
                            radius = radius,
                        ),
                        radius = radius,
                        center = center,
                    )
                }

                // 2. Dial style face, bezel, tracks, ticks, and scale numbers
                when (dialStyle) {
                    DialStyle.CLASSIC -> drawClassicDial(
                        center = center,
                        dialRadius = dialRadius,
                        maxScale = safeMaxScale,
                        arcFraction = arcFraction,
                        activeColor = activeColor,
                        colors = colors,
                        tickLabelPaint = tickLabelPaint,
                    )

                    DialStyle.MINIMAL -> drawMinimalDial(
                        center = center,
                        dialRadius = dialRadius,
                        maxScale = safeMaxScale,
                        arcFraction = arcFraction,
                        activeColor = activeColor,
                        colors = colors,
                        tickLabelPaint = tickLabelPaint,
                    )

                    DialStyle.SPORT -> drawSportDial(
                        center = center,
                        dialRadius = dialRadius,
                        maxScale = safeMaxScale,
                        arcFraction = arcFraction,
                        activeColor = activeColor,
                        colors = colors,
                        tickLabelPaint = tickLabelPaint,
                    )
                }

                // 3. Glow-arc indicator or physical needle
                when (needleStyle) {
                    NeedleStyle.GLOW_ARC -> drawGlowArcIndicator(
                        center = center,
                        dialRadius = dialRadius,
                        dialStyle = dialStyle,
                        arcFraction = arcFraction,
                        activeColor = activeColor,
                        colors = colors,
                    )

                    NeedleStyle.TAPERED, NeedleStyle.POINTER -> {
                        // Draw center/lower digital readout BEFORE needle so needle sweeps over cleanly if needed
                    }
                }

                // 4. Overspeed micro-badge near top inner arc
                if (isOverspeed) {
                    drawOverspeedBadge(
                        center = center,
                        dialRadius = dialRadius,
                        colors = colors,
                        pulse = pulse,
                        labelPaint = unitPaint,
                    )
                }

                // 5. Center digital speed readout & unit label
                val hasCenterHub = needleStyle != NeedleStyle.GLOW_ARC
                drawSpeedAndUnitReadout(
                    center = center,
                    dialRadius = dialRadius,
                    speedInt = displaySpeed.roundToInt().coerceAtLeast(0),
                    unitLabel = unitLabel,
                    hasCenterHub = hasCenterHub,
                    showOdometer = showOdometer,
                    isOverspeed = isOverspeed,
                    colors = colors,
                    speedPaint = speedReadoutPaint,
                    unitPaint = unitPaint,
                )

                // 6. Optional 6-digit mechanical odometer drum in lower open quadrant
                if (showOdometer) {
                    drawOdometerDrum(
                        center = center,
                        dialRadius = dialRadius,
                        drums = odometerDrums,
                        distanceUnitLabel = distanceUnitLabel,
                        colors = colors,
                        digitPaint = odoDigitPaint,
                        unitPaint = odoUnitPaint,
                    )
                }

                // 7. Physical needle rendered on top of dial/readout for authentic depth
                when (needleStyle) {
                    NeedleStyle.TAPERED -> drawTaperedNeedle(
                        center = center,
                        dialRadius = dialRadius,
                        angleDeg = needleAngleDeg,
                        activeColor = activeColor,
                        colors = colors,
                        path = needlePath,
                    )

                    NeedleStyle.POINTER -> drawPointerNeedle(
                        center = center,
                        dialRadius = dialRadius,
                        angleDeg = needleAngleDeg,
                        activeColor = activeColor,
                        colors = colors,
                    )

                    NeedleStyle.GLOW_ARC -> Unit
                }
            }
        }
    }
}

private fun scaleSteps(maxScale: Int): Pair<Int, Int> = when {
    maxScale <= 80 -> 10 to 2
    maxScale <= 160 -> 20 to 5
    maxScale <= 260 -> 20 to 5
    maxScale <= 360 -> 40 to 10
    else -> 50 to 10
}

private fun DrawScope.drawClassicDial(
    center: Offset,
    dialRadius: Float,
    maxScale: Int,
    arcFraction: Float,
    activeColor: Color,
    colors: VeloxColors,
    tickLabelPaint: Paint,
) {
    // Machined metallic outer bezel
    val bezelColors = if (colors.isDark) {
        listOf(Color(0xFF2D3545), Color(0xFF10141C), Color(0xFF07090D), Color(0xFF1E2430))
    } else {
        listOf(Color(0xFFFFFFFF), Color(0xFFD6DEE8), Color(0xFFB5C2D1), Color(0xFFE7EEF6))
    }
    drawCircle(
        brush = Brush.linearGradient(
            colors = bezelColors,
            start = Offset(center.x - dialRadius, center.y - dialRadius),
            end = Offset(center.x + dialRadius, center.y + dialRadius),
        ),
        radius = dialRadius,
        center = center,
    )

    // Recessed dial face
    val faceRadius = dialRadius * 0.945f
    drawCircle(
        brush = Brush.radialGradient(
            colors = if (colors.isDark) {
                listOf(Color(0xFF0F131B), Color(0xFF05070A), Color(0xFF000000))
            } else {
                listOf(Color(0xFFFFFFFF), Color(0xFFF6F8FB), Color(0xFFE9EEF5))
            },
            center = center,
            radius = faceRadius,
        ),
        radius = faceRadius,
        center = center,
    )

    // Inner hairline bezel ring
    drawCircle(
        color = colors.borderSubtle.copy(alpha = if (colors.isDark) 0.7f else 0.9f),
        radius = faceRadius,
        center = center,
        style = Stroke(width = dialRadius * 0.01f),
    )

    // Subtle track arc + active speed sweep + redline arc
    val trackRadius = dialRadius * 0.875f
    val arcTopLeft = Offset(center.x - trackRadius, center.y - trackRadius)
    val arcSize = Size(trackRadius * 2f, trackRadius * 2f)
    val trackStroke = dialRadius * 0.022f

    drawArc(
        color = colors.borderSubtle.copy(alpha = 0.35f),
        startAngle = SWEEP_START_DEG,
        sweepAngle = SWEEP_TOTAL_DEG,
        useCenter = false,
        topLeft = arcTopLeft,
        size = arcSize,
        style = Stroke(width = trackStroke, cap = StrokeCap.Butt),
    )

    // Redline zone (last 18% of scale)
    val redlineStart = SWEEP_START_DEG + SWEEP_TOTAL_DEG * REDLINE_START_FRACTION
    val redlineSweep = SWEEP_TOTAL_DEG * (1f - REDLINE_START_FRACTION)
    drawArc(
        color = colors.statusAlert.copy(alpha = 0.85f),
        startAngle = redlineStart,
        sweepAngle = redlineSweep,
        useCenter = false,
        topLeft = arcTopLeft,
        size = arcSize,
        style = Stroke(width = trackStroke * 1.45f, cap = StrokeCap.Butt),
    )

    // Active progress highlight arc
    if (arcFraction > 0.002f) {
        drawArc(
            color = activeColor.copy(alpha = if (colors.isDark) 0.35f else 0.25f),
            startAngle = SWEEP_START_DEG,
            sweepAngle = SWEEP_TOTAL_DEG * arcFraction,
            useCenter = false,
            topLeft = arcTopLeft,
            size = arcSize,
            style = Stroke(width = trackStroke * 2.2f, cap = StrokeCap.Round),
        )
        drawArc(
            color = activeColor,
            startAngle = SWEEP_START_DEG,
            sweepAngle = SWEEP_TOTAL_DEG * arcFraction,
            useCenter = false,
            topLeft = arcTopLeft,
            size = arcSize,
            style = Stroke(width = trackStroke, cap = StrokeCap.Round),
        )
    }

    // Major, medium, and minor ticks + crisp painted numbers
    val (majorStep, minorStep) = scaleSteps(maxScale)
    val midStep = majorStep / 2
    val outerTickR = dialRadius * 0.855f
    val labelR = dialRadius * 0.655f

    tickLabelPaint.textSize = (dialRadius * 0.112f).coerceAtLeast(10f)
    val labelBaselineOffset = -(tickLabelPaint.ascent() + tickLabelPaint.descent()) * 0.5f

    var value = 0
    while (value <= maxScale) {
        val fraction = value / maxScale.toFloat()
        val angleDeg = SWEEP_START_DEG + fraction * SWEEP_TOTAL_DEG
        val rad = angleDeg * (PI / 180.0)
        val cosA = cos(rad).toFloat()
        val sinA = sin(rad).toFloat()

        val isMajor = value % majorStep == 0
        val isMid = !isMajor && midStep > 0 && value % midStep == 0
        val isRedline = fraction >= REDLINE_START_FRACTION

        val tickLen = when {
            isMajor -> dialRadius * 0.095f
            isMid -> dialRadius * 0.062f
            else -> dialRadius * 0.036f
        }
        val tickStroke = when {
            isMajor -> dialRadius * 0.017f
            isMid -> dialRadius * 0.011f
            else -> dialRadius * 0.007f
        }
        val tickColor = when {
            isRedline -> colors.statusAlert
            isMajor -> colors.textPrimary
            isMid -> colors.textSecondary
            else -> colors.textSecondary.copy(alpha = 0.55f)
        }

        val startPt = Offset(center.x + (outerTickR - tickLen) * cosA, center.y + (outerTickR - tickLen) * sinA)
        val endPt = Offset(center.x + outerTickR * cosA, center.y + outerTickR * sinA)
        drawLine(
            color = tickColor,
            start = startPt,
            end = endPt,
            strokeWidth = tickStroke,
            cap = StrokeCap.Round,
        )

        if (isMajor) {
            val lx = center.x + labelR * cosA
            val ly = center.y + labelR * sinA + labelBaselineOffset
            tickLabelPaint.color = if (isRedline) colors.statusAlert.toArgb() else colors.textPrimary.toArgb()
            drawContext.canvas.nativeCanvas.drawText(value.toString(), lx, ly, tickLabelPaint)
        }

        value += minorStep
    }
}

private fun DrawScope.drawMinimalDial(
    center: Offset,
    dialRadius: Float,
    maxScale: Int,
    arcFraction: Float,
    activeColor: Color,
    colors: VeloxColors,
    tickLabelPaint: Paint,
) {
    // Clean minimalist circular backing
    drawCircle(
        color = if (colors.isDark) Color(0xFF040507) else colors.bgSurface,
        radius = dialRadius * 0.96f,
        center = center,
    )
    drawCircle(
        color = colors.borderSubtle.copy(alpha = 0.35f),
        radius = dialRadius * 0.96f,
        center = center,
        style = Stroke(width = dialRadius * 0.008f),
    )

    val trackRadius = dialRadius * 0.84f
    val arcTopLeft = Offset(center.x - trackRadius, center.y - trackRadius)
    val arcSize = Size(trackRadius * 2f, trackRadius * 2f)
    val strokeW = dialRadius * 0.052f

    // Clean thin arc track
    drawArc(
        color = colors.borderSubtle.copy(alpha = if (colors.isDark) 0.48f else 0.65f),
        startAngle = SWEEP_START_DEG,
        sweepAngle = SWEEP_TOTAL_DEG,
        useCenter = false,
        topLeft = arcTopLeft,
        size = arcSize,
        style = Stroke(width = strokeW, cap = StrokeCap.Round),
    )

    // Subtle redline zone cap on the outer perimeter
    val redlineStart = SWEEP_START_DEG + SWEEP_TOTAL_DEG * REDLINE_START_FRACTION
    val redlineSweep = SWEEP_TOTAL_DEG * (1f - REDLINE_START_FRACTION)
    val redlineR = dialRadius * 0.91f
    drawArc(
        color = colors.statusAlert.copy(alpha = 0.72f),
        startAngle = redlineStart,
        sweepAngle = redlineSweep,
        useCenter = false,
        topLeft = Offset(center.x - redlineR, center.y - redlineR),
        size = Size(redlineR * 2f, redlineR * 2f),
        style = Stroke(width = dialRadius * 0.014f, cap = StrokeCap.Round),
    )

    // Active accent progress arc with soft GPU bloom
    if (arcFraction > 0.002f) {
        val sweep = SWEEP_TOTAL_DEG * arcFraction
        if (colors.isDark) {
            drawArc(
                color = activeColor.copy(alpha = 0.18f),
                startAngle = SWEEP_START_DEG,
                sweepAngle = sweep,
                useCenter = false,
                topLeft = arcTopLeft,
                size = arcSize,
                style = Stroke(width = strokeW * 2.4f, cap = StrokeCap.Round),
            )
        }
        drawArc(
            color = activeColor,
            startAngle = SWEEP_START_DEG,
            sweepAngle = sweep,
            useCenter = false,
            topLeft = arcTopLeft,
            size = arcSize,
            style = Stroke(width = strokeW, cap = StrokeCap.Round),
        )
    }

    // Minimalist quarter/end ticks and 0 / max labels
    val innerR = dialRadius * 0.73f
    val outerR = dialRadius * 0.775f
    val marks = listOf(0f, 0.25f, 0.5f, 0.75f, 1f)
    marks.forEach { frac ->
        val rad = (SWEEP_START_DEG + frac * SWEEP_TOTAL_DEG) * (PI / 180.0)
        val c = cos(rad).toFloat()
        val s = sin(rad).toFloat()
        drawLine(
            color = if (frac >= REDLINE_START_FRACTION) colors.statusAlert else colors.textSecondary.copy(alpha = 0.55f),
            start = Offset(center.x + innerR * c, center.y + innerR * s),
            end = Offset(center.x + outerR * c, center.y + outerR * s),
            strokeWidth = dialRadius * 0.012f,
            cap = StrokeCap.Round,
        )
    }

    tickLabelPaint.textSize = (dialRadius * 0.095f).coerceAtLeast(9f)
    val baselineOffset = -(tickLabelPaint.ascent() + tickLabelPaint.descent()) * 0.5f
    val endLabelR = dialRadius * 0.67f
    listOf(0f to "0", 1f to maxScale.toString()).forEach { (frac, text) ->
        val rad = (SWEEP_START_DEG + frac * SWEEP_TOTAL_DEG) * (PI / 180.0)
        tickLabelPaint.color = if (frac >= REDLINE_START_FRACTION) {
            colors.statusAlert.toArgb()
        } else {
            colors.textSecondary.toArgb()
        }
        drawContext.canvas.nativeCanvas.drawText(
            text,
            center.x + endLabelR * cos(rad).toFloat(),
            center.y + endLabelR * sin(rad).toFloat() + baselineOffset,
            tickLabelPaint,
        )
    }
}

private fun DrawScope.drawSportDial(
    center: Offset,
    dialRadius: Float,
    maxScale: Int,
    arcFraction: Float,
    activeColor: Color,
    colors: VeloxColors,
    tickLabelPaint: Paint,
) {
    // Motorsport carbon-dark ring & double bezel
    drawCircle(
        color = if (colors.isDark) Color(0xFF06080C) else colors.bgSurface,
        radius = dialRadius * 0.97f,
        center = center,
    )
    drawCircle(
        color = colors.borderSubtle.copy(alpha = 0.7f),
        radius = dialRadius * 0.97f,
        center = center,
        style = Stroke(width = dialRadius * 0.014f),
    )

    // Glowing motorsport accent sweep arc
    val sweepR = dialRadius * 0.86f
    val sweepTopLeft = Offset(center.x - sweepR, center.y - sweepR)
    val sweepSize = Size(sweepR * 2f, sweepR * 2f)

    // Background channel
    drawArc(
        color = colors.borderSubtle.copy(alpha = 0.28f),
        startAngle = SWEEP_START_DEG,
        sweepAngle = SWEEP_TOTAL_DEG,
        useCenter = false,
        topLeft = sweepTopLeft,
        size = sweepSize,
        style = Stroke(width = dialRadius * 0.07f, cap = StrokeCap.Butt),
    )

    // Motorsport redline band (last 18%)
    val redlineStart = SWEEP_START_DEG + SWEEP_TOTAL_DEG * REDLINE_START_FRACTION
    val redlineSweep = SWEEP_TOTAL_DEG * (1f - REDLINE_START_FRACTION)
    drawArc(
        color = colors.statusAlert.copy(alpha = if (colors.isDark) 0.28f else 0.20f),
        startAngle = redlineStart,
        sweepAngle = redlineSweep,
        useCenter = false,
        topLeft = sweepTopLeft,
        size = sweepSize,
        style = Stroke(width = dialRadius * 0.075f, cap = StrokeCap.Butt),
    )

    // Glowing active speed sweep arc
    if (arcFraction > 0.002f) {
        val activeSweep = SWEEP_TOTAL_DEG * arcFraction
        drawArc(
            color = activeColor.copy(alpha = if (colors.isDark) 0.24f else 0.16f),
            startAngle = SWEEP_START_DEG,
            sweepAngle = activeSweep,
            useCenter = false,
            topLeft = sweepTopLeft,
            size = sweepSize,
            style = Stroke(width = dialRadius * 0.115f, cap = StrokeCap.Butt),
        )
        drawArc(
            color = activeColor.copy(alpha = 0.92f),
            startAngle = SWEEP_START_DEG,
            sweepAngle = activeSweep,
            useCenter = false,
            topLeft = sweepTopLeft,
            size = sweepSize,
            style = Stroke(width = dialRadius * 0.036f, cap = StrokeCap.Butt),
        )
    }

    // Dual outer tachometer-style tick rings (outer fine ticks + inner illuminated bars)
    val totalFineTicks = 54
    val outerRingEnd = dialRadius * 0.945f
    val outerRingStart = dialRadius * 0.905f
    for (i in 0..totalFineTicks) {
        val frac = i / totalFineTicks.toFloat()
        val rad = (SWEEP_START_DEG + frac * SWEEP_TOTAL_DEG) * (PI / 180.0)
        val c = cos(rad).toFloat()
        val s = sin(rad).toFloat()
        val lit = frac <= arcFraction + 0.001f
        val isRed = frac >= REDLINE_START_FRACTION
        val color = when {
            isRed && lit -> colors.statusAlert
            isRed -> colors.statusAlert.copy(alpha = 0.55f)
            lit -> activeColor
            else -> colors.textSecondary.copy(alpha = 0.35f)
        }
        drawLine(
            color = color,
            start = Offset(center.x + outerRingStart * c, center.y + outerRingStart * s),
            end = Offset(center.x + outerRingEnd * c, center.y + outerRingEnd * s),
            strokeWidth = dialRadius * 0.011f,
            cap = StrokeCap.Butt,
        )
    }

    // Inner bold tachometer ticks & speed numbers
    val (majorStep, minorStep) = scaleSteps(maxScale)
    val innerTickOuter = dialRadius * 0.815f
    val labelR = dialRadius * 0.625f
    tickLabelPaint.textSize = (dialRadius * 0.114f).coerceAtLeast(10f)
    val baselineOffset = -(tickLabelPaint.ascent() + tickLabelPaint.descent()) * 0.5f

    var value = 0
    while (value <= maxScale) {
        val frac = value / maxScale.toFloat()
        val rad = (SWEEP_START_DEG + frac * SWEEP_TOTAL_DEG) * (PI / 180.0)
        val c = cos(rad).toFloat()
        val s = sin(rad).toFloat()
        val isMajor = value % majorStep == 0
        val isRed = frac >= REDLINE_START_FRACTION
        val lit = frac <= arcFraction + 0.001f

        val tickLen = if (isMajor) dialRadius * 0.095f else dialRadius * 0.045f
        val strokeW = if (isMajor) dialRadius * 0.021f else dialRadius * 0.010f
        val color = when {
            isRed -> colors.statusAlert
            lit && isMajor -> activeColor
            isMajor -> colors.textPrimary
            else -> colors.textSecondary.copy(alpha = 0.45f)
        }

        drawLine(
            color = color,
            start = Offset(center.x + (innerTickOuter - tickLen) * c, center.y + (innerTickOuter - tickLen) * s),
            end = Offset(center.x + innerTickOuter * c, center.y + innerTickOuter * s),
            strokeWidth = strokeW,
            cap = StrokeCap.Butt,
        )

        if (isMajor) {
            tickLabelPaint.color = when {
                isRed -> colors.statusAlert.toArgb()
                lit -> colors.textPrimary.toArgb()
                else -> colors.textSecondary.toArgb()
            }
            drawContext.canvas.nativeCanvas.drawText(
                value.toString(),
                center.x + labelR * c,
                center.y + labelR * s + baselineOffset,
                tickLabelPaint,
            )
        }

        value += minorStep
    }
}

private fun DrawScope.drawGlowArcIndicator(
    center: Offset,
    dialRadius: Float,
    dialStyle: DialStyle,
    arcFraction: Float,
    activeColor: Color,
    colors: VeloxColors,
) {
    val indicatorR = when (dialStyle) {
        DialStyle.MINIMAL -> dialRadius * 0.84f
        DialStyle.SPORT -> dialRadius * 0.86f
        DialStyle.CLASSIC -> dialRadius * 0.875f
    }
    val topLeft = Offset(center.x - indicatorR, center.y - indicatorR)
    val arcSize = Size(indicatorR * 2f, indicatorR * 2f)
    val sweep = SWEEP_TOTAL_DEG * arcFraction

    if (arcFraction > 0.002f) {
        // Multi-layer GPU bloom arc
        drawArc(
            color = activeColor.copy(alpha = if (colors.isDark) 0.22f else 0.14f),
            startAngle = SWEEP_START_DEG,
            sweepAngle = sweep,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = Stroke(width = dialRadius * 0.12f, cap = StrokeCap.Round),
        )
        drawArc(
            color = activeColor.copy(alpha = 0.55f),
            startAngle = SWEEP_START_DEG,
            sweepAngle = sweep,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = Stroke(width = dialRadius * 0.064f, cap = StrokeCap.Round),
        )
        drawArc(
            color = if (colors.isDark) Color.White.copy(alpha = 0.92f) else activeColor,
            startAngle = SWEEP_START_DEG,
            sweepAngle = sweep,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = Stroke(width = dialRadius * 0.022f, cap = StrokeCap.Round),
        )
    }

    // Luminous leading-edge bead
    val tipRad = (SWEEP_START_DEG + sweep) * (PI / 180.0)
    val tipCenter = Offset(
        center.x + indicatorR * cos(tipRad).toFloat(),
        center.y + indicatorR * sin(tipRad).toFloat(),
    )
    drawCircle(
        color = activeColor.copy(alpha = 0.35f),
        radius = dialRadius * 0.056f,
        center = tipCenter,
    )
    drawCircle(
        color = if (colors.isDark) Color.White else activeColor,
        radius = dialRadius * 0.026f,
        center = tipCenter,
    )
}

private fun DrawScope.drawTaperedNeedle(
    center: Offset,
    dialRadius: Float,
    angleDeg: Float,
    activeColor: Color,
    colors: VeloxColors,
    path: Path,
) {
    val tipLen = dialRadius * 0.80f
    val tailLen = dialRadius * 0.17f
    val baseHalfW = dialRadius * 0.032f
    val tipHalfW = dialRadius * 0.006f

    rotate(degrees = angleDeg, pivot = center) {
        path.reset()
        path.moveTo(center.x - tailLen, center.y - baseHalfW * 0.72f)
        path.lineTo(center.x + tipLen, center.y - tipHalfW)
        path.lineTo(center.x + tipLen, center.y + tipHalfW)
        path.lineTo(center.x - tailLen, center.y + baseHalfW * 0.72f)
        path.close()

        // Subtle needle shadow / glow
        drawLine(
            color = if (colors.isDark) activeColor.copy(alpha = 0.28f) else Color.Black.copy(alpha = 0.16f),
            start = Offset(center.x - tailLen, center.y),
            end = Offset(center.x + tipLen, center.y),
            strokeWidth = baseHalfW * 2.5f,
            cap = StrokeCap.Round,
        )

        // Tapered needle body
        drawPath(path = path, color = activeColor)

        // Crisp bright center spine
        drawLine(
            color = Color.White.copy(alpha = if (colors.isDark) 0.78f else 0.55f),
            start = Offset(center.x, center.y),
            end = Offset(center.x + tipLen * 0.92f, center.y),
            strokeWidth = dialRadius * 0.008f,
            cap = StrokeCap.Round,
        )
    }

    // Machined multi-ring center hub cap
    val outerHubR = dialRadius * 0.095f
    drawCircle(
        brush = Brush.radialGradient(
            colors = if (colors.isDark) {
                listOf(Color(0xFF333D4F), Color(0xFF12161E), Color(0xFF05070A))
            } else {
                listOf(Color(0xFFFFFFFF), Color(0xFFD2DBE6), Color(0xFF9AA8BA))
            },
            center = Offset(center.x - outerHubR * 0.25f, center.y - outerHubR * 0.25f),
            radius = outerHubR * 1.4f,
        ),
        radius = outerHubR,
        center = center,
    )
    drawCircle(
        color = colors.borderSubtle,
        radius = outerHubR,
        center = center,
        style = Stroke(width = dialRadius * 0.01f),
    )
    drawCircle(
        color = activeColor,
        radius = dialRadius * 0.032f,
        center = center,
    )
}

private fun DrawScope.drawPointerNeedle(
    center: Offset,
    dialRadius: Float,
    angleDeg: Float,
    activeColor: Color,
    colors: VeloxColors,
) {
    val startR = dialRadius * 0.13f
    val tipR = dialRadius * 0.84f

    rotate(degrees = angleDeg, pivot = center) {
        drawLine(
            color = activeColor.copy(alpha = 0.28f),
            start = Offset(center.x + startR, center.y),
            end = Offset(center.x + tipR, center.y),
            strokeWidth = dialRadius * 0.036f,
            cap = StrokeCap.Round,
        )
        drawLine(
            color = activeColor,
            start = Offset(center.x + startR, center.y),
            end = Offset(center.x + tipR, center.y),
            strokeWidth = dialRadius * 0.015f,
            cap = StrokeCap.Round,
        )
        drawCircle(
            color = if (colors.isDark) Color.White else activeColor,
            radius = dialRadius * 0.014f,
            center = Offset(center.x + tipR, center.y),
        )
    }

    // Minimalist precision pivot ring
    drawCircle(
        color = colors.bgSurface,
        radius = dialRadius * 0.068f,
        center = center,
    )
    drawCircle(
        color = activeColor,
        radius = dialRadius * 0.068f,
        center = center,
        style = Stroke(width = dialRadius * 0.016f),
    )
}

private fun DrawScope.drawOverspeedBadge(
    center: Offset,
    dialRadius: Float,
    colors: VeloxColors,
    pulse: Float,
    labelPaint: Paint,
) {
    val badgeW = dialRadius * 0.44f
    val badgeH = dialRadius * 0.115f
    val badgeY = center.y - dialRadius * 0.36f
    val topLeft = Offset(center.x - badgeW * 0.5f, badgeY - badgeH * 0.5f)

    drawRoundRect(
        color = colors.statusAlert.copy(alpha = 0.18f + 0.14f * pulse),
        topLeft = topLeft,
        size = Size(badgeW, badgeH),
        cornerRadius = CornerRadius(badgeH * 0.5f, badgeH * 0.5f),
    )
    drawRoundRect(
        color = colors.statusAlert.copy(alpha = 0.85f),
        topLeft = topLeft,
        size = Size(badgeW, badgeH),
        cornerRadius = CornerRadius(badgeH * 0.5f, badgeH * 0.5f),
        style = Stroke(width = dialRadius * 0.008f),
    )

    labelPaint.textSize = (dialRadius * 0.068f).coerceAtLeast(8f)
    labelPaint.color = colors.statusAlert.toArgb()
    val baseline = -(labelPaint.ascent() + labelPaint.descent()) * 0.5f
    drawContext.canvas.nativeCanvas.drawText("LIMIT", center.x, badgeY + baseline, labelPaint)
}

private fun DrawScope.drawSpeedAndUnitReadout(
    center: Offset,
    dialRadius: Float,
    speedInt: Int,
    unitLabel: String,
    hasCenterHub: Boolean,
    showOdometer: Boolean,
    isOverspeed: Boolean,
    colors: VeloxColors,
    speedPaint: Paint,
    unitPaint: Paint,
) {
    val speedColor = if (isOverspeed) colors.statusAlert else colors.textPrimary
    val unitColor = colors.textSecondary

    if (!hasCenterHub) {
        // Bold centered digital speed figure when GLOW_ARC frees the center
        val speedY = center.y - dialRadius * (if (showOdometer) 0.05f else 0.01f)
        speedPaint.textSize = (dialRadius * 0.44f).coerceAtLeast(18f)
        speedPaint.color = speedColor.toArgb()
        val speedBase = -(speedPaint.ascent() + speedPaint.descent()) * 0.5f
        drawContext.canvas.nativeCanvas.drawText(speedInt.toString(), center.x, speedY + speedBase, speedPaint)

        val unitY = speedY + dialRadius * 0.25f
        unitPaint.textSize = (dialRadius * 0.095f).coerceAtLeast(9f)
        unitPaint.color = unitColor.toArgb()
        val unitBase = -(unitPaint.ascent() + unitPaint.descent()) * 0.5f
        drawContext.canvas.nativeCanvas.drawText(unitLabel.uppercase(), center.x, unitY + unitBase, unitPaint)
    } else {
        // Crisp compact digital speed below the center needle hub, above the odometer drum
        val speedY = center.y + dialRadius * (if (showOdometer) 0.29f else 0.36f)
        speedPaint.textSize = (dialRadius * 0.215f).coerceAtLeast(14f)
        speedPaint.color = speedColor.toArgb()
        val speedBase = -(speedPaint.ascent() + speedPaint.descent()) * 0.5f
        drawContext.canvas.nativeCanvas.drawText(speedInt.toString(), center.x, speedY + speedBase, speedPaint)

        val unitY = speedY + dialRadius * 0.145f
        unitPaint.textSize = (dialRadius * 0.078f).coerceAtLeast(8f)
        unitPaint.color = unitColor.toArgb()
        val unitBase = -(unitPaint.ascent() + unitPaint.descent()) * 0.5f
        drawContext.canvas.nativeCanvas.drawText(unitLabel.uppercase(), center.x, unitY + unitBase, unitPaint)
    }
}

private class OdometerDrums(
    val digits: CharArray,
    val highlightLastAsTenths: Boolean,
)

private fun parseOdometerDrums(odometerText: String): OdometerDrums {
    val trimmed = odometerText.trim()
    val dotIdx = trimmed.indexOf('.')
    val result = CharArray(6) { '0' }
    return if (dotIdx >= 0) {
        val intDigits = trimmed.substring(0, dotIdx).filter { it.isDigit() }
        val tenthChar = trimmed.substring(dotIdx + 1).firstOrNull { it.isDigit() } ?: '0'
        val paddedInt = intDigits.takeLast(5).padStart(5, '0')
        for (i in 0 until 5) result[i] = paddedInt[i]
        result[5] = tenthChar
        OdometerDrums(digits = result, highlightLastAsTenths = true)
    } else {
        val digitsOnly = trimmed.filter { it.isDigit() }.takeLast(6).padStart(6, '0')
        for (i in 0 until 6) result[i] = digitsOnly[i]
        OdometerDrums(digits = result, highlightLastAsTenths = false)
    }
}

private fun DrawScope.drawOdometerDrum(
    center: Offset,
    dialRadius: Float,
    drums: OdometerDrums,
    distanceUnitLabel: String,
    colors: VeloxColors,
    digitPaint: Paint,
    unitPaint: Paint,
) {
    val drumCount = 6
    val cellW = dialRadius * 0.092f
    val cellH = dialRadius * 0.132f
    val cellGap = dialRadius * 0.012f
    val drumTotalW = drumCount * cellW + (drumCount - 1) * cellGap

    val unitStr = distanceUnitLabel.uppercase()
    unitPaint.textSize = (dialRadius * 0.068f).coerceAtLeast(8f)
    val unitWidth = unitPaint.measureText(unitStr)
    val unitGap = dialRadius * 0.032f

    val housingPadX = dialRadius * 0.035f
    val housingPadY = dialRadius * 0.022f
    val totalContentW = drumTotalW + unitGap + unitWidth
    val startX = center.x - totalContentW * 0.5f
    val centerY = center.y + dialRadius * 0.655f
    val topY = centerY - cellH * 0.5f

    // Recessed mechanical drum housing
    drawRoundRect(
        color = if (colors.isDark) Color(0xFF0A0D12) else Color(0xFFE3E9F2),
        topLeft = Offset(startX - housingPadX, topY - housingPadY),
        size = Size(totalContentW + housingPadX * 2f, cellH + housingPadY * 2f),
        cornerRadius = CornerRadius(dialRadius * 0.028f, dialRadius * 0.028f),
    )
    drawRoundRect(
        color = colors.borderSubtle.copy(alpha = 0.8f),
        topLeft = Offset(startX - housingPadX, topY - housingPadY),
        size = Size(totalContentW + housingPadX * 2f, cellH + housingPadY * 2f),
        cornerRadius = CornerRadius(dialRadius * 0.028f, dialRadius * 0.028f),
        style = Stroke(width = dialRadius * 0.007f),
    )

    digitPaint.textSize = (cellH * 0.72f).coerceAtLeast(9f)
    val digitBaseline = -(digitPaint.ascent() + digitPaint.descent()) * 0.5f

    for (i in 0 until drumCount) {
        val x = startX + i * (cellW + cellGap)
        val isTenthCell = drums.highlightLastAsTenths && i == drumCount - 1

        val cellBrush = if (isTenthCell) {
            if (colors.isDark) {
                Brush.verticalGradient(
                    colors = listOf(Color(0xFF1F2735), Color(0xFF333F54), Color(0xFF1A212D)),
                    startY = topY,
                    endY = topY + cellH,
                )
            } else {
                Brush.verticalGradient(
                    colors = listOf(Color(0xFFCBD5E1), Color(0xFFE2E8F0), Color(0xFFCBD5E1)),
                    startY = topY,
                    endY = topY + cellH,
                )
            }
        } else {
            if (colors.isDark) {
                Brush.verticalGradient(
                    colors = listOf(Color(0xFF020305), Color(0xFF141923), Color(0xFF020305)),
                    startY = topY,
                    endY = topY + cellH,
                )
            } else {
                Brush.verticalGradient(
                    colors = listOf(Color(0xFF1E293B), Color(0xFF334155), Color(0xFF1E293B)),
                    startY = topY,
                    endY = topY + cellH,
                )
            }
        }

        drawRoundRect(
            brush = cellBrush,
            topLeft = Offset(x, topY),
            size = Size(cellW, cellH),
            cornerRadius = CornerRadius(dialRadius * 0.014f, dialRadius * 0.014f),
        )

        digitPaint.color = when {
            isTenthCell && colors.isDark -> colors.accent.toArgb()
            isTenthCell -> colors.textPrimary.toArgb()
            else -> Color(0xFFF8FAFC).toArgb()
        }
        drawContext.canvas.nativeCanvas.drawText(
            drums.digits[i].toString(),
            x + cellW * 0.5f,
            centerY + digitBaseline,
            digitPaint,
        )
    }

    unitPaint.color = colors.textSecondary.toArgb()
    val unitBaseline = -(unitPaint.ascent() + unitPaint.descent()) * 0.5f
    drawContext.canvas.nativeCanvas.drawText(
        unitStr,
        startX + drumTotalW + unitGap,
        centerY + unitBaseline,
        unitPaint,
    )
}

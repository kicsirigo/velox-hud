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
import androidx.compose.runtime.MutableIntState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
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
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.hypot

private const val G_MAX_SCALE = 1.5f
private const val G_CLAMP_VISUAL = 1.58f
private const val G_TRAIL_CAPACITY = 18
private const val G_TRAIL_SAMPLE_INTERVAL_NS = 30_000_000L
private const val G_RESPONSE_RATE = 18f

private class GForceTrailBuffer(val capacity: Int = G_TRAIL_CAPACITY) {
    val lat = FloatArray(capacity)
    val lon = FloatArray(capacity)
    var head = 0
    var count = 0

    fun push(latG: Float, lonG: Float) {
        lat[head] = latG
        lon[head] = lonG
        head = (head + 1) % capacity
        if (count < capacity) count++
    }
}

@Composable
fun GForceMeterCanvas(
    longitudinalG: Float,
    lateralG: Float,
    totalG: Float,
    peakG: Float,
    onResetPeak: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current

    val latestLat by rememberUpdatedState(lateralG)
    val latestLon by rememberUpdatedState(longitudinalG)

    val smoothLatState = remember { mutableFloatStateOf(lateralG) }
    val smoothLonState = remember { mutableFloatStateOf(longitudinalG) }
    val trailBuffer = remember { GForceTrailBuffer(G_TRAIL_CAPACITY) }
    val trailVersionState = remember { mutableIntStateOf(0) }

    LaunchedEffect(Unit) {
        var lastNanos = 0L
        var lastTrailSampleNanos = 0L
        while (true) {
            withFrameNanos { frameNanos ->
                if (lastNanos != 0L) {
                    val dtSec = ((frameNanos - lastNanos) / 1_000_000_000f).coerceIn(0f, 0.1f)
                    val alpha = 1f - exp(-G_RESPONSE_RATE * dtSec)

                    val curLat = smoothLatState.floatValue
                    val tgtLat = latestLat
                    val dLat = tgtLat - curLat
                    val nextLat = if (abs(dLat) < 0.002f) tgtLat else curLat + dLat * alpha
                    if (nextLat != curLat) smoothLatState.floatValue = nextLat

                    val curLon = smoothLonState.floatValue
                    val tgtLon = latestLon
                    val dLon = tgtLon - curLon
                    val nextLon = if (abs(dLon) < 0.002f) tgtLon else curLon + dLon * alpha
                    if (nextLon != curLon) smoothLonState.floatValue = nextLon

                    if (frameNanos - lastTrailSampleNanos >= G_TRAIL_SAMPLE_INTERVAL_NS) {
                        trailBuffer.push(nextLat, nextLon)
                        trailVersionState.intValue = trailVersionState.intValue + 1
                        lastTrailSampleNanos = frameNanos
                    }
                } else {
                    trailBuffer.push(smoothLatState.floatValue, smoothLonState.floatValue)
                    lastTrailSampleNanos = frameNanos
                }
                lastNanos = frameNanos
            }
        }
    }

    val axisLabelPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            letterSpacing = 0.10f
        }
    }
    val ringLabelPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            fontFeatureSettings = "tnum"
        }
    }
    val dashedStrokeEffect = remember {
        PathEffect.dashPathEffect(floatArrayOf(8f, 8f), 0f)
    }

    val totalText = remember(totalG) { String.format(Locale.US, "%.2f", totalG.coerceAtLeast(0f)) }
    val peakText = remember(peakG) { String.format(Locale.US, "%.2f", peakG.coerceAtLeast(0f)) }

    val semanticSummary = "G-Force total $totalText G, peak $peakText G"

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
                    GForceRadarCanvas(
                        smoothLatState = smoothLatState,
                        smoothLonState = smoothLonState,
                        trailBuffer = trailBuffer,
                        trailVersionState = trailVersionState,
                        axisLabelPaint = axisLabelPaint,
                        ringLabelPaint = ringLabelPaint,
                        dashedStrokeEffect = dashedStrokeEffect,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                Column(
                    modifier = Modifier.padding(end = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    horizontalAlignment = Alignment.End,
                ) {
                    GForceMetricBlock(
                        label = "TOTAL",
                        value = "${totalText}G",
                        valueColor = gSeverityColor(totalG, colors.accent, colors.statusWarn, colors.statusAlert),
                        alignEnd = true,
                    )
                    GForceMetricBlock(
                        label = "PEAK",
                        value = "${peakText}G",
                        valueColor = gSeverityColor(peakG, colors.textPrimary, colors.statusWarn, colors.statusAlert),
                        alignEnd = true,
                    )
                    ResetPeakButton(onResetPeak = onResetPeak)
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
                    GForceRadarCanvas(
                        smoothLatState = smoothLatState,
                        smoothLonState = smoothLonState,
                        trailBuffer = trailBuffer,
                        trailVersionState = trailVersionState,
                        axisLabelPaint = axisLabelPaint,
                        ringLabelPaint = ringLabelPaint,
                        dashedStrokeEffect = dashedStrokeEffect,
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
                    GForceMetricBlock(
                        label = "TOTAL",
                        value = "${totalText}G",
                        valueColor = gSeverityColor(totalG, colors.accent, colors.statusWarn, colors.statusAlert),
                        alignEnd = false,
                    )
                    GForceMetricBlock(
                        label = "PEAK",
                        value = "${peakText}G",
                        valueColor = gSeverityColor(peakG, colors.textPrimary, colors.statusWarn, colors.statusAlert),
                        alignEnd = false,
                    )
                    ResetPeakButton(onResetPeak = onResetPeak)
                }
            }
        }
    }
}

@Composable
private fun GForceRadarCanvas(
    smoothLatState: MutableFloatState,
    smoothLonState: MutableFloatState,
    trailBuffer: GForceTrailBuffer,
    trailVersionState: MutableIntState,
    axisLabelPaint: Paint,
    ringLabelPaint: Paint,
    dashedStrokeEffect: PathEffect,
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
                // Read snapshot states inside DrawScope so only the GPU draw phase invalidates at 60-120 Hz
                val latG = smoothLatState.floatValue
                val lonG = smoothLonState.floatValue
                @Suppress("UNUSED_VARIABLE")
                val trailTick = trailVersionState.intValue

                val halfDim = size.minDimension * 0.5f
                if (halfDim <= 8f) return@Canvas
                val center = Offset(size.width * 0.5f, size.height * 0.5f)
                val plotRadius = halfDim * 0.80f

                // Recessed circular radar bed
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = if (colors.isDark) {
                            listOf(Color(0xFF0E131B), Color(0xFF05070B), Color(0xFF000000))
                        } else {
                            listOf(Color(0xFFFFFFFF), Color(0xFFF3F6FA), Color(0xFFE7ECF3))
                        },
                        center = center,
                        radius = plotRadius,
                    ),
                    radius = plotRadius,
                    center = center,
                )

                // Concentric 0.5G, 1.0G, 1.5G rings
                val ringScales = floatArrayOf(0.5f, 1.0f, 1.5f)
                ringScales.forEachIndexed { idx, gVal ->
                    val r = plotRadius * (gVal / G_MAX_SCALE)
                    val isOuter = idx == ringScales.lastIndex
                    drawCircle(
                        color = if (isOuter) {
                            colors.borderSubtle
                        } else {
                            colors.borderSubtle.copy(alpha = 0.65f)
                        },
                        radius = r,
                        center = center,
                        style = Stroke(
                            width = if (isOuter) halfDim * 0.015f else halfDim * 0.009f,
                            pathEffect = if (isOuter) null else dashedStrokeEffect,
                        ),
                    )
                }

                // Precision X / Y crosshair axes
                drawLine(
                    color = colors.borderSubtle.copy(alpha = 0.6f),
                    start = Offset(center.x - plotRadius, center.y),
                    end = Offset(center.x + plotRadius, center.y),
                    strokeWidth = halfDim * 0.009f,
                )
                drawLine(
                    color = colors.borderSubtle.copy(alpha = 0.6f),
                    start = Offset(center.x, center.y - plotRadius),
                    end = Offset(center.x, center.y + plotRadius),
                    strokeWidth = halfDim * 0.009f,
                )

                // Ring scale labels along 45° top-right diagonal (zero collision with cardinal axes)
                ringLabelPaint.textSize = (halfDim * 0.078f).coerceAtLeast(8f)
                ringLabelPaint.color = colors.textSecondary.copy(alpha = 0.8f).toArgb()
                val ringBase = -(ringLabelPaint.ascent() + ringLabelPaint.descent()) * 0.5f
                val diagFactor = 0.7071f
                listOf(0.5f to "0.5G", 1.0f to "1.0G", 1.5f to "1.5G").forEach { (gVal, label) ->
                    val r = plotRadius * (gVal / G_MAX_SCALE)
                    val lx = center.x + r * diagFactor
                    val ly = center.y - r * diagFactor + ringBase
                    drawContext.canvas.nativeCanvas.drawText(label, lx, ly, ringLabelPaint)
                }

                // Directional labels (ACCEL / BRAKE / L / R)
                axisLabelPaint.textSize = (halfDim * 0.088f).coerceAtLeast(9f)
                axisLabelPaint.color = colors.textSecondary.toArgb()
                val axisBase = -(axisLabelPaint.ascent() + axisLabelPaint.descent()) * 0.5f
                val labelMargin = halfDim * 0.905f

                drawContext.canvas.nativeCanvas.drawText("ACCEL", center.x, center.y - labelMargin + axisBase, axisLabelPaint)
                drawContext.canvas.nativeCanvas.drawText("BRAKE", center.x, center.y + labelMargin + axisBase, axisLabelPaint)
                drawContext.canvas.nativeCanvas.drawText("L", center.x - labelMargin, center.y + axisBase, axisLabelPaint)
                drawContext.canvas.nativeCanvas.drawText("R", center.x + labelMargin, center.y + axisBase, axisLabelPaint)

                // Helper to map (latG, lonG) -> clamped canvas offset
                fun mapGToOffset(latVal: Float, lonVal: Float): Offset {
                    val mag = hypot(latVal, lonVal)
                    val scale = if (mag > G_CLAMP_VISUAL && mag > 0f) G_CLAMP_VISUAL / mag else 1f
                    val x = center.x + ((latVal * scale) / G_MAX_SCALE) * plotRadius
                    val y = center.y - ((lonVal * scale) / G_MAX_SCALE) * plotRadius
                    return Offset(x, y)
                }

                val liveMag = hypot(latG, lonG)
                val ballColor = gSeverityColor(liveMag, colors.accent, colors.statusWarn, colors.statusAlert)

                // Fading 18-point motion trail ring buffer
                val count = trailBuffer.count
                if (count > 1) {
                    val startIdx = (trailBuffer.head - count + trailBuffer.capacity) % trailBuffer.capacity
                    var prevPt: Offset? = null
                    for (i in 0 until count) {
                        val idx = (startIdx + i) % trailBuffer.capacity
                        val progress = (i + 1).toFloat() / count.toFloat()
                        val pt = mapGToOffset(trailBuffer.lat[idx], trailBuffer.lon[idx])
                        prevPt?.let { prev ->
                            drawLine(
                                color = ballColor.copy(alpha = 0.05f + 0.42f * progress * progress),
                                start = prev,
                                end = pt,
                                strokeWidth = halfDim * (0.012f + 0.022f * progress),
                                cap = StrokeCap.Round,
                            )
                        }
                        drawCircle(
                            color = ballColor.copy(alpha = 0.06f + 0.48f * progress * progress),
                            radius = halfDim * (0.012f + 0.024f * progress),
                            center = pt,
                        )
                        prevPt = pt
                    }
                }

                // Vector stem from center to G-ball
                val ballPos = mapGToOffset(latG, lonG)
                drawLine(
                    color = ballColor.copy(alpha = 0.45f),
                    start = center,
                    end = ballPos,
                    strokeWidth = halfDim * 0.014f,
                    cap = StrokeCap.Round,
                )

                // Center origin dot
                drawCircle(
                    color = colors.textSecondary.copy(alpha = 0.55f),
                    radius = halfDim * 0.022f,
                    center = center,
                )

                // Glowing G-ball indicator
                drawCircle(
                    color = ballColor.copy(alpha = if (colors.isDark) 0.28f else 0.18f),
                    radius = halfDim * 0.115f,
                    center = ballPos,
                )
                drawCircle(
                    color = ballColor,
                    radius = halfDim * 0.064f,
                    center = ballPos,
                )
                drawCircle(
                    color = Color.White,
                    radius = halfDim * 0.024f,
                    center = ballPos,
                )
            }
        }
    }
}

private fun gSeverityColor(
    gForce: Float,
    normal: Color,
    warn: Color,
    alert: Color,
): Color = when {
    gForce >= 1.15f -> alert
    gForce >= 0.75f -> warn
    else -> normal
}

@Composable
private fun GForceMetricBlock(
    label: String,
    value: String,
    valueColor: Color,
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
                color = valueColor,
            ),
            maxLines = 1,
        )
    }
}

@Composable
private fun ResetPeakButton(onResetPeak: () -> Unit) {
    val colors = LocalVeloxColors.current
    Box(
        modifier = Modifier
            .sizeIn(minWidth = 44.dp, minHeight = 44.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(colors.bgElevated)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(10.dp))
            .clickable(
                role = Role.Button,
                onClickLabel = "Reset peak G-force",
                onClick = onResetPeak,
            )
            .padding(horizontal = 12.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = "RESET PEAK",
            style = TextStyle(
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
                fontSize = 11.sp,
                letterSpacing = 0.8.sp,
                color = colors.textPrimary,
            ),
            maxLines = 1,
        )
    }
}

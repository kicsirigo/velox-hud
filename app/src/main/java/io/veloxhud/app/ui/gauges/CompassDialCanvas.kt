package io.veloxhud.app.ui.gauges

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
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
import io.veloxhud.app.core.geo.GeoMath
import io.veloxhud.app.core.model.CardinalSize
import io.veloxhud.app.ui.theme.LocalVeloxColors
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.roundToInt
import kotlin.math.sin

private const val COMPASS_RESPONSE_RATE = 16f

@Composable
fun CompassDialCanvas(
    headingDeg: Float,
    cumulativeHeadingDeg: Float,
    cardinalSize: CardinalSize,
    onCycleSize: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current
    val density = LocalDensity.current

    val latestCumulative by rememberUpdatedState(cumulativeHeadingDeg)
    val animatedCumulativeState = remember { mutableFloatStateOf(cumulativeHeadingDeg) }

    LaunchedEffect(Unit) {
        var lastNanos = 0L
        while (true) {
            withFrameNanos { frameNanos ->
                if (lastNanos != 0L) {
                    val dtSec = ((frameNanos - lastNanos) / 1_000_000_000f).coerceIn(0f, 0.1f)
                    val alpha = 1f - exp(-COMPASS_RESPONSE_RATE * dtSec)
                    val current = animatedCumulativeState.floatValue
                    val target = latestCumulative
                    val diff = target - current
                    if (abs(diff) < 0.01f) {
                        if (current != target) animatedCumulativeState.floatValue = target
                    } else {
                        animatedCumulativeState.floatValue = current + diff * alpha
                    }
                }
                lastNanos = frameNanos
            }
        }
    }

    val normalizedHeading = ((headingDeg % 360f) + 360f) % 360f
    val displayDegInt = normalizedHeading.roundToInt() % 360
    val headingText = remember(displayDegInt) {
        "${displayDegInt.toString().padStart(3, '0')}°"
    }
    val cardinalText = remember(normalizedHeading) {
        GeoMath.bearingToCardinal(normalizedHeading, 16)
    }

    val cardinalPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
    }
    val degreePaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            fontFeatureSettings = "tnum"
        }
    }
    val lubberPath = remember { Path() }
    val northMarkerPath = remember { Path() }

    BoxWithConstraints(
        modifier = modifier.semantics {
            contentDescription = "Compass heading $headingText $cardinalText True North"
        },
        contentAlignment = Alignment.Center,
    ) {
        val dialSize = when {
            maxWidth != Dp.Infinity && maxHeight != Dp.Infinity -> min(maxWidth, maxHeight)
            maxWidth != Dp.Infinity -> maxWidth
            maxHeight != Dp.Infinity -> maxHeight
            else -> 240.dp
        }
        val dialDp = dialSize.value

        val cardinalSp = (
            when (cardinalSize) {
                CardinalSize.SM -> (dialDp * 0.105f).coerceIn(14f, 34f)
                CardinalSize.MD -> (dialDp * 0.155f).coerceIn(18f, 48f)
                CardinalSize.LG -> (dialDp * 0.215f).coerceIn(24f, 66f)
            } / density.fontScale
            ).sp

        val headingSp = ((dialDp * 0.115f).coerceIn(14f, 36f) / density.fontScale).sp
        val subtitleSp = ((dialDp * 0.044f).coerceIn(8f, 13f) / density.fontScale).sp

        Box(
            modifier = Modifier.size(dialSize),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val smoothCumulative = animatedCumulativeState.floatValue
                val radius = size.minDimension * 0.5f
                if (radius <= 8f) return@Canvas
                val center = Offset(size.width * 0.5f, size.height * 0.5f)
                val outerR = radius * 0.94f

                // Dial surface & precision bezel
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = if (colors.isDark) {
                            listOf(Color(0xFF0E121A), Color(0xFF05070B), Color(0xFF000000))
                        } else {
                            listOf(Color(0xFFFFFFFF), Color(0xFFF6F8FB), Color(0xFFE9EEF5))
                        },
                        center = center,
                        radius = outerR,
                    ),
                    radius = outerR,
                    center = center,
                )
                drawCircle(
                    color = colors.borderSubtle,
                    radius = outerR,
                    center = center,
                    style = Stroke(width = radius * 0.015f),
                )

                // Subtle static inner reticle ring
                drawCircle(
                    color = colors.borderSubtle.copy(alpha = 0.35f),
                    radius = outerR * 0.56f,
                    center = center,
                    style = Stroke(width = radius * 0.008f),
                )

                // Rotating compass degree ring (-smoothCumulative so active heading sits at 12 o'clock)
                val tickOuterR = outerR * 0.91f
                rotate(degrees = -smoothCumulative, pivot = center) {
                    for (deg in 0 until 360 step 5) {
                        val isMajor = deg % 30 == 0
                        val isMedium = !isMajor && deg % 15 == 0
                        val isNorth = deg == 0
                        val isCardinal = deg % 90 == 0

                        val rad = (deg - 90.0) * (PI / 180.0)
                        val cosA = cos(rad).toFloat()
                        val sinA = sin(rad).toFloat()

                        val tickLen = when {
                            isCardinal -> outerR * 0.115f
                            isMajor -> outerR * 0.088f
                            isMedium -> outerR * 0.058f
                            else -> outerR * 0.032f
                        }
                        val tickStroke = when {
                            isNorth -> radius * 0.024f
                            isCardinal -> radius * 0.020f
                            isMajor -> radius * 0.015f
                            isMedium -> radius * 0.010f
                            else -> radius * 0.006f
                        }
                        val tickColor = when {
                            isNorth -> colors.statusAlert
                            isCardinal -> colors.textPrimary
                            isMajor -> colors.textPrimary.copy(alpha = 0.85f)
                            isMedium -> colors.textSecondary
                            else -> colors.textSecondary.copy(alpha = 0.48f)
                        }

                        drawLine(
                            color = tickColor,
                            start = Offset(
                                center.x + (tickOuterR - tickLen) * cosA,
                                center.y + (tickOuterR - tickLen) * sinA,
                            ),
                            end = Offset(
                                center.x + tickOuterR * cosA,
                                center.y + tickOuterR * sinA,
                            ),
                            strokeWidth = tickStroke,
                            cap = StrokeCap.Round,
                        )
                    }

                    // Red North indicator chevron at 0° on the rotating rose
                    val nTipY = center.y - outerR * 0.945f
                    val nBaseY = center.y - outerR * 0.865f
                    val nHalfW = outerR * 0.042f
                    northMarkerPath.reset()
                    northMarkerPath.moveTo(center.x, nTipY)
                    northMarkerPath.lineTo(center.x - nHalfW, nBaseY)
                    northMarkerPath.lineTo(center.x + nHalfW, nBaseY)
                    northMarkerPath.close()
                    drawPath(path = northMarkerPath, color = colors.statusAlert)
                }

                // Upright rotating cardinal & 30° numeric markers for crisp legibility at any heading
                val labelR = outerR * 0.705f
                cardinalPaint.textSize = (outerR * 0.145f).coerceAtLeast(11f)
                val cardinalBaseline = -(cardinalPaint.ascent() + cardinalPaint.descent()) * 0.5f

                degreePaint.textSize = (outerR * 0.082f).coerceAtLeast(8f)
                val degreeBaseline = -(degreePaint.ascent() + degreePaint.descent()) * 0.5f

                for (deg in 0 until 360 step 30) {
                    val screenRad = (deg - smoothCumulative - 90.0) * (PI / 180.0)
                    val lx = center.x + labelR * cos(screenRad).toFloat()
                    val ly = center.y + labelR * sin(screenRad).toFloat()

                    when (deg) {
                        0 -> {
                            cardinalPaint.color = colors.statusAlert.toArgb()
                            drawContext.canvas.nativeCanvas.drawText("N", lx, ly + cardinalBaseline, cardinalPaint)
                        }

                        90 -> {
                            cardinalPaint.color = colors.textPrimary.toArgb()
                            drawContext.canvas.nativeCanvas.drawText("E", lx, ly + cardinalBaseline, cardinalPaint)
                        }

                        180 -> {
                            cardinalPaint.color = colors.textPrimary.toArgb()
                            drawContext.canvas.nativeCanvas.drawText("S", lx, ly + cardinalBaseline, cardinalPaint)
                        }

                        270 -> {
                            cardinalPaint.color = colors.textPrimary.toArgb()
                            drawContext.canvas.nativeCanvas.drawText("W", lx, ly + cardinalBaseline, cardinalPaint)
                        }

                        else -> {
                            degreePaint.color = colors.textSecondary.toArgb()
                            drawContext.canvas.nativeCanvas.drawText(
                                deg.toString(),
                                lx,
                                ly + degreeBaseline,
                                degreePaint,
                            )
                        }
                    }
                }

                // Fixed top accent lubber triangle at 12 o'clock
                val lubberTopY = center.y - outerR * 1.035f
                val lubberTipY = center.y - outerR * 0.905f
                val lubberHalfW = outerR * 0.068f
                lubberPath.reset()
                lubberPath.moveTo(center.x, lubberTipY)
                lubberPath.lineTo(center.x - lubberHalfW, lubberTopY)
                lubberPath.lineTo(center.x + lubberHalfW, lubberTopY)
                lubberPath.close()
                drawPath(path = lubberPath, color = colors.accent)

                // Subtle 12 o'clock alignment hairline
                drawLine(
                    color = colors.accent.copy(alpha = 0.65f),
                    start = Offset(center.x, center.y - outerR * 0.90f),
                    end = Offset(center.x, center.y - outerR * 0.56f),
                    strokeWidth = radius * 0.010f,
                    cap = StrokeCap.Round,
                )
            }

            // Center live heading + 16-point cardinal readout (tap to cycle SM / MD / LG)
            Column(
                modifier = Modifier
                    .clip(RoundedCornerShape(14.dp))
                    .clickable(
                        role = Role.Button,
                        onClickLabel = "Cycle cardinal label size",
                        onClick = onCycleSize,
                    )
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = headingText,
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        fontSize = headingSp,
                        lineHeight = headingSp,
                        fontFeatureSettings = "tnum",
                        color = colors.textPrimary,
                    ),
                    maxLines = 1,
                    softWrap = false,
                )
                Text(
                    text = cardinalText,
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Black,
                        fontSize = cardinalSp,
                        lineHeight = cardinalSp,
                        letterSpacing = 1.sp,
                        color = colors.accent,
                    ),
                    maxLines = 1,
                    softWrap = false,
                )
                Text(
                    text = "TRUE NORTH",
                    style = TextStyle(
                        fontFamily = FontFamily.SansSerif,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = subtitleSp,
                        letterSpacing = 1.1.sp,
                        color = colors.textSecondary,
                    ),
                    maxLines = 1,
                    softWrap = false,
                )
            }

            // Dedicated 1-tap size toggle badge (SM / MD / LG) with >= 44dp touch target
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .sizeIn(minWidth = 44.dp, minHeight = 44.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(
                        role = Role.Button,
                        onClickLabel = "Cycle cardinal size",
                        onClick = onCycleSize,
                    ),
                contentAlignment = Alignment.TopEnd,
            ) {
                Box(
                    modifier = Modifier
                        .padding(2.dp)
                        .clip(RoundedCornerShape(7.dp))
                        .background(colors.bgElevated.copy(alpha = 0.92f))
                        .border(1.dp, colors.borderSubtle, RoundedCornerShape(7.dp))
                        .padding(horizontal = 7.dp, vertical = 3.dp),
                ) {
                    Text(
                        text = cardinalSize.name,
                        style = TextStyle(
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold,
                            fontSize = 10.sp,
                            letterSpacing = 0.8.sp,
                            color = colors.textSecondary,
                        ),
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

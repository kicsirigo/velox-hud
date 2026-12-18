package io.veloxhud.app.ui.gauges

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.veloxhud.app.ui.theme.LocalVeloxColors
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.roundToInt

private const val DIGITAL_REDLINE_FRACTION = 0.82f
private const val DIGITAL_BAR_SEGMENTS = 30
private const val DIGITAL_BAR_RESPONSE_RATE = 14f

@Composable
fun DigitalSpeedCluster(
    speedValue: Float,
    maxSpeedScale: Int,
    unitLabel: String,
    isOverspeed: Boolean,
    showOdometer: Boolean,
    odometerText: String,
    distanceUnitLabel: String,
    modifier: Modifier = Modifier,
) {
    val colors = LocalVeloxColors.current
    val safeMaxScale = maxSpeedScale.coerceAtLeast(20)
    val clampedSpeed = speedValue.coerceAtLeast(0f)

    val latestSpeed by rememberUpdatedState(clampedSpeed)
    val animatedSpeedState = remember { mutableFloatStateOf(clampedSpeed) }

    LaunchedEffect(Unit) {
        var lastNanos = 0L
        while (true) {
            withFrameNanos { frameNanos ->
                if (lastNanos != 0L) {
                    val dtSec = ((frameNanos - lastNanos) / 1_000_000_000f).coerceIn(0f, 0.1f)
                    val alpha = 1f - exp(-DIGITAL_BAR_RESPONSE_RATE * dtSec)
                    val current = animatedSpeedState.floatValue
                    val target = latestSpeed
                    val diff = target - current
                    if (abs(diff) < 0.01f) {
                        if (current != target) animatedSpeedState.floatValue = target
                    } else {
                        animatedSpeedState.floatValue = current + diff * alpha
                    }
                }
                lastNanos = frameNanos
            }
        }
    }

    val density = LocalDensity.current
    val displayInt = clampedSpeed.roundToInt()
    val odoChars = remember(odometerText) { formatSixDigitOdometerChars(odometerText) }

    BoxWithConstraints(
        modifier = modifier.semantics {
            contentDescription = "$displayInt $unitLabel"
        },
        contentAlignment = Alignment.Center,
    ) {
        val availW = if (maxWidth != Dp.Infinity) maxWidth.value else 360f
        val availH = if (maxHeight != Dp.Infinity) maxHeight.value else 260f
        val compactHeight = availH < 210f

        val rawDigitDp = min(
            availW * 0.34f,
            availH * when {
                compactHeight -> 0.42f
                showOdometer -> 0.46f
                else -> 0.56f
            },
        ).coerceIn(44f, 164f)
        val digitSp = (rawDigitDp / density.fontScale).sp
        val barHeight = if (compactHeight) 14.dp else 20.dp
        val verticalGap = if (compactHeight) 6.dp else 14.dp

        Column(
            modifier = Modifier
                .widthIn(max = 540.dp)
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            // Speed number + crisp unit pill
            Row(
                verticalAlignment = Alignment.Bottom,
                horizontalArrangement = Arrangement.Center,
            ) {
                Text(
                    text = displayInt.toString(),
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Black,
                        fontSize = digitSp,
                        lineHeight = digitSp,
                        letterSpacing = (-2).sp,
                        fontFeatureSettings = "tnum",
                        color = if (isOverspeed) colors.statusAlert else colors.textPrimary,
                    ),
                    maxLines = 1,
                    softWrap = false,
                )

                Column(
                    modifier = Modifier.padding(start = 10.dp, bottom = if (compactHeight) 6.dp else 14.dp),
                    horizontalAlignment = Alignment.Start,
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    if (isOverspeed) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .background(colors.statusAlert.copy(alpha = 0.2f))
                                .border(1.dp, colors.statusAlert, RoundedCornerShape(6.dp))
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                        ) {
                            Text(
                                text = "LIMIT",
                                style = TextStyle(
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 10.sp,
                                    letterSpacing = 1.sp,
                                    color = colors.statusAlert,
                                ),
                                maxLines = 1,
                            )
                        }
                    }

                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(
                                if (isOverspeed) colors.statusAlert.copy(alpha = 0.14f) else colors.bgElevated,
                            )
                            .border(
                                width = 1.dp,
                                color = if (isOverspeed) colors.statusAlert else colors.borderSubtle,
                                shape = RoundedCornerShape(8.dp),
                            )
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    ) {
                        Text(
                            text = unitLabel.uppercase(),
                            style = TextStyle(
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                fontSize = if (compactHeight) 11.sp else 13.sp,
                                letterSpacing = 1.2.sp,
                                color = if (isOverspeed) colors.statusAlert else colors.accent,
                            ),
                            maxLines = 1,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(verticalGap))

            // Horizontal segmented + glow speed bar with redline cap
            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(barHeight),
            ) {
                val smoothFraction = (animatedSpeedState.floatValue / safeMaxScale.toFloat()).coerceIn(0f, 1f)
                val gapPx = (size.width * 0.008f).coerceIn(2f, 5f)
                val segW = (size.width - gapPx * (DIGITAL_BAR_SEGMENTS - 1)) / DIGITAL_BAR_SEGMENTS
                val segH = size.height
                val corner = CornerRadius(segW * 0.28f, segW * 0.28f)

                val litExact = smoothFraction * DIGITAL_BAR_SEGMENTS
                val inRedline = smoothFraction >= DIGITAL_REDLINE_FRACTION
                val baseActiveColor = if (isOverspeed || inRedline) colors.statusAlert else colors.accent

                // Soft underglow behind active span in dark mode
                if (colors.isDark && smoothFraction > 0.01f) {
                    val glowWidth = size.width * smoothFraction
                    drawRoundRect(
                        brush = Brush.horizontalGradient(
                            colors = listOf(
                                baseActiveColor.copy(alpha = 0.08f),
                                baseActiveColor.copy(alpha = 0.28f),
                            ),
                            startX = 0f,
                            endX = glowWidth,
                        ),
                        topLeft = Offset(0f, -segH * 0.15f),
                        size = Size(glowWidth, segH * 1.3f),
                        cornerRadius = CornerRadius(segH * 0.4f, segH * 0.4f),
                    )
                }

                for (i in 0 until DIGITAL_BAR_SEGMENTS) {
                    val x = i * (segW + gapPx)
                    val segEndFraction = (i + 1) / DIGITAL_BAR_SEGMENTS.toFloat()
                    val isRedlineSeg = segEndFraction > DIGITAL_REDLINE_FRACTION
                    val fillAmount = (litExact - i).coerceIn(0f, 1f)

                    val trackColor = when {
                        isRedlineSeg -> colors.statusAlert.copy(alpha = if (colors.isDark) 0.22f else 0.18f)
                        else -> colors.borderSubtle.copy(alpha = if (colors.isDark) 0.45f else 0.65f)
                    }

                    // Segment backing
                    drawRoundRect(
                        color = trackColor,
                        topLeft = Offset(x, 0f),
                        size = Size(segW, segH),
                        cornerRadius = corner,
                    )

                    if (fillAmount > 0.01f) {
                        val segColor = if (isRedlineSeg || isOverspeed) colors.statusAlert else colors.accent
                        drawRoundRect(
                            color = segColor.copy(alpha = 0.35f + 0.65f * fillAmount),
                            topLeft = Offset(x, 0f),
                            size = Size(segW, segH),
                            cornerRadius = corner,
                        )
                    }
                }
            }

            // Scale reference labels (0 / mid / max)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                ScaleTickText("0", colors.textSecondary)
                ScaleTickText((safeMaxScale / 2).toString(), colors.textSecondary)
                ScaleTickText(safeMaxScale.toString(), colors.statusAlert)
            }

            if (showOdometer) {
                Spacer(modifier = Modifier.height(if (compactHeight) 6.dp else 12.dp))
                DigitalOdometerRow(
                    digits = odoChars.first,
                    highlightTenths = odoChars.second,
                    distanceUnitLabel = distanceUnitLabel,
                    compact = compactHeight,
                )
            }
        }
    }
}

@Composable
private fun ScaleTickText(text: String, color: Color) {
    Text(
        text = text,
        style = TextStyle(
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.SemiBold,
            fontSize = 10.sp,
            fontFeatureSettings = "tnum",
            color = color,
        ),
        maxLines = 1,
    )
}

@Composable
private fun DigitalOdometerRow(
    digits: CharArray,
    highlightTenths: Boolean,
    distanceUnitLabel: String,
    compact: Boolean,
) {
    val colors = LocalVeloxColors.current
    val cellTextSize = if (compact) 12.sp else 14.sp

    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(if (colors.isDark) Color(0xFF0A0D12) else colors.bgElevated)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(8.dp))
            .padding(horizontal = 8.dp, vertical = if (compact) 4.dp else 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Text(
            text = "ODO",
            style = TextStyle(
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.Bold,
                fontSize = 9.sp,
                letterSpacing = 1.sp,
                color = colors.textSecondary,
            ),
            modifier = Modifier.padding(end = 4.dp),
        )

        digits.forEachIndexed { idx, ch ->
            val isTenth = highlightTenths && idx == digits.lastIndex
            val cellBg = when {
                isTenth && colors.isDark -> Color(0xFF232C3C)
                isTenth -> Color(0xFFCBD5E1)
                colors.isDark -> Color(0xFF05070B)
                else -> Color(0xFF1E293B)
            }
            val cellInk = when {
                isTenth && colors.isDark -> colors.accent
                isTenth -> colors.textPrimary
                else -> Color(0xFFF8FAFC)
            }
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(4.dp))
                    .background(cellBg)
                    .padding(horizontal = if (compact) 5.dp else 6.dp, vertical = if (compact) 2.dp else 3.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = ch.toString(),
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        fontSize = cellTextSize,
                        fontFeatureSettings = "tnum",
                        color = cellInk,
                    ),
                    maxLines = 1,
                )
            }
        }

        Text(
            text = distanceUnitLabel.uppercase(),
            style = TextStyle(
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
                fontSize = 10.sp,
                letterSpacing = 0.8.sp,
                color = colors.textSecondary,
            ),
            modifier = Modifier.padding(start = 4.dp),
        )
    }
}

private fun formatSixDigitOdometerChars(odometerText: String): Pair<CharArray, Boolean> {
    val trimmed = odometerText.trim()
    val dotIdx = trimmed.indexOf('.')
    val result = CharArray(6) { '0' }
    return if (dotIdx >= 0) {
        val intDigits = trimmed.substring(0, dotIdx).filter { it.isDigit() }.takeLast(5).padStart(5, '0')
        val tenthDigit = trimmed.substring(dotIdx + 1).firstOrNull { it.isDigit() } ?: '0'
        for (i in 0 until 5) result[i] = intDigits[i]
        result[5] = tenthDigit
        result to true
    } else {
        val digitsOnly = trimmed.filter { it.isDigit() }.takeLast(6).padStart(6, '0')
        for (i in 0 until 6) result[i] = digitsOnly[i]
        result to false
    }
}

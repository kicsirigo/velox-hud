package io.veloxhud.app.ui.theme

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import io.veloxhud.app.core.model.ThemeMode
import kotlinx.coroutines.delay
import kotlin.math.cos
import kotlin.math.sin

private const val DEFAULT_ACCENT_ARGB = 0xFFF59E0BL
private const val OLED_SHIFT_INTERVAL_MS = 45_000L
private const val OLED_SHIFT_MAX_PX = 2.5f

@Immutable
data class VeloxColors(
    val bgCanvas: Color,
    val bgSurface: Color,
    val bgElevated: Color,
    val borderSubtle: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val accent: Color,
    val statusOk: Color,
    val statusWarn: Color,
    val statusAlert: Color,
    val isDark: Boolean,
) {
    /**
     * WCAG AA-compliant foreground ink for content placed on [accent].
     * Luminance threshold 0.179 guarantees >= 4.58:1 contrast across all presets and custom ARGB values.
     */
    val onAccent: Color
        get() = if (accent.luminance() > 0.179f) Color(0xFF000000) else Color(0xFFFFFFFF)
}

private fun resolveVeloxColors(
    themeMode: ThemeMode,
    accentArgb: Long,
): VeloxColors {
    val rawAccent = Color(accentArgb)
    return when (themeMode) {
        ThemeMode.OLED_DARK -> VeloxColors(
            bgCanvas = Color(0xFF000000),
            bgSurface = Color(0xFF0B0D11),
            bgElevated = Color(0xFF141820),
            borderSubtle = Color(0xFF232936),
            textPrimary = Color(0xFFF8FAFC),
            textSecondary = Color(0xFF94A3B8),
            accent = rawAccent,
            statusOk = Color(0xFF10B981),
            statusWarn = Color(0xFFF59E0B),
            statusAlert = Color(0xFFEF4444),
            isDark = true,
        )

        ThemeMode.DAYLIGHT_LIGHT -> {
            val daylightAccent = if (rawAccent.luminance() > 0.78f) {
                Color(0xFF0F172A)
            } else {
                rawAccent
            }
            VeloxColors(
                bgCanvas = Color(0xFFF4F6F9),
                bgSurface = Color(0xFFFFFFFF),
                bgElevated = Color(0xFFE7ECF3),
                borderSubtle = Color(0xFFCBD5E1),
                textPrimary = Color(0xFF090D14),
                textSecondary = Color(0xFF475569),
                accent = daylightAccent,
                statusOk = Color(0xFF059669),
                statusWarn = Color(0xFFD97706),
                statusAlert = Color(0xFFDC2626),
                isDark = false,
            )
        }
    }
}

val LocalVeloxColors = staticCompositionLocalOf {
    resolveVeloxColors(
        themeMode = ThemeMode.OLED_DARK,
        accentArgb = DEFAULT_ACCENT_ARGB,
    )
}

val VeloxTypography = Typography(
    displayLarge = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Black,
        fontSize = 64.sp,
        lineHeight = 68.sp,
        letterSpacing = (-2).sp,
        fontFeatureSettings = "tnum",
    ),
    displayMedium = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Bold,
        fontSize = 40.sp,
        lineHeight = 44.sp,
        letterSpacing = (-1).sp,
        fontFeatureSettings = "tnum",
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Bold,
        fontSize = 24.sp,
        lineHeight = 28.sp,
        letterSpacing = 0.sp,
        fontFeatureSettings = "tnum",
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
        letterSpacing = 0.2.sp,
    ),
    titleSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        letterSpacing = 0.6.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.SemiBold,
        fontSize = 13.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.8.sp,
        fontFeatureSettings = "tnum",
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 1.0.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 10.sp,
        lineHeight = 12.sp,
        letterSpacing = 0.8.sp,
        fontFeatureSettings = "tnum",
    ),
)

@Composable
fun VeloxTheme(
    themeMode: ThemeMode,
    accentArgb: Long,
    content: @Composable () -> Unit,
) {
    val veloxColors = remember(themeMode, accentArgb) {
        resolveVeloxColors(themeMode = themeMode, accentArgb = accentArgb)
    }

    val materialColorScheme = remember(veloxColors) {
        if (veloxColors.isDark) {
            darkColorScheme(
                primary = veloxColors.accent,
                onPrimary = veloxColors.onAccent,
                secondary = veloxColors.statusOk,
                onSecondary = Color(0xFF000000),
                tertiary = veloxColors.statusWarn,
                onTertiary = Color(0xFF000000),
                background = veloxColors.bgCanvas,
                onBackground = veloxColors.textPrimary,
                surface = veloxColors.bgSurface,
                onSurface = veloxColors.textPrimary,
                surfaceVariant = veloxColors.bgElevated,
                onSurfaceVariant = veloxColors.textSecondary,
                outline = veloxColors.borderSubtle,
                outlineVariant = veloxColors.borderSubtle.copy(alpha = 0.6f),
                error = veloxColors.statusAlert,
                onError = Color(0xFFFFFFFF),
            )
        } else {
            lightColorScheme(
                primary = veloxColors.accent,
                onPrimary = veloxColors.onAccent,
                secondary = veloxColors.statusOk,
                onSecondary = Color(0xFFFFFFFF),
                tertiary = veloxColors.statusWarn,
                onTertiary = Color(0xFF000000),
                background = veloxColors.bgCanvas,
                onBackground = veloxColors.textPrimary,
                surface = veloxColors.bgSurface,
                onSurface = veloxColors.textPrimary,
                surfaceVariant = veloxColors.bgElevated,
                onSurfaceVariant = veloxColors.textSecondary,
                outline = veloxColors.borderSubtle,
                outlineVariant = veloxColors.borderSubtle.copy(alpha = 0.7f),
                error = veloxColors.statusAlert,
                onError = Color(0xFFFFFFFF),
            )
        }
    }

    CompositionLocalProvider(LocalVeloxColors provides veloxColors) {
        MaterialTheme(
            colorScheme = materialColorScheme,
            typography = VeloxTypography,
            content = content,
        )
    }
}

/**
 * Applies a subtle 1-3 px slow sinusoidal pixel shift every 45 seconds in OLED Dark mode
 * using GPU-only [graphicsLayer] translation so layout bounds never change or overflow.
 */
fun Modifier.oledBurnInShift(enabled: Boolean): Modifier = composed {
    val isDark = LocalVeloxColors.current.isDark
    val active = enabled && isDark
    var phaseStep by remember { mutableIntStateOf(0) }

    LaunchedEffect(active) {
        if (!active) {
            phaseStep = 0
            return@LaunchedEffect
        }
        while (true) {
            delay(OLED_SHIFT_INTERVAL_MS)
            phaseStep = (phaseStep + 1) % 360
        }
    }

    val targetX = if (active && phaseStep > 0) {
        (sin(phaseStep * 0.72) * OLED_SHIFT_MAX_PX).toFloat()
    } else {
        0f
    }
    val targetY = if (active && phaseStep > 0) {
        (cos(phaseStep * 0.53) * OLED_SHIFT_MAX_PX).toFloat()
    } else {
        0f
    }

    val offsetX by animateFloatAsState(
        targetValue = targetX,
        animationSpec = tween(durationMillis = 1_400, easing = FastOutSlowInEasing),
        label = "oledBurnInShiftX",
    )
    val offsetY by animateFloatAsState(
        targetValue = targetY,
        animationSpec = tween(durationMillis = 1_400, easing = FastOutSlowInEasing),
        label = "oledBurnInShiftY",
    )

    this.graphicsLayer {
        translationX = offsetX
        translationY = offsetY
    }
}

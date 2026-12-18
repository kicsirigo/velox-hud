package io.veloxhud.app.ui.screens

import android.graphics.Color as AndroidColor
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.veloxhud.app.core.model.ACCENT_PRESETS
import io.veloxhud.app.core.model.AltitudeUnit
import io.veloxhud.app.core.model.AppSettings
import io.veloxhud.app.core.model.DialStyle
import io.veloxhud.app.core.model.DistanceUnit
import io.veloxhud.app.core.model.DriveScenario
import io.veloxhud.app.core.model.GaugeMode
import io.veloxhud.app.core.model.NeedleStyle
import io.veloxhud.app.core.model.SpeedUnit
import io.veloxhud.app.core.model.ThemeMode
import io.veloxhud.app.core.model.resolveAccentArgb
import io.veloxhud.app.core.units.UnitConversions
import io.veloxhud.app.ui.theme.LocalVeloxColors
import kotlin.math.roundToInt

private val SPEED_SCALES = listOf(40, 120, 220, 300, 450)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsSheet(
    settings: AppSettings,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    onSetOdometerMeters: (Double) -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = LocalVeloxColors.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var showOdometerDialog by remember { mutableStateOf(false) }

    val activeArgb = resolveAccentArgb(settings.accentPresetId, settings.customAccentArgb)
    val initialHsv = remember(activeArgb) {
        FloatArray(3).also { AndroidColor.colorToHSV(activeArgb.toInt(), it) }
    }
    var customHue by remember(settings.customAccentArgb) { mutableFloatStateOf(initialHsv[0]) }
    var customSat by remember(settings.customAccentArgb) { mutableFloatStateOf(initialHsv[1].coerceAtLeast(0.75f)) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = colors.bgSurface,
        contentColor = colors.textPrimary,
        dragHandle = null,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding(),
        ) {
            // Sheet Header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "COCKPIT SETTINGS",
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                        letterSpacing = 1.4.sp,
                        color = colors.textPrimary,
                    ),
                )
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(colors.bgElevated)
                        .clickable(role = Role.Button, onClickLabel = "Close settings", onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Close settings",
                        tint = colors.textPrimary,
                    )
                }
            }

            HorizontalDivider(color = colors.borderSubtle)

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                // 1. APPEARANCE
                SettingsSection(title = "APPEARANCE") {
                    SegmentedChoiceRow(
                        options = listOf(
                            ThemeMode.OLED_DARK to "OLED Dark",
                            ThemeMode.DAYLIGHT_LIGHT to "Daylight Light",
                        ),
                        selected = settings.themeMode,
                        onSelect = { mode -> onUpdateSettings { it.copy(themeMode = mode) } },
                    )

                    Spacer(modifier = Modifier.height(6.dp))

                    Text(
                        text = "ACCENT COLOR",
                        style = TextStyle(
                            fontFamily = FontFamily.SansSerif,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 11.sp,
                            letterSpacing = 1.sp,
                            color = colors.textSecondary,
                        ),
                    )

                    // 10 automotive accent presets in 2 clean rows of 5
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        ACCENT_PRESETS.chunked(5).forEach { rowPresets ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                rowPresets.forEach { preset ->
                                    val swatchColor = Color(preset.argb)
                                    val selected = settings.customAccentArgb == null &&
                                        settings.accentPresetId == preset.id
                                    Box(
                                        modifier = Modifier
                                            .size(44.dp)
                                            .clip(CircleShape)
                                            .background(swatchColor)
                                            .border(
                                                width = if (selected) 3.dp else 1.dp,
                                                color = if (selected) colors.textPrimary else colors.borderSubtle,
                                                shape = CircleShape,
                                            )
                                            .clickable(
                                                role = Role.RadioButton,
                                                onClickLabel = preset.name,
                                                onClick = {
                                                    onUpdateSettings {
                                                        it.copy(
                                                            accentPresetId = preset.id,
                                                            customAccentArgb = null,
                                                        )
                                                    }
                                                },
                                            ),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        if (selected) {
                                            Icon(
                                                imageVector = Icons.Rounded.Check,
                                                contentDescription = "Selected ${preset.name}",
                                                tint = if (swatchColor.luminance() > 0.179f) Color.Black else Color.White,
                                                modifier = Modifier.size(20.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Custom Hue Slider Picker
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = if (settings.customAccentArgb != null) "Custom Accent (Active)" else "Custom Hue Picker",
                                style = TextStyle(
                                    fontFamily = FontFamily.SansSerif,
                                    fontSize = 12.sp,
                                    color = colors.textSecondary,
                                ),
                            )
                            Box(
                                modifier = Modifier
                                    .size(22.dp)
                                    .clip(CircleShape)
                                    .background(Color(activeArgb))
                                    .border(1.dp, colors.borderSubtle, CircleShape),
                            )
                        }

                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(10.dp)
                                .clip(RoundedCornerShape(5.dp))
                                .background(
                                    Brush.horizontalGradient(
                                        listOf(
                                            Color(0xFFFF0000),
                                            Color(0xFFFFFF00),
                                            Color(0xFF00FF00),
                                            Color(0xFF00FFFF),
                                            Color(0xFF0000FF),
                                            Color(0xFFFF00FF),
                                            Color(0xFFFF0000),
                                        ),
                                    ),
                                ),
                        )

                        Slider(
                            value = customHue,
                            onValueChange = { hue ->
                                customHue = hue
                                val rgbInt = AndroidColor.HSVToColor(floatArrayOf(hue, customSat, 0.96f))
                                val argbLong = (rgbInt.toLong() and 0xFFFFFFFFL) or 0xFF000000L
                                onUpdateSettings { it.copy(customAccentArgb = argbLong) }
                            },
                            valueRange = 0f..360f,
                            colors = SliderDefaults.colors(
                                thumbColor = colors.accent,
                                activeTrackColor = colors.accent,
                                inactiveTrackColor = colors.borderSubtle,
                            ),
                        )
                    }

                    SettingsToggleRow(
                        title = "OLED Burn-in Shift",
                        subtitle = "Subtle 1-3 px shift every 45s in OLED Dark",
                        checked = settings.oledShiftEnabled,
                        onCheckedChange = { enabled -> onUpdateSettings { it.copy(oledShiftEnabled = enabled) } },
                    )
                    SettingsToggleRow(
                        title = "Keep Screen On",
                        subtitle = "Prevent sleep while cockpit is visible",
                        checked = settings.keepScreenOn,
                        onCheckedChange = { enabled -> onUpdateSettings { it.copy(keepScreenOn = enabled) } },
                    )
                }

                // 2. SPEEDOMETER
                SettingsSection(title = "SPEEDOMETER") {
                    SegmentedChoiceRow(
                        options = listOf(GaugeMode.ANALOG to "Analog", GaugeMode.DIGITAL to "Digital"),
                        selected = settings.gaugeMode,
                        onSelect = { mode -> onUpdateSettings { it.copy(gaugeMode = mode) } },
                    )
                    SegmentedChoiceRow(
                        options = listOf(
                            DialStyle.CLASSIC to "Classic",
                            DialStyle.MINIMAL to "Minimal",
                            DialStyle.SPORT to "Sport",
                        ),
                        selected = settings.dialStyle,
                        onSelect = { style -> onUpdateSettings { it.copy(dialStyle = style) } },
                    )
                    SegmentedChoiceRow(
                        options = listOf(
                            NeedleStyle.TAPERED to "Tapered",
                            NeedleStyle.POINTER to "Pointer",
                            NeedleStyle.GLOW_ARC to "Glow Arc",
                        ),
                        selected = settings.needleStyle,
                        onSelect = { style -> onUpdateSettings { it.copy(needleStyle = style) } },
                    )

                    Text(
                        text = "MAX DIAL SCALE (${settings.speedUnit.label.uppercase()})",
                        style = TextStyle(
                            fontFamily = FontFamily.SansSerif,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 11.sp,
                            letterSpacing = 1.sp,
                            color = colors.textSecondary,
                        ),
                    )
                    SegmentedChoiceRow(
                        options = SPEED_SCALES.map { it to it.toString() },
                        selected = settings.maxSpeedScale,
                        onSelect = { scale -> onUpdateSettings { it.copy(maxSpeedScale = scale) } },
                    )

                    SettingsToggleRow(
                        title = "Show 6-Digit Odometer",
                        subtitle = "${UnitConversions.formatOdometer(settings.odometerMeters, settings.distanceUnit)} ${settings.distanceUnit.label}",
                        checked = settings.showOdometer,
                        onCheckedChange = { show -> onUpdateSettings { it.copy(showOdometer = show) } },
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .sizeIn(minHeight = 44.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(colors.bgElevated)
                            .border(1.dp, colors.borderSubtle, RoundedCornerShape(10.dp))
                            .clickable(role = Role.Button, onClick = { showOdometerDialog = true })
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Edit Odometer Reading",
                            style = TextStyle(
                                fontFamily = FontFamily.SansSerif,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 13.sp,
                                color = colors.textPrimary,
                            ),
                        )
                        Icon(
                            imageVector = Icons.Rounded.Edit,
                            contentDescription = "Edit odometer",
                            tint = colors.accent,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }

                // 3. UNITS & GPS
                SettingsSection(title = "UNITS & GPS") {
                    SegmentedChoiceRow(
                        options = SpeedUnit.entries.map { it to it.label.uppercase() },
                        selected = settings.speedUnit,
                        onSelect = { unit -> onUpdateSettings { it.copy(speedUnit = unit) } },
                    )
                    SegmentedChoiceRow(
                        options = DistanceUnit.entries.map { it to it.label.uppercase() },
                        selected = settings.distanceUnit,
                        onSelect = { unit -> onUpdateSettings { it.copy(distanceUnit = unit) } },
                    )
                    SegmentedChoiceRow(
                        options = AltitudeUnit.entries.map { it to it.label.uppercase() },
                        selected = settings.altitudeUnit,
                        onSelect = { unit -> onUpdateSettings { it.copy(altitudeUnit = unit) } },
                    )
                    SettingsToggleRow(
                        title = "MSL Geoid Altitude Correction",
                        subtitle = "Convert WGS-84 ellipsoidal height to Mean Sea Level",
                        checked = settings.mslCorrectionEnabled,
                        onCheckedChange = { enabled -> onUpdateSettings { it.copy(mslCorrectionEnabled = enabled) } },
                    )
                }

                // 4. SPEED ALERT
                SettingsSection(title = "SPEED ALERT") {
                    SettingsToggleRow(
                        title = "Overspeed Warning",
                        subtitle = "Visual redline alert when exceeding limit",
                        checked = settings.speedLimitEnabled,
                        onCheckedChange = { enabled -> onUpdateSettings { it.copy(speedLimitEnabled = enabled) } },
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        StepperButton(
                            icon = Icons.Rounded.Remove,
                            contentDescription = "Decrease speed limit",
                            onClick = {
                                val next = (settings.speedLimitValue - 5).coerceIn(20, 300)
                                onUpdateSettings { it.copy(speedLimitValue = next) }
                            },
                        )
                        Text(
                            text = "${settings.speedLimitValue} ${settings.speedUnit.label.uppercase()}",
                            style = TextStyle(
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                fontSize = 18.sp,
                                fontFeatureSettings = "tnum",
                                color = colors.textPrimary,
                            ),
                        )
                        StepperButton(
                            icon = Icons.Rounded.Add,
                            contentDescription = "Increase speed limit",
                            onClick = {
                                val next = (settings.speedLimitValue + 5).coerceIn(20, 300)
                                onUpdateSettings { it.copy(speedLimitValue = next) }
                            },
                        )
                    }

                    Slider(
                        value = settings.speedLimitValue.toFloat().coerceIn(20f, 300f),
                        onValueChange = { raw ->
                            val snapped = ((raw / 5f).roundToInt() * 5).coerceIn(20, 300)
                            onUpdateSettings { it.copy(speedLimitValue = snapped) }
                        },
                        valueRange = 20f..300f,
                        colors = SliderDefaults.colors(
                            thumbColor = colors.accent,
                            activeTrackColor = colors.accent,
                            inactiveTrackColor = colors.borderSubtle,
                        ),
                    )

                    SettingsToggleRow(
                        title = "Overspeed Chime Sound",
                        subtitle = "Play dual-tone cockpit chime on limit exceed",
                        checked = settings.speedAlertSound,
                        onCheckedChange = { enabled -> onUpdateSettings { it.copy(speedAlertSound = enabled) } },
                    )
                }

                // 5. DEMO DRIVE SIMULATOR
                SettingsSection(title = "DEMO DRIVE SIMULATOR") {
                    SettingsToggleRow(
                        title = "Enable Demo Mode",
                        subtitle = "Synthetic 60 Hz GPS + IMU drive for indoor testing",
                        checked = settings.demoModeEnabled,
                        onCheckedChange = { enabled -> onUpdateSettings { it.copy(demoModeEnabled = enabled) } },
                    )
                    SegmentedChoiceRow(
                        options = DriveScenario.entries.map { it to it.label },
                        selected = settings.demoScenario,
                        onSelect = { scenario -> onUpdateSettings { it.copy(demoScenario = scenario) } },
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))
            }
        }
    }

    if (showOdometerDialog) {
        val currentDist = UnitConversions.metersToDistance(settings.odometerMeters, settings.distanceUnit)
        var textInput by remember(showOdometerDialog) {
            mutableStateOf(currentDist.roundToInt().toString())
        }
        AlertDialog(
            onDismissRequest = { showOdometerDialog = false },
            containerColor = colors.bgSurface,
            titleContentColor = colors.textPrimary,
            textContentColor = colors.textSecondary,
            title = { Text("Set Odometer (${settings.distanceUnit.label})") },
            text = {
                OutlinedTextField(
                    value = textInput,
                    onValueChange = { raw -> textInput = raw.filter { it.isDigit() || it == '.' } },
                    singleLine = true,
                    label = { Text("Total ${settings.distanceUnit.label}") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val parsed = textInput.toDoubleOrNull()
                        if (parsed != null && parsed >= 0.0) {
                            val meters = UnitConversions.distanceToMeters(parsed, settings.distanceUnit)
                            onSetOdometerMeters(meters)
                        }
                        showOdometerDialog = false
                    },
                ) {
                    Text("SAVE", color = colors.accent, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showOdometerDialog = false }) {
                    Text("CANCEL", color = colors.textSecondary)
                }
            },
        )
    }
}

@Composable
private fun SettingsSection(
    title: String,
    content: @Composable () -> Unit,
) {
    val colors = LocalVeloxColors.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(colors.bgCanvas.copy(alpha = if (colors.isDark) 0.55f else 0.7f))
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            text = title,
            style = TextStyle(
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
                fontSize = 11.sp,
                letterSpacing = 1.2.sp,
                color = colors.accent,
            ),
        )
        content()
    }
}

@Composable
private fun <T> SegmentedChoiceRow(
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
) {
    val colors = LocalVeloxColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(colors.bgElevated)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(10.dp))
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        options.forEach { (value, label) ->
            val isSelected = value == selected
            Box(
                modifier = Modifier
                    .weight(1f)
                    .sizeIn(minHeight = 38.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (isSelected) colors.accent else Color.Transparent)
                    .clickable(role = Role.RadioButton, onClick = { onSelect(value) })
                    .padding(horizontal = 6.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    style = TextStyle(
                        fontFamily = FontFamily.SansSerif,
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                        fontSize = 11.sp,
                        color = if (isSelected) colors.onAccent else colors.textSecondary,
                    ),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun SettingsToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    val colors = LocalVeloxColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(role = Role.Switch, onClick = { onCheckedChange(!checked) })
            .padding(vertical = 2.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(end = 10.dp),
        ) {
            Text(
                text = title,
                style = TextStyle(
                    fontFamily = FontFamily.SansSerif,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 13.sp,
                    color = colors.textPrimary,
                ),
            )
            Text(
                text = subtitle,
                style = TextStyle(
                    fontFamily = FontFamily.SansSerif,
                    fontSize = 11.sp,
                    color = colors.textSecondary,
                ),
            )
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = colors.onAccent,
                checkedTrackColor = colors.accent,
                uncheckedThumbColor = colors.textSecondary,
                uncheckedTrackColor = colors.bgElevated,
                uncheckedBorderColor = colors.borderSubtle,
            ),
        )
    }
}

@Composable
private fun StepperButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
) {
    val colors = LocalVeloxColors.current
    Box(
        modifier = Modifier
            .size(44.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(colors.bgElevated)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(10.dp))
            .clickable(role = Role.Button, onClickLabel = contentDescription, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = colors.textPrimary,
            modifier = Modifier.size(20.dp),
        )
    }
}

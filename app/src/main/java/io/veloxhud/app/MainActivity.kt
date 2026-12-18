package io.veloxhud.app

import android.Manifest
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.os.Build
import android.os.Bundle
import android.view.Surface
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.drawToBitmap
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import io.veloxhud.app.core.model.ThemeMode
import io.veloxhud.app.core.model.TripRecord
import io.veloxhud.app.ui.screens.CockpitShell
import io.veloxhud.app.viewmodel.TelemetryViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : ComponentActivity() {

    private val viewModel: TelemetryViewModel by lazy {
        ViewModelProvider(this)[TelemetryViewModel::class.java]
    }

    private var pendingExportTripId: String? = null

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        viewModel.refreshLocationPermission()
    }

    private val exportGpxLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/gpx+xml"),
    ) { uri ->
        val tripId = pendingExportTripId
        pendingExportTripId = null
        if (uri == null || tripId == null) return@registerForActivityResult

        lifecycleScope.launch {
            val gpxXml = viewModel.exportTripGpx(tripId) ?: return@launch
            withContext(Dispatchers.IO) {
                runCatching {
                    contentResolver.openOutputStream(uri)?.use { stream ->
                        stream.write(gpxXml.toByteArray(Charsets.UTF_8))
                        stream.flush()
                    }
                }
            }
        }
    }

    private val importGpxLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri == null) return@registerForActivityResult
        lifecycleScope.launch {
            val xml = withContext(Dispatchers.IO) {
                runCatching {
                    contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
                }.getOrNull()
            }
            if (!xml.isNullOrBlank()) {
                viewModel.importGpx(xml)
            }
        }
    }

    private val exportBackupLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/json"),
    ) { uri ->
        if (uri == null) return@registerForActivityResult
        lifecycleScope.launch {
            val backupJson = viewModel.exportBackupJson()
            withContext(Dispatchers.IO) {
                runCatching {
                    contentResolver.openOutputStream(uri)?.use { stream ->
                        stream.write(backupJson.toByteArray(Charsets.UTF_8))
                        stream.flush()
                    }
                }
            }
        }
    }

    private val importBackupLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri == null) return@registerForActivityResult
        lifecycleScope.launch {
            val rawJson = withContext(Dispatchers.IO) {
                runCatching {
                    contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
                }.getOrNull()
            }
            if (!rawJson.isNullOrBlank()) {
                viewModel.importBackupJson(rawJson)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        viewModel.updateDisplayRotation(currentDisplayQuarterTurns())
        viewModel.refreshLocationPermission()
        if (!viewModel.hasLocationPermission.value) {
            requestCockpitPermissions()
        }

        observeWindowState()

        setContent {
            CockpitShell(
                viewModel = viewModel,
                onRequestLocationPermission = ::requestCockpitPermissions,
                onShareScreenshot = ::shareDashboardScreenshot,
                onExportTripGpx = ::launchGpxExport,
                onImportGpx = {
                    importGpxLauncher.launch(
                        arrayOf("application/gpx+xml", "application/xml", "text/xml", "*/*"),
                    )
                },
                onExportBackup = ::launchBackupExport,
                onImportBackup = {
                    importBackupLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
                },
            )
        }
    }

    override fun onResume() {
        super.onResume()
        viewModel.updateDisplayRotation(currentDisplayQuarterTurns())
        viewModel.refreshLocationPermission()
        applyImmersiveMode(viewModel.isImmersive.value)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        viewModel.updateDisplayRotation(currentDisplayQuarterTurns())
    }

    private fun observeWindowState() {
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch {
                    viewModel.isImmersive.collect { immersive ->
                        applyImmersiveMode(immersive)
                    }
                }
                launch {
                    viewModel.settings.collect { settings ->
                        applyKeepScreenOn(settings.keepScreenOn)
                        applySystemBarAppearance(settings.themeMode)
                    }
                }
            }
        }
    }

    private fun requestCockpitPermissions() {
        val perms = buildList {
            add(Manifest.permission.ACCESS_FINE_LOCATION)
            add(Manifest.permission.ACCESS_COARSE_LOCATION)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
        permissionLauncher.launch(perms.toTypedArray())
    }

    private fun currentDisplayQuarterTurns(): Int {
        val rotation = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            display?.rotation ?: Surface.ROTATION_0
        } else {
            @Suppress("DEPRECATION")
            windowManager.defaultDisplay?.rotation ?: Surface.ROTATION_0
        }
        return when (rotation) {
            Surface.ROTATION_90 -> 1
            Surface.ROTATION_180 -> 2
            Surface.ROTATION_270 -> 3
            else -> 0
        }
    }

    private fun applyImmersiveMode(immersive: Boolean) {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        if (immersive) {
            controller.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
        }
    }

    private fun applySystemBarAppearance(themeMode: ThemeMode) {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        val lightBars = themeMode == ThemeMode.DAYLIGHT_LIGHT
        controller.isAppearanceLightStatusBars = lightBars
        controller.isAppearanceLightNavigationBars = lightBars
    }

    private fun applyKeepScreenOn(keepOn: Boolean) {
        if (keepOn) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    private fun launchGpxExport(trip: TripRecord) {
        pendingExportTripId = trip.id
        val safeName = trip.name
            .lowercase(Locale.US)
            .replace(Regex("[^a-z0-9]+"), "-")
            .trim('-')
            .ifEmpty { "velox-trip" }
        exportGpxLauncher.launch("$safeName.gpx")
    }

    private fun launchBackupExport() {
        val stamp = SimpleDateFormat("yyyyMMdd-HHmm", Locale.US).format(Date())
        exportBackupLauncher.launch("velox-hud-backup-$stamp.json")
    }

    private fun shareDashboardScreenshot() {
        val decor = window.decorView
        if (!decor.isLaidOut || decor.width <= 0 || decor.height <= 0) return

        val bitmap = runCatching { decor.drawToBitmap() }.getOrNull() ?: return
        lifecycleScope.launch {
            val sharedFile = withContext(Dispatchers.IO) {
                runCatching {
                    val sharedDir = File(cacheDir, "shared").apply { mkdirs() }
                    val target = File(sharedDir, "velox-snapshot.png")
                    FileOutputStream(target).use { out ->
                        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
                        out.flush()
                    }
                    target
                }.getOrNull().also {
                    bitmap.recycle()
                }
            } ?: return@launch

            val authority = "${BuildConfig.APPLICATION_ID}.fileprovider"
            val contentUri = runCatching {
                FileProvider.getUriForFile(this@MainActivity, authority, sharedFile)
            }.getOrNull() ?: return@launch

            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = "image/png"
                putExtra(Intent.EXTRA_STREAM, contentUri)
                putExtra(Intent.EXTRA_SUBJECT, "VeloxHUD Cockpit Snapshot")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(shareIntent, "Share VeloxHUD Snapshot"))
        }
    }
}

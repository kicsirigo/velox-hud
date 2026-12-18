package io.veloxhud.app

import android.app.Application
import org.osmdroid.config.Configuration
import java.io.File

class VeloxApplication : Application() {

    override fun onCreate() {
        super.onCreate()
        val osmdroidBase = File(cacheDir, "osmdroid").apply { mkdirs() }
        val osmdroidTiles = File(osmdroidBase, "tiles").apply { mkdirs() }

        Configuration.getInstance().apply {
            userAgentValue = BuildConfig.APPLICATION_ID
            osmdroidBasePath = osmdroidBase
            osmdroidTileCache = osmdroidTiles
        }
    }
}

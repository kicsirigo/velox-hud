package io.veloxhud.app.audio

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Offline automotive dual-tone overspeed chime synthesizer (880 Hz -> 1175 Hz,
 * 180 ms smooth Hann envelope) rendered directly via Android [AudioTrack] on a
 * background coroutine with zero external audio assets.
 */
class OverspeedChime(
    private val externalScope: CoroutineScope? = null,
) {
    private val ownedScope: CoroutineScope? =
        if (externalScope == null) CoroutineScope(SupervisorJob() + Dispatchers.IO) else null

    private val playbackScope: CoroutineScope
        get() = externalScope ?: ownedScope!!

    private val isPlaying = AtomicBoolean(false)

    private val pcmSamples: ShortArray by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        synthesizePcm()
    }

    fun play() {
        if (!isPlaying.compareAndSet(false, true)) return

        playbackScope.launch(Dispatchers.IO) {
            var track: AudioTrack? = null
            try {
                val samples = pcmSamples
                val bufferBytes = samples.size * 2

                val audioAttributes = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()

                val audioFormat = AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(SAMPLE_RATE_HZ)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()

                track = AudioTrack.Builder()
                    .setAudioAttributes(audioAttributes)
                    .setAudioFormat(audioFormat)
                    .setBufferSizeInBytes(bufferBytes)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build()

                if (track.state == AudioTrack.STATE_INITIALIZED) {
                    track.write(samples, 0, samples.size)
                    track.play()
                    delay(PLAYBACK_WAIT_MS)
                }
            } catch (_: Throwable) {
                // Ignore audio hardware failures so telemetry never crashes.
            } finally {
                try {
                    track?.stop()
                } catch (_: Throwable) {
                    // Ignore stop errors if track did not start.
                }
                try {
                    track?.release()
                } catch (_: Throwable) {
                    // Ignore release errors.
                }
                isPlaying.set(false)
            }
        }
    }

    fun release() {
        ownedScope?.cancel()
    }

    internal fun synthesizePcm(): ShortArray {
        val totalSamples = (SAMPLE_RATE_HZ * TOTAL_DURATION_SEC).roundToInt()
        val halfSamples = totalSamples / 2
        val output = ShortArray(totalSamples)

        for (i in 0 until totalSamples) {
            val isFirstTone = i < halfSamples
            val localIndex = if (isFirstTone) i else (i - halfSamples)
            val segmentLength = if (isFirstTone) halfSamples else (totalSamples - halfSamples)
            val freqHz = if (isFirstTone) FIRST_TONE_HZ else SECOND_TONE_HZ

            val tSec = localIndex.toDouble() / SAMPLE_RATE_HZ
            // Smooth Hann window on each 90 ms note prevents clicks/pops at boundaries.
            val denom = (segmentLength - 1).coerceAtLeast(1).toDouble()
            val hann = 0.5 * (1.0 - cos(2.0 * PI * localIndex / denom))

            val fundamental = sin(2.0 * PI * freqHz * tSec)
            val softHarmonic = 0.14 * sin(2.0 * PI * (freqHz * 2.0) * tSec)
            val sample = (fundamental + softHarmonic) * hann * PEAK_AMPLITUDE

            output[i] = (sample * Short.MAX_VALUE)
                .roundToInt()
                .coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())
                .toShort()
        }
        return output
    }

    companion object {
        const val SAMPLE_RATE_HZ: Int = 44_100
        const val FIRST_TONE_HZ: Double = 880.0
        const val SECOND_TONE_HZ: Double = 1175.0
        private const val TOTAL_DURATION_SEC: Double = 0.180
        private const val PEAK_AMPLITUDE: Double = 0.42
        private const val PLAYBACK_WAIT_MS: Long = 220L
    }
}

package io.veloxhud.app.core.telemetry

data class SpeedAlertEvaluation(
    val engine: SpeedAlertEngine,
    val isOverspeed: Boolean,
    val shouldChime: Boolean,
)

/**
 * Evaluates overspeed warning state with 5% hysteresis and a configurable chime cooldown (default 4s).
 */
data class SpeedAlertEngine(
    val isOverspeed: Boolean = false,
    val lastChimeMs: Long? = null,
    val hysteresisFraction: Float = DEFAULT_HYSTERESIS_FRACTION,
    val chimeCooldownMs: Long = DEFAULT_CHIME_COOLDOWN_MS,
) {
    fun evaluate(
        speedMs: Float,
        limitMs: Float?,
        nowMs: Long,
        soundEnabled: Boolean = true,
    ): SpeedAlertEvaluation {
        if (limitMs == null || !limitMs.isFinite() || limitMs <= 0f || !speedMs.isFinite()) {
            val next = copy(isOverspeed = false)
            return SpeedAlertEvaluation(
                engine = next,
                isOverspeed = false,
                shouldChime = false,
            )
        }

        val safeHysteresis = hysteresisFraction.coerceIn(0f, 0.5f)
        val nextOverspeed = if (!isOverspeed) {
            speedMs >= limitMs
        } else {
            val clearThreshold = limitMs * (1f - safeHysteresis)
            speedMs > clearThreshold
        }

        val cooldownReady = lastChimeMs == null || (nowMs - lastChimeMs) >= chimeCooldownMs
        val shouldChime = nextOverspeed && soundEnabled && cooldownReady

        val next = copy(
            isOverspeed = nextOverspeed,
            lastChimeMs = if (shouldChime) nowMs else lastChimeMs,
        )

        return SpeedAlertEvaluation(
            engine = next,
            isOverspeed = nextOverspeed,
            shouldChime = shouldChime,
        )
    }

    fun reset(): SpeedAlertEngine = copy(isOverspeed = false, lastChimeMs = null)

    companion object {
        const val DEFAULT_HYSTERESIS_FRACTION: Float = 0.05f
        const val DEFAULT_CHIME_COOLDOWN_MS: Long = 4_000L
    }
}

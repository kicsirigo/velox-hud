package io.veloxhud.app.core

import io.veloxhud.app.core.telemetry.SpeedAlertEngine
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SpeedAlertEngineTest {
    @Test
    fun fivePercentHysteresisPreventsFlickerAroundLimit() {
        val limitMs = 27.7778f // 100 km/h
        var engine = SpeedAlertEngine()

        // Below limit -> not overspeed
        var eval = engine.evaluate(speedMs = 27.0f, limitMs = limitMs, nowMs = 1_000L)
        engine = eval.engine
        assertFalse(eval.isOverspeed)
        assertFalse(eval.shouldChime)

        // Hits limit -> overspeed + immediate chime
        eval = engine.evaluate(speedMs = 28.0f, limitMs = limitMs, nowMs = 2_000L)
        engine = eval.engine
        assertTrue(eval.isOverspeed)
        assertTrue(eval.shouldChime)

        // Drops to 97% of limit (within 5% hysteresis band) -> stays overspeed!
        eval = engine.evaluate(speedMs = limitMs * 0.97f, limitMs = limitMs, nowMs = 3_000L)
        engine = eval.engine
        assertTrue(eval.isOverspeed)
        assertFalse(eval.shouldChime) // still within 4s cooldown

        // Drops to 95% of limit (exits 5% hysteresis band) -> clears overspeed
        eval = engine.evaluate(speedMs = limitMs * 0.95f, limitMs = limitMs, nowMs = 4_000L)
        engine = eval.engine
        assertFalse(eval.isOverspeed)
        assertFalse(eval.shouldChime)
    }

    @Test
    fun chimeRespectsFourSecondCooldownAndMuteFlag() {
        val limitMs = 25f
        var engine = SpeedAlertEngine()

        // First trigger at t=1000 -> chimes
        var eval = engine.evaluate(30f, limitMs, nowMs = 1_000L, soundEnabled = true)
        engine = eval.engine
        assertTrue(eval.shouldChime)

        // t=4999 (3999ms later) -> still on cooldown
        eval = engine.evaluate(30f, limitMs, nowMs = 4_999L, soundEnabled = true)
        engine = eval.engine
        assertFalse(eval.shouldChime)

        // t=5000 (4000ms later) -> chimes again
        eval = engine.evaluate(30f, limitMs, nowMs = 5_000L, soundEnabled = true)
        engine = eval.engine
        assertTrue(eval.shouldChime)

        // t=10000 with soundEnabled = false -> overspeed true, shouldChime false
        eval = engine.evaluate(30f, limitMs, nowMs = 10_000L, soundEnabled = false)
        engine = eval.engine
        assertTrue(eval.isOverspeed)
        assertFalse(eval.shouldChime)
    }

    @Test
    fun nullOrNonPositiveLimitDisablesAlert() {
        var engine = SpeedAlertEngine()
        var eval = engine.evaluate(35f, limitMs = 20f, nowMs = 1_000L)
        engine = eval.engine
        assertTrue(eval.isOverspeed)

        eval = engine.evaluate(35f, limitMs = null, nowMs = 2_000L)
        assertFalse(eval.isOverspeed)
        assertFalse(eval.shouldChime)
    }
}

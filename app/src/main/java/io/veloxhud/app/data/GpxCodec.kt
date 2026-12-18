package io.veloxhud.app.data

import io.veloxhud.app.core.geo.GeoMath
import io.veloxhud.app.core.model.TrackPoint
import io.veloxhud.app.core.model.TripRecord
import java.time.Instant
import java.time.OffsetDateTime
import java.util.Locale
import java.util.UUID

/**
 * Pure-Kotlin GPX 1.1 encoder/decoder with zero Android runtime dependency.
 */
object GpxCodec {

    private const val GPX_NAMESPACE = "http://www.topografix.com/GPX/1/1"
    private const val CREATOR_NAME = "VeloxHUD"

    private val TRKPT_REGEX = Regex(
        pattern = """<trkpt\b([^>]*?)(?:/>|>(.*?)</trkpt>)""",
        options = setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE),
    )
    private val ATTR_REGEX = Regex(
        pattern = """\b([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')""",
    )
    private val TRK_BLOCK_REGEX = Regex(
        pattern = """<trk\b[^>]*>(.*?)</trk>""",
        options = setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE),
    )
    private val METADATA_BLOCK_REGEX = Regex(
        pattern = """<metadata\b[^>]*>(.*?)</metadata>""",
        options = setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE),
    )
    private val NUMERIC_ENTITY_REGEX = Regex("""&#(x[0-9a-fA-F]+|\d+);""")

    fun exportGpx(trip: TripRecord, points: List<TrackPoint>): String {
        val sb = StringBuilder(points.size * 140 + 384)
        val escapedName = escapeXml(trip.name.ifBlank { "VeloxHUD Trip" })
        val metaTime = formatIsoUtc(if (trip.startedAtMs > 0L) trip.startedAtMs else System.currentTimeMillis())

        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
        sb.append("<gpx version=\"1.1\" creator=\"").append(CREATOR_NAME)
            .append("\" xmlns=\"").append(GPX_NAMESPACE).append("\">\n")
        sb.append("  <metadata>\n")
        sb.append("    <name>").append(escapedName).append("</name>\n")
        sb.append("    <time>").append(metaTime).append("</time>\n")
        sb.append("  </metadata>\n")
        sb.append("  <trk>\n")
        sb.append("    <name>").append(escapedName).append("</name>\n")
        sb.append("    <trkseg>\n")

        for (pt in points) {
            if (!pt.latitude.isFinite() || !pt.longitude.isFinite()) continue
            val latStr = String.format(Locale.US, "%.7f", pt.latitude)
            val lonStr = String.format(Locale.US, "%.7f", pt.longitude)
            sb.append("      <trkpt lat=\"").append(latStr).append("\" lon=\"").append(lonStr).append("\">\n")

            val alt = pt.altitudeMeters
            if (alt != null && alt.isFinite()) {
                sb.append("        <ele>").append(String.format(Locale.US, "%.2f", alt)).append("</ele>\n")
            }
            sb.append("        <time>").append(formatIsoUtc(pt.timestampMs)).append("</time>\n")

            val hasSpeed = pt.speedMs.isFinite() && pt.speedMs >= 0f
            val hasHeading = pt.headingDeg.isFinite()
            if (hasSpeed || hasHeading) {
                sb.append("        <extensions>\n")
                if (hasSpeed) {
                    sb.append("          <speed>")
                        .append(String.format(Locale.US, "%.3f", pt.speedMs))
                        .append("</speed>\n")
                }
                if (hasHeading) {
                    sb.append("          <course>")
                        .append(String.format(Locale.US, "%.2f", pt.headingDeg))
                        .append("</course>\n")
                }
                sb.append("        </extensions>\n")
            }
            sb.append("      </trkpt>\n")
        }

        sb.append("    </trkseg>\n")
        sb.append("  </trk>\n")
        sb.append("</gpx>\n")
        return sb.toString()
    }

    fun importGpx(xml: String): Pair<TripRecord, List<TrackPoint>> {
        val trimmed = xml.trim()
        require(trimmed.isNotEmpty()) { "GPX content is empty" }
        require(trimmed.contains("<gpx", ignoreCase = true)) {
            "Invalid GPX document: missing <gpx> root element"
        }

        val rawName = extractTagContent(TRK_BLOCK_REGEX.find(trimmed)?.groupValues?.get(1), "name")
            ?: extractTagContent(METADATA_BLOCK_REGEX.find(trimmed)?.groupValues?.get(1), "name")
            ?: extractTagContent(trimmed, "name")
        val tripName = rawName?.let(::unescapeXml)?.trim()?.takeIf { it.isNotEmpty() } ?: "Imported Trip"

        val fallbackStartMs = extractTagContent(
            METADATA_BLOCK_REGEX.find(trimmed)?.groupValues?.get(1),
            "time",
        )?.let(::parseIsoUtcMillis) ?: System.currentTimeMillis()

        val parsedPoints = ArrayList<ParsedPoint>()
        for (match in TRKPT_REGEX.findAll(trimmed)) {
            val attrsRaw = match.groupValues[1]
            val body = match.groupValues.getOrNull(2).orEmpty()

            val attrs = parseAttributes(attrsRaw)
            val lat = attrs["lat"]?.toDoubleOrNull()
                ?: throw IllegalArgumentException("Track point missing valid lat attribute")
            val lon = attrs["lon"]?.toDoubleOrNull()
                ?: throw IllegalArgumentException("Track point missing valid lon attribute")

            require(lat.isFinite() && lat in -90.0..90.0) {
                "Track point latitude out of range: $lat"
            }
            require(lon.isFinite() && lon in -180.0..180.0) {
                "Track point longitude out of range: $lon"
            }

            val ele = extractTagContent(body, "ele")?.trim()?.toDoubleOrNull()?.takeIf { it.isFinite() }
            val timestampMs = extractTagContent(body, "time")?.trim()?.let(::parseIsoUtcMillis)
            val speed = extractTagContent(body, "speed")?.trim()?.toFloatOrNull()
                ?.takeIf { it.isFinite() && it >= 0f }
            val course = (extractTagContent(body, "course") ?: extractTagContent(body, "heading"))
                ?.trim()?.toFloatOrNull()?.takeIf { it.isFinite() }

            parsedPoints.add(
                ParsedPoint(
                    lat = lat,
                    lon = lon,
                    alt = ele,
                    timestampMs = timestampMs,
                    speedMs = speed,
                    headingDeg = course,
                ),
            )
        }

        require(parsedPoints.isNotEmpty()) { "GPX contains no track points" }

        val trackPoints = ArrayList<TrackPoint>(parsedPoints.size)
        var totalDistanceMeters = 0.0
        var maxSpeedMs = 0f

        for (index in parsedPoints.indices) {
            val cur = parsedPoints[index]
            val timestampMs = cur.timestampMs ?: (fallbackStartMs + index * 1000L)

            var computedSpeed = cur.speedMs
            var computedHeading = cur.headingDeg

            if (index > 0) {
                val prev = trackPoints[index - 1]
                val segDistM = GeoMath.haversineMeters(
                    prev.latitude,
                    prev.longitude,
                    cur.lat,
                    cur.lon,
                )
                totalDistanceMeters += segDistM

                if (computedSpeed == null) {
                    val dtSec = (timestampMs - prev.timestampMs) / 1000.0
                    computedSpeed = if (dtSec > 0.0) {
                        (segDistM / dtSec).toFloat().coerceAtLeast(0f)
                    } else {
                        0f
                    }
                }
                if (computedHeading == null && segDistM > 0.5) {
                    computedHeading = GeoMath.bearingDeg(
                        prev.latitude,
                        prev.longitude,
                        cur.lat,
                        cur.lon,
                    )
                }
            }

            val finalSpeed = (computedSpeed ?: 0f).coerceAtLeast(0f)
            val finalHeading = computedHeading ?: 0f
            if (finalSpeed > maxSpeedMs) {
                maxSpeedMs = finalSpeed
            }

            trackPoints.add(
                TrackPoint(
                    seq = index,
                    latitude = cur.lat,
                    longitude = cur.lon,
                    altitudeMeters = cur.alt,
                    speedMs = finalSpeed,
                    headingDeg = finalHeading,
                    timestampMs = timestampMs,
                ),
            )
        }

        val startedAtMs = trackPoints.first().timestampMs
        val endedAtMs = trackPoints.last().timestampMs
        val durationSec = ((endedAtMs - startedAtMs) / 1000.0).coerceAtLeast(0.0)
        val avgSpeedMs = if (durationSec > 0.0) {
            (totalDistanceMeters / durationSec).toFloat()
        } else {
            val sumSpeed = trackPoints.fold(0f) { acc, pt -> acc + pt.speedMs }
            if (trackPoints.isNotEmpty()) sumSpeed / trackPoints.size else 0f
        }

        val record = TripRecord(
            id = "gpx-${UUID.randomUUID()}",
            name = tripName,
            startedAtMs = startedAtMs,
            endedAtMs = endedAtMs,
            distanceMeters = totalDistanceMeters,
            maxSpeedMs = maxSpeedMs,
            avgSpeedMs = avgSpeedMs,
            pointCount = trackPoints.size,
        )

        return record to trackPoints
    }

    private data class ParsedPoint(
        val lat: Double,
        val lon: Double,
        val alt: Double?,
        val timestampMs: Long?,
        val speedMs: Float?,
        val headingDeg: Float?,
    )

    private fun parseAttributes(attrsRaw: String): Map<String, String> {
        val map = LinkedHashMap<String, String>()
        for (m in ATTR_REGEX.findAll(attrsRaw)) {
            val key = m.groupValues[1].lowercase(Locale.US)
            val value = m.groupValues[2].ifEmpty { m.groupValues[3] }
            map[key] = unescapeXml(value)
        }
        return map
    }

    private fun extractTagContent(xmlFragment: String?, tagName: String): String? {
        if (xmlFragment.isNullOrEmpty()) return null
        val regex = Regex(
            pattern = """<(?:[a-zA-Z0-9_-]+:)?$tagName\b[^>]*>(.*?)</(?:[a-zA-Z0-9_-]+:)?$tagName>""",
            options = setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE),
        )
        return regex.find(xmlFragment)?.groupValues?.get(1)
    }

    private fun formatIsoUtc(epochMs: Long): String = Instant.ofEpochMilli(epochMs).toString()

    private fun parseIsoUtcMillis(raw: String): Long? {
        val value = raw.trim()
        if (value.isEmpty()) return null
        return runCatching { Instant.parse(value).toEpochMilli() }.getOrNull()
            ?: runCatching { OffsetDateTime.parse(value).toInstant().toEpochMilli() }.getOrNull()
    }

    internal fun escapeXml(text: String): String {
        val sb = StringBuilder(text.length + 16)
        for (ch in text) {
            when (ch) {
                '&' -> sb.append("&amp;")
                '<' -> sb.append("&lt;")
                '>' -> sb.append("&gt;")
                '"' -> sb.append("&quot;")
                '\'' -> sb.append("&apos;")
                else -> sb.append(ch)
            }
        }
        return sb.toString()
    }

    internal fun unescapeXml(text: String): String {
        if (!text.contains('&')) return text
        val numericResolved = NUMERIC_ENTITY_REGEX.replace(text) { match ->
            val token = match.groupValues[1]
            val codePoint = if (token.startsWith("x", ignoreCase = true)) {
                token.substring(1).toIntOrNull(16)
            } else {
                token.toIntOrNull(10)
            }
            if (codePoint != null && Character.isValidCodePoint(codePoint)) {
                String(Character.toChars(codePoint))
            } else {
                match.value
            }
        }
        return numericResolved
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&apos;", "'")
            .replace("&amp;", "&")
    }
}

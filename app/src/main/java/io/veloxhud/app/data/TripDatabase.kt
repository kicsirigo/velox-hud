package io.veloxhud.app.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction
import io.veloxhud.app.core.model.TrackPoint
import io.veloxhud.app.core.model.TripRecord
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

@Entity(tableName = "trips")
data class TripEntity(
    @PrimaryKey
    val id: String,
    val name: String,
    val startedAtMs: Long,
    val endedAtMs: Long,
    val distanceMeters: Double,
    val maxSpeedMs: Float,
    val avgSpeedMs: Float,
    val pointCount: Int,
)

@Entity(
    tableName = "track_points",
    foreignKeys = [
        ForeignKey(
            entity = TripEntity::class,
            parentColumns = ["id"],
            childColumns = ["tripId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [
        Index(value = ["tripId", "seq"]),
    ],
)
data class TrackPointEntity(
    @PrimaryKey(autoGenerate = true)
    val rowId: Long = 0L,
    val tripId: String,
    val seq: Int,
    val latitude: Double,
    val longitude: Double,
    val altitudeMeters: Double?,
    val speedMs: Float,
    val headingDeg: Float,
    val timestampMs: Long,
)

@Dao
interface TripDao {

    @Query("SELECT * FROM trips ORDER BY startedAtMs DESC")
    fun observeTrips(): Flow<List<TripEntity>>

    @Query("SELECT * FROM trips ORDER BY startedAtMs DESC")
    suspend fun getAllTrips(): List<TripEntity>

    @Query("SELECT * FROM track_points WHERE tripId = :tripId ORDER BY seq ASC")
    suspend fun getTrackPoints(tripId: String): List<TrackPointEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertTrip(trip: TripEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertTrackPoints(points: List<TrackPointEntity>)

    @Transaction
    suspend fun insertTripWithPoints(trip: TripEntity, points: List<TrackPointEntity>) {
        insertTrip(trip)
        if (points.isNotEmpty()) {
            insertTrackPoints(points)
        }
    }

    @Query("DELETE FROM trips WHERE id = :tripId")
    suspend fun deleteTrip(tripId: String)

    @Query("DELETE FROM trips")
    suspend fun clearAll()
}

@Database(
    entities = [TripEntity::class, TrackPointEntity::class],
    version = 1,
    exportSchema = false,
)
abstract class TripDatabase : RoomDatabase() {

    abstract fun tripDao(): TripDao

    companion object {
        private const val DATABASE_NAME: String = "velox_trips.db"

        @Volatile
        private var instance: TripDatabase? = null

        fun getInstance(context: Context): TripDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    TripDatabase::class.java,
                    DATABASE_NAME,
                ).build().also { db ->
                    instance = db
                }
            }
        }
    }
}

/**
 * Domain repository wrapping [TripDao] with [TripRecord] and [TrackPoint] models.
 */
class TripRepository(
    private val tripDao: TripDao,
) {
    constructor(context: Context) : this(TripDatabase.getInstance(context).tripDao())

    fun observeTrips(): Flow<List<TripRecord>> =
        tripDao.observeTrips().map { entities -> entities.map { it.toDomain() } }

    suspend fun getAllTrips(): List<TripRecord> =
        tripDao.getAllTrips().map { it.toDomain() }

    suspend fun getTrackPoints(tripId: String): List<TrackPoint> =
        tripDao.getTrackPoints(tripId).map { it.toDomain() }

    suspend fun saveTrip(trip: TripRecord, points: List<TrackPoint>) {
        val normalizedTrip = trip.copy(pointCount = points.size)
        val tripEntity = normalizedTrip.toEntity()
        val pointEntities = points.mapIndexed { index, pt ->
            pt.toEntity(tripId = normalizedTrip.id, fallbackSeq = index)
        }
        tripDao.insertTripWithPoints(tripEntity, pointEntities)
    }

    suspend fun deleteTrip(tripId: String) {
        tripDao.deleteTrip(tripId)
    }

    suspend fun clearAll() {
        tripDao.clearAll()
    }

    suspend fun getAllTripsWithPoints(): List<TripWithPoints> {
        val trips = getAllTrips()
        return trips.map { trip ->
            TripWithPoints(
                trip = trip,
                points = getTrackPoints(trip.id),
            )
        }
    }

    suspend fun importTripsWithPoints(
        items: List<TripWithPoints>,
        replaceExisting: Boolean = false,
    ) {
        if (replaceExisting) {
            tripDao.clearAll()
        }
        for (item in items) {
            saveTrip(item.trip, item.points)
        }
    }
}

private fun TripEntity.toDomain(): TripRecord = TripRecord(
    id = id,
    name = name,
    startedAtMs = startedAtMs,
    endedAtMs = endedAtMs,
    distanceMeters = distanceMeters,
    maxSpeedMs = maxSpeedMs,
    avgSpeedMs = avgSpeedMs,
    pointCount = pointCount,
)

private fun TripRecord.toEntity(): TripEntity = TripEntity(
    id = id,
    name = name,
    startedAtMs = startedAtMs,
    endedAtMs = endedAtMs,
    distanceMeters = distanceMeters,
    maxSpeedMs = maxSpeedMs,
    avgSpeedMs = avgSpeedMs,
    pointCount = pointCount,
)

private fun TrackPointEntity.toDomain(): TrackPoint = TrackPoint(
    seq = seq,
    latitude = latitude,
    longitude = longitude,
    altitudeMeters = altitudeMeters,
    speedMs = speedMs,
    headingDeg = headingDeg,
    timestampMs = timestampMs,
)

private fun TrackPoint.toEntity(tripId: String, fallbackSeq: Int): TrackPointEntity =
    TrackPointEntity(
        tripId = tripId,
        seq = if (seq >= 0) seq else fallbackSeq,
        latitude = latitude,
        longitude = longitude,
        altitudeMeters = altitudeMeters,
        speedMs = speedMs,
        headingDeg = headingDeg,
        timestampMs = timestampMs,
    )

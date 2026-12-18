# Keep generic signatures, annotations, and Kotlin metadata for serialization and Room
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,RuntimeVisibleAnnotations,RuntimeVisibleParameterAnnotations
-keep class kotlin.Metadata { *; }

# Keep Android entry points and components declared in AndroidManifest.xml
-keep class io.veloxhud.app.MainActivity { *; }
-keep class io.veloxhud.app.VeloxApplication { *; }
-keep class io.veloxhud.app.sensors.TripRecordingService { *; }

# Keep kotlinx.serialization generated serializers and serializable models
-keep,includedescriptorclasses class io.veloxhud.app.**$$serializer { *; }
-keepclassmembers class io.veloxhud.app.** {
    *** Companion;
}
-keepclasseswithmembers class io.veloxhud.app.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep @kotlinx.serialization.Serializable class ** { *; }
-keepclassmembers @kotlinx.serialization.Serializable class ** {
    static ** Companion;
}
-keepclassmembers class **$Companion {
    kotlinx.serialization.KSerializer serializer(...);
}

# Keep Room database, entities, and DAOs
-keep class * extends androidx.room.RoomDatabase
-keep @androidx.room.Entity class * { *; }
-keep @androidx.room.Dao interface * { *; }
-keep class io.veloxhud.app.data.** { *; }
-dontwarn androidx.room.paging.**

# Keep osmdroid classes used for offline/online map rendering and tile caching
-keep class org.osmdroid.** { *; }
-dontwarn org.osmdroid.**
-dontwarn org.slf4j.**

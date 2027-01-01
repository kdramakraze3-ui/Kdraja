# PINEAPPLE+ Release R8 / ProGuard Rules

-keepattributes SourceFile,LineNumberTable
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Capacitor core bridge & plugin reflection
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}

# App entry point & WebView JS bridge
-keep class com.pineapple.nuvio.** { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep Capacitor official plugins
-keep class com.capacitorjs.plugins.** { *; }

# Keep ExoPlayer + Capgo VideoPlayer native classes for hardware playback & Cast/PiP
-keep class com.capgo.videoplayer.** { *; }
-keep class com.google.android.exoplayer2.** { *; }
-keep class androidx.mediarouter.** { *; }
-dontwarn com.google.android.exoplayer2.**

# Keep embedded Node.js runtime plugin classes for single-app background server
-keep class io.capawesome.capacitorjs.plugins.nodejs.** { *; }

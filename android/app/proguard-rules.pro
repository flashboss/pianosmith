# Capacitor 6 + R8 full mode (AGP 8+).
# Keep annotations and reflective plugin/bridge members so release builds still start.

-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod, JavascriptInterface
-keepattributes SourceFile, LineNumberTable
-renamesourcefileattribute SourceFile

# Required below Capacitor 8.6: R8 full mode otherwise drops annotation types
# and Plugin.getPermissionStates() NPEs on first launch.
-keep @interface com.getcapacitor.** { *; }
-keep @interface com.getcapacitor.annotation.** { *; }

-keep class com.getcapacitor.** { *; }
-keep class com.pianosmith.app.** { *; }

-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

-keep public class * extends org.apache.cordova.* {
    public <methods>;
    public <fields>;
}

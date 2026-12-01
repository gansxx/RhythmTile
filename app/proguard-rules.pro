# Keep WebView JS bridges and app classes intact
-keep class com.rhythmtiles.app.** { *; }
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

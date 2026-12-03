package io.neonguandan.game;

/** The game uses responsive Chromium 105+ :has and 108+ viewport units.
 * A valid Android API level alone does not establish a capable WebView. */
final class WebViewCompatibility {
    static final int MIN_CHROMIUM_MAJOR = 108;
    private WebViewCompatibility() { }

    static boolean supported(String versionName) {
        if (versionName == null || !versionName.matches("[0-9]+(?:\\.[0-9]+)*")) return false;
        String first = versionName.split("\\.", 2)[0];
        try { return Integer.parseInt(first) >= MIN_CHROMIUM_MAJOR; }
        catch (NumberFormatException invalid) { return false; }
    }
}

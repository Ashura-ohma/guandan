package io.neonguandan.game;

/** Byte-for-byte local resource allowlist, with no URI normalization or file access. */
final class ResourcePolicy {
    private static final String PREFIX = NavigationPolicy.ORIGIN + "/assets/www/";
    private static final String[] NAMES = {
        "index.html", "style.css", "game.js", "engine.js", "audio.js", "hand-layout.js", "art_lantern_hall.webp", "art_avatars.webp", "art_felt.webp", "art_bamboo_hall.webp","voyage.js","voyage-ui.js","voyage.css","art7_hero.webp","art7/cast-left.webp","art7/cast-partner.webp","art7/cast-right.webp","art7/table.css","palette8.css","table8.css","art8_sunlit.webp","palette10.css","art10/orbit-hero.webp","art10/orbit-cast.webp","feel10.css"
    };

    private ResourcePolicy() { }

    static String assetName(String url, String method) {
        if (!"GET".equals(method)) return null;
        for (String name : NAMES) {
            if ((PREFIX + name).equals(url)) return name;
        }
        return null;
    }
}

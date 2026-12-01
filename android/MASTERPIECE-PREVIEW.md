# 星曜掼蛋 6.0 匠心集成体验｜Release evidence

| Item | Value |
|---|---|
| Android package | io.neonguandan.masterpiecepreview |
| version name / code | 6.0.0-masterpiece-preview / 131 |
| APK | neon-guandan-masterpiece-preview-6.0.0.apk |
| Installation API | Android 8.0+ (API 26), target API 35 |
| Required runtime | Enabled Android System WebView Chromium 108+ |
| Network permission | None |
| Real-device verified | False (emulator is distinct from physical device) |

The 6.0 package is independently installable and preserves all historical production/preview packages, including 5.0. It starts its own local profile; other apps' private saves are not silently migrated. The temporary CI signing key is discarded and its later regeneration cannot upgrade the same package. A separate package name exactly prevents Android from overwriting an older install. Preserve previous APKs and local progress.

## Build and independent public certificate pin

Obtain the exact previous 5.0 public signer SHA-256 from its actual verified Android SDK release evidence. Set MASTERPIECE_PRIOR_HERITAGE_SHA256 to that lowercase fingerprint (this is public, not a private key; no placeholder is accepted). The builder checks it before any key creation and refuses to sign with any known prior production/preview certificate, including this 5.0 pin.

Use official Android SDK platform 35/build-tools 35.0.0 and Java 21.

    export MASTERPIECE_PRIOR_HERITAGE_SHA256=ACTUAL_VERIFIED_5_0_PUBLIC_SHA256
    bash android/build-masterpiece-preview.sh

CI verifies actual Android v2/v3 signatures, package ID/version/label, compiled manifest flags, no Android permission, resource/DEX structure and exact package payload. Release JSON and bundle index cover every intended sidecar (including optional idsig), reject duplicate evidence keys, and bound package sizes. All unchanged source assets must be byte-identical to the packaged bytes. Only the specifically documented offline CSP/Chinese storage wording and CSS shell additions are allowed transformations; source-mode verifies both against original checked-out bytes. Detached mode checks unchanged source/bundle digest equality, but cannot independently reconstruct transformed source or substitute for actual SDK signature verification.

For a detached downloaded artifact, obtain the trusted CI build pins separately:

    python3 android/verify-masterpiece-preview.py PATH/TO/BUNDLE --download-only \
      --expected-head HEAD_SHA --expected-certificate PUBLIC_CERT_SHA \
      --expected-apk-sha256 APK_SHA --expected-bundle-index-sha256 INDEX_SHA \
      --expected-prior-heritage-certificate ACTUAL_VERIFIED_5_0_PUBLIC_SHA256

Add --sdk with official AAPT/APKSIGNER to independently check the actual APK signature/permissions/manifest. The ZIP digest from trusted CI upload is another independent transport pin. The bundle index itself is consistency evidence, not a signature; verify the trusted detached digest. Use the final bundle-index digest printed after the actual SDK report is staged, not the initial staging index.

## Native QA distinctions

The native CI job verifies the exact APK pinned by the build job, launches a new isolated KVM-backed Android emulator, then checks actual offline launch, physical touch, 27-card hand, real hint/play, portrait→landscape, force-stop/relaunch, exact pack-distinct restored hand, large system font and notification panel interruption. A target-app ANR or fatal runtime error fails native QA. If KVM is absent, the output explicitly reports NOT_RUN; infrastructure/setup errors are failures, not gameplay passes. Older provider fallback is a separate --compatibility-only mode on an isolated legacy AVD; it never marks gameplay verified. Real physical device verification remains false.

## Optional owner-managed preview key

Long-term signing material belongs only with the owner. The builder accepts only a dedicated 6.0 PKCS12 keystore, alias masterpiece-preview, and owner-only password file outside the repository; set MASTERPIECE_SIGNING_KEYSTORE, MASTERPIECE_SIGNING_PASSWORD_FILE, and MASTERPIECE_SIGNER_SHA256 to the dedicated cert's public pin. Owner-managed key inputs are rejected in GitHub PR CI. Never print or upload private keys/passwords. A new owner-managed key cannot replace an existing ephemeral-signed installation with the same package identity; choose the installation route deliberately.

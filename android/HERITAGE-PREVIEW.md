# 星曜掼蛋 5.0 传承体验｜Release evidence

This release is an independent offline Android preview, not an update to any previous delivery.

| Item | Value |
|---|---|
| Android package | `io.neonguandan.heritagepreview` |
| version name/code | `5.0.0-heritage-preview` / `81` |
| APK | `neon-guandan-heritage-preview-5.0.0.apk` |
| Supported API | Android 8.0+ (API 26), target API 35 |
| Network permission | None |
| Native-device verification | False until a separate real-device verification exists |
| Emulator verification | A separate native evidence artifact; PASS only after actual install, offline launch, touchscreen play, rotation and process-stop/resume |

Previous production, club, studio and collectors packages remain unchanged and able to coexist. 5.0 starts a separate local profile and does not silently migrate another application's private save. Never uninstall the previous preview for 5.0. A CI ephemeral-signed preview cannot be upgraded in place after its private key has been discarded; Android enforces that rule. The new package identity prevents 5.0 from overwriting a previous release.

## Build and verification

Use official Android SDK (platform 35/build-tools 35.0.0) and Java 21. From a clean checkout:

```sh
bash android/build-heritage-preview.sh
python3 android/verify-heritage-preview.py android/build/heritage-preview
```

CI verifies both the exact online-workflow source head and actual offline APK with the Android tooling. The detached index binds every evidence file (including optional signature sidecar) by bytes and SHA-256. It is not itself a signature or independent source of trust: compare the original trusted CI artifact ZIP digest or the final separately recorded index SHA-256 from CI. The first SDK verification captured in `verification.txt` checks the exact APK; after that report is copied in, the final index and detached evidence are re-verified and its final digest is printed. The initial verification report's index digest refers to the placeholder staging set; use the final digest printed by the second verification or the trusted uploaded ZIP digest.

For an already downloaded bundle with independently obtained trusted pins:

```sh
python3 android/verify-heritage-preview.py PATH/TO/BUNDLE --download-only \
  --expected-head HEAD_SHA --expected-certificate PUBLIC_CERT_SHA \
  --expected-apk-sha256 APK_SHA --expected-bundle-index-sha256 INDEX_SHA
```

Add `--sdk` and configure `AAPT` and `APKSIGNER` to independently recheck the actual APK's signatures, platform metadata and permissions. Without `--sdk`, detached verification proves digest consistency and matching recorded Android SDK evidence, not cryptographic verification of the signature itself.

The SDK emulator job downloads and verifies the artifact, pins its APK digest and uses an isolated Android 35 AOSP image. If KVM is absent the job explicitly reports NOT_RUN, never a pass. If provisioning fails or a booted emulator fails gameplay checks, the job fails. Real-device validation is not asserted by the emulator.

## Optional durable owner-held signing

Do not regenerate or transfer a production key. Keep the owner's dedicated 5.0 PKCS12 key, alias `heritage-preview`, and password file outside the repository, with access restricted to the owner. For an owner already holding that key:

- Set `HERITAGE_SIGNING_KEYSTORE` to the private file path.
- Set `HERITAGE_SIGNING_PASSWORD_FILE` to the private password file path.
- Set `HERITAGE_SIGNER_SHA256` to the key's independently established public SHA-256 certificate fingerprint.

The build rejects signing files inside the checkout, permissions beyond owner, old production or previous preview certificate fingerprints, and all owner-managed key input in GitHub PR CI. It checks the actual certificate before signing, and never adds keys or passwords to the output artifact. Long-term key creation, storage and backups remain the owner's responsibility. Using a new permanent key does not permit upgrading any previously ephemeral-signed artifact under the same package name: choose its first installation with care.

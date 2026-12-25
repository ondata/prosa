---
type: Playbook
title: Publishing a release on Google Play, by hand
description: After the GitHub release, take the app bundle that CI built and signed and send it through Play Console, internal testing first and then production.
tags: [google-play, release]
timestamp: 2026-12-25
---

# What this is

The way a new version of Prosa reaches Google Play, after the usual [release](workflow.md#release) on GitHub: CI builds and signs the app bundle, the maintainer uploads it by hand ([Upload Play releases by hand or from CI?](https://github.com/ondata/prosa/issues/390)). Not every version goes: only the latest GitHub release, when Play has no review in progress. How the account was opened is in [Google Play developer account](play-console-account.md); the decisions behind signing, protection and the forms are in the map [Map: publish Prosa on the Google Play Store](https://github.com/ondata/prosa/issues/292).

Up to 0.19.0 the bundle was built on the maintainer's PC.

# What you need

- The GitHub release of the same version already done: version, versionCode and the F-Droid changelogs (`fastlane/metadata/android/{en-US,it}/changelogs/<versionCode>.txt`) are reused here.
- The **upload key**, `%USERPROFILE%\.android\prosa-upload.jks`, alias `upload`, and its password in `%USERPROFILE%\.android\prosa-upload.password.txt`. Both stay outside the repository; CI has them as the secrets `PLAY_UPLOAD_KEYSTORE_BASE64` and `PLAY_UPLOAD_KEYSTORE_PASSWORD`. If the key leaks, Google replaces it (App signing → Request upload key reset). It is not the Prosa key (`prosa-release.jks`): Google holds a copy of that one and signs the APKs Play delivers with it, so they carry the same certificate as GitHub and F-Droid.
- Play Console open on the onData account (apps@ondata.it), app Prosa.

# Steps

1. **Download the bundle** that the [APK workflow](../.github/workflows/apk.yml) built and signed on the tag. It is the artifact `google-play` of that run, kept for 90 days, not a file of the release:

   ```powershell
   $run = gh run list -R ondata/prosa --workflow apk.yml --branch v<version> --limit 1 --json databaseId --jq '.[0].databaseId'
   gh run download $run -R ondata/prosa -n google-play -D $env:USERPROFILE\.android\play\<version>
   ```

   It holds `prosa-<version>.aab` and `play-notes.txt`, the release notes for Play. The workflow has already checked that the bundle is signed with the upload key.

   If the artifact is not there, the bundle failed: the workflow ends well all the same, because the APK is out, with an error among its annotations. Then [build it on the PC](#build-the-bundle-on-the-pc).

2. **Internal testing.** Play Console → Test and release → Testing → Internal testing → Create new release.
   - Upload `prosa-<version>.aab`. Play reads version name and versionCode from it.
   - Under the bundle, check "Automatic protection: None". It is off for the whole app ([Keep Play's automatic protection off in production?](https://github.com/ondata/prosa/issues/391)): if a bundle shows it on, delete it and turn the switch off again under Protected with Play.
   - Release notes: paste `play-notes.txt`, the two F-Droid changelogs, each inside its language tag.
   - Next, Save, and publish to the testers (the list "Prosa maintainer"). The only warning so far is the missing native debug symbols: it can be ignored.

3. **Check on the phone**, from the account in the tester list: the Play Store offers the update; after it, Prosa keeps history and settings and About shows the new version.

4. **Production.** Test and release → Production → Create new release → Add from library → the bundle just tested. Same release notes as step 2. Next, then Save: the release waits in Publishing overview.

   **The first version with Read aloud (#358) only**: it has a foreground service of type `mediaPlayback`, and Play asks to [declare it](https://support.google.com/googleplay/android-developer/answer/13392821) in App content before the release can go out: use case *Media playback*, what it does, and a link to a video that shows a person starting the reading from the menu and the voice going on with Prosa in the background: <https://ondata.github.io/prosa/video/read-aloud.mp4>, recorded with 0.19.0. No page of the site links to it; do not remove it while the declaration uses it. To record it again: `scrcpy --audio-source=playback --audio-codec=flac --crop=1080:2272:0:152 --record=read-aloud.mkv` (the crop leaves out the status bar, with its notifications, on a Pixel 9a), then `ffmpeg -i read-aloud.mkv -c:v libx264 -pix_fmt yuv420p -c:a aac -movflags +faststart read-aloud.mp4`. With the default audio source the voice came out in pieces. Then listen to it, or transcribe it: the volume alone does not tell.

5. **Send for review.** Publishing overview → Send changes for review. Managed publishing is off, so the version goes out as soon as Google approves it. This step is the maintainer's.

# Build the bundle on the PC

The way out when CI is broken, or when a version must go out at once. It needs the same build tools as [Build and install](build-and-install.md): JDK 17, Android SDK and NDK.

1. **Build the app bundle**, in PowerShell from the repository root, on the commit of the tag:

   ```powershell
   $env:JAVA_HOME = 'C:\Program Files\Java\jdk-17'
   npm.cmd run build
   npx.cmd tauri android build --aab --target aarch64
   ```

   This works on a checkout that has already built Prosa once, as the maintainer's PC has. On a fresh checkout `npm.cmd run build` fails: its licence list (`scripts/licenses.mjs`) asks Gradle for `tauri.settings.gradle`, which Tauri writes only during its first build. Run first, once, the first pass of the [APK workflow](../.github/workflows/apk.yml):

   ```powershell
   '{"build":{"beforeBuildCommand":"tsc && vite build && vite build -c vite.extract.config.ts"}}' | Set-Content $env:TEMP\prosa-first-pass.json
   npx.cmd tauri android build --aab --target aarch64 --config $env:TEMP\prosa-first-pass.json
   ```

   The settings go in a file because `npx.cmd` passes through `cmd.exe`, which drops the quotes of a JSON written on the command line and splits it at `&&`.

   The bundle is `src-tauri\gen\android\app\build\outputs\bundle\universalRelease\app-universal-release.aab`. Copy it out of the build folder, for example to `%USERPROFILE%\.android\play\prosa-<version>-unsigned.aab`.

2. **Sign it with the upload key.** `jarsigner` asks for the password: copy it from `prosa-upload.password.txt`.

   ```powershell
   cd $env:USERPROFILE\.android\play
   & "C:\Program Files\Java\jdk-17\bin\jarsigner.exe" -keystore ..\prosa-upload.jks -signedjar prosa-<version>.aab prosa-<version>-unsigned.aab upload
   & "C:\Program Files\Java\jdk-17\bin\keytool.exe" -printcert -jarfile prosa-<version>.aab
   ```

   `keytool` must show `CN=Prosa upload, O=onData, C=IT`, SHA-256 `EA:8C:47:A7:AA:4C:35:5C:33:5F:32:0F:BA:35:7F:B5:6F:39:67:F1:39:2A:52:C8:79:51:5C:CF:F8:01:DE:CC`. A bundle signed with another key is refused by Play.

3. **Write the release notes** for step 2 above: the two F-Droid changelogs, each inside its language tag:

   ```
   <en-US>
   ...text of en-US/changelogs/<versionCode>.txt...
   </en-US>
   <it-IT>
   ...text of it/changelogs/<versionCode>.txt...
   </it-IT>
   ```

# When something is not right

- "You must add a full description" or "Your app can't be published yet", in the production preview: a step in the Dashboard is not complete, often the store listing left as a draft. Store listing → Next → Save, not Save as draft.
- Changing the store listing (texts, images) also goes through review: Save, then Send changes for review.
- The store listing declares the icon and the feature graphics as made with AI; a new image made with AI needs the same label (Store listing → Review → Label AI-made assets).

---
type: Reference
title: What Play's automatic protection does to the Play copy of Prosa (issue #389)
description: What the installer check that Play adds under "automatic protection" changes in the APK Play delivers, how it meets our GitHub and F-Droid APKs, and how it is turned off, from Google's documentation read on 2026-12-16.
tags: [google-play, automatic-protection, play-integrity, signing, distribution, research]
timestamp: 2026-12-16
---

# What does Play's automatic protection do to the Play copy of Prosa? (issue #389)

Researched 2026-12-16. All sources were read on that date. I quote the help pages from their text, fetched raw with curl, not from a summary. Google's pages carry no date.

Labels used below:

- **Verified:** a Google page says it, quoted.
- **Inference:** my own reasoning from verified facts. No page says it.
- **Unknown:** no page I read says it. It needs a test in Play Console or on a phone.

## Which pages count

- [1] "Prevent unauthorized redistribution with automatic protection and prompt users to get your app on Google Play" (answer 10183279) is the **current** page. It sits in the current "Protect your app" navigation, and it uses the new "Protected with Play" menu.
- [2] "Prevent unauthorised modification and redistribution with installer check" (answer 15621622) still refers to the old "App integrity" page. It is not in that navigation. I treat it as **probably superseded**: where it differs from [1], [1] wins. Some details appear only in [2], and I mark them "[2] only".
- [5] The fraud-prevention page on developer.android.com says the whole feature "is only available to select Play Partners at this time". [1] limits that restriction to anti-tamper protection and device check. Play Console showed automatic protection on for Prosa, a non-partner app, so [5] looks **stale**.
- "Get automatic protection support" appears in the help navigation, but it does not lead to an article I could fetch. It looks like a contact form. **Not read.**

## Short answer

1. **Play changes the code of the copy it delivers.** "Automatic protection requires Google Play to create modified APKs and sign them on your behalf" [1]. With protection on, the delivered APK does not match our AAB, and the signature is not the only difference. The injected code runs "at runtime when your app is opened" [1]. Google also strengthens it over time, so "new releases will automatically get the latest" version [1]. What gets added changes from one release to the next, and we don't control it.
2. **For Prosa, only the installer check applies.** Anti-tamper protection and device check are "only available to select Play partners" [1]. Their criteria are consumer spend of $25,000 a month or more, or 1,000,000 monthly active users in a sensitive category, or membership in a Play program [1]. Prosa meets none of them.
3. **Sideloading.** When someone runs the Play copy obtained elsewhere, "they'll be prompted to get your official app from Google Play" [1]. Prosa's minSdk is 29 (`tauri.conf.json`). The minimum API level in the docs is 24 [1] or 23 [2], so both cover every device Prosa supports. It "works offline", but "installer checks periodically require a data connection if the Play Store app on the device has been offline for a prolonged period" [1].
4. **Our own APKs are what Google warns against.** "If you publish unprotected versions to open tracks, or through other channels outside Google Play, your app protection will no longer work" ([2]; [1] says the same for anti-tamper protection). Our GitHub and F-Droid APKs are exactly that: the same app, signed with the same certificate, without the check. Protection cannot stop anyone getting a working Prosa outside Play, and that is by our own design.
5. **Signing.** Play App Signing is required [1]. Supplying our own key is still Play App Signing, because Google signs the delivered APKs either way. **Inference:** protection should work with our key, but no page says so for a supplied key. **Unknown:** any interaction with quantum-ready hybrid signing or key rotation. No page links the two.
6. **Turning it off.** Off is documented **per release**: "Turn off protection for this release [...] The next time you upload a release, the release will receive automatic protection again" [1]. No page documents an app-wide off switch, and none sets a deadline for the per-release choice. "No deadline is documented" is not the same as "there is none".

## 1. What code Play adds, and when

**Verified.**

- What is added: "Automatic protection can add a Google Play installer check to your app's code that happens at runtime when your app is opened. If the installer check fails, users will be prompted to get your app on Google Play." [1]
- What the check looks at ([2] only): "Installer checks add a Play licence check to the app's code to check if the user account accessing the app is installed (licensed) from authorised sources. If it isn't, the user is prompted to get the app through a custom store listing."
- When it is added ([2] only): "Google Play will automatically add protection when you create each release ready for distribution to devices." [1] says only that Play must "create modified APKs and sign them on your behalf".
- Which builds get it: "Google Play will automatically deliver protected builds across all tracks: internal testing, closed, open, and production." [1] "When uploading your app to internal app sharing, protection is not applied." [1]
- Where to see it ([2] only): "You can see the protection status on the Details tab of App bundle explorer."
- It changes code: code transparency for app bundles is incompatible "because integrity protection involves modifying the code" ([2]; [1] states only the incompatibility). The code transparency page agrees: "Apps using anti-tamper protection or any other service that makes code changes after the code transparency file is generated will cause the code transparency verification to fail" [6]. [2] adds that such bundles "will be rejected".
- It replaces the old licensing library: "Automatic protection replaces the need to use the Play Licensing library." [1] Prosa doesn't use that library.
- Android Developers Blog, October 2025 [7]: "Turn it on and Google Play will automatically add an installer check to your app's code, with no developer integration work required. If your protected app is redistributed or shared through another channel, then the user will be prompted to get your app from Google Play."

**Does the delivered APK match our AAB apart from signatures?**

- With protection: **no**. That follows from the verified "modified APKs" and "modifying the code".
- Without protection: Play still builds split APKs from the bundle, so the files are not our universal APK in any case. I did not research whether the code inside them is byte-identical to the AAB. **Unknown.**

**Unknown.** Exactly what the check tests: the installer of record, the entitlement of the signed-in account, or both. [2] speaks of a licence check on "the user account". Mapping that onto the Play Integrity API's `appLicensingVerdict` ("installed or updated your app from Google Play", [8]) is tempting, but no page says it is the same mechanism.

## 2. When the Play copy is installed from another source

**Verified.**

- The user is prompted to get the app from Play. Tapping the prompt opens the store listing, "where they can tap on the install (or buy or update) button to get your app from Play so that the app is added to the user's Play library" [1].
- The listing those users see can be customized with a custom store listing whose URL keyword is `playintegrity` [1].
- What it is for ([2] only): "Increase users receiving official updates by prompting users who sideload the unmodified Play version of your app to get the official version". The same page has a second aim, for paid apps, which does not apply to Prosa.
- It is not a guarantee: "The installer check does not guarantee prevention of all cracking, piracy, repackaging and redistribution." [2]
- Android versions: minimum API 24 [1]. [2] says API 23. Prosa's minSdk of 29 makes the difference moot.
- Offline: see Short answer, item 3 [1].

**Unknown.**

- Whether the prompt can be dismissed so the app keeps running, or whether it blocks the app. [1] says "prompted"; for the anti-tamper case only, it says "or the app will not run".
- What happens on a device with no Play Store, or with a third-party Play client such as Aurora Store. Its downloads come from Play's servers, so they would presumably be the protected copy.
- How long "prolonged period" offline is.

## 3. Our own APK and the Play copy updating each other

**Verified (platform rules, [3]).**

- Android accepts an update when the application ID is the same, the signing certificate is the same (or has valid proof of rotation), and the version code is equal or higher. "There is no built-in prevention against different installers updating an app when the updates have the same signing certificate and the same or higher version code."
- Play updates an installed app only if, among other conditions, "the app is part of the user's library": "any active Google Account on the device has previously acquired the app by tapping the install or purchase button on Google Play" [3].

**Inference.**

- **GitHub or F-Droid APK installed over a Play install:** our APK contains no injected check, so after the update nothing prompts. Automatic protection plays no part in this direction. What can still block it is signing: see #294 and #301 on hybrid signing.
- **Play copy installed over a GitHub or F-Droid install:** Play offers the update only if the app is in the user's Play library [3]. A user who taps Install on Play gets the protected copy and, by that tap, the app in their library. I would expect the check to pass then. **Unknown** whether it does.
- **The real case where the prompt shows:** someone copies the APK that Play delivered (from a phone, a mirror site or a store client) to a device whose account never got Prosa from Play.

**Unknown.** Whether Play installs with Android 14's update ownership, which makes other installers need user action to update the app [9]. That API exists; no page says that Play uses it. The question is separate from automatic protection.

## 4. Play App Signing, our own key, hybrid signing

**Verified.**

- "Automatic protection requires Google Play to create modified APKs and sign them on your behalf, so you must: Use Play App Signing. Publish with Android App Bundles." [1]
- The Play App Signing page lists automatic protection among the services that signing unlocks: "By letting Google sign the optimized distribution APKs generated from your app bundles, you gain access to valuable services like automatic protection" [4].
- New apps are enrolled by default in "quantum-ready, hybrid signing with Google-generated keys" [4]. With a self-hosted Cloud KMS key, "Advanced optimizations, certain Play enhancements, and security features such as quantum-ready hybrid signing may not be available" [4]. That is a different setup from uploading a copy of our key to Google, and Prosa will not use it.

**Inference.** A key we supply still means Google signs, so the stated requirement is met. No page says that protection works, or doesn't, with a supplied key.

**Unknown.** Any interaction with hybrid signing or key rotation. Protection changes the code and then signs; hybrid signing decides which keys sign. No page ties them together. The #301 test can check both at once (see "What would settle the unknowns").

## 5. Turning it off, what is lost, eligibility

**Verified.**

- On, at app level: on the Protected with Play page, "scroll to Automatic protection, and click Get started. Turn on Automatic protection and click save" [1]. Or from the "app bundle enhancements" section when creating a release [1][10].
- Off, per release: "When preparing your release, expand the app bundle enhancements section and click on the info button next to automatic protection. Select Turn off protection for this release. Save your changes. The changes will be applied to this release. The next time you upload a release, the release will receive automatic protection again." [1]
- Google advises against it: "We recommend that you do not promote unprotected versions to open tracks or production." [1]
- Unprotected Play-signed APKs can be obtained in two ways: "use the Play Developer API to fetch unprotected app versions", or "create a new release (for example in a test track) with automatic protection turned off for that release before uploading your app bundle", then use the Downloads tab [1].
- Eligibility: the installer check needs Play App Signing, an AAB and API 24 or higher [1]. Prosa meets all three. Anti-tamper protection and device check are for select partners only [1], and Prosa does not qualify.
- The status badge: the Protected with Play page grades an app "Default", "Good" or "High" by how many groups of services it uses [11]. Turning automatic protection off presumably lowers the badge. That is cosmetic; no page ties the badge to ranking or policy.

**Unknown.**

- Whether there is an app-wide off switch, as opposed to turning it off for every release. The Console shows a "Manage" link [1], but no page says what it offers.
- Whether a release already processed with protection can later be served unprotected.
- Whether protection is on by default for new apps. The Create app form and the Console showed it on for Prosa, but no help page I read says it is a default. The pages only describe turning it on.
- A deadline: none is documented. Unlike changing the app signing key, which closes once a release reaches open testing or production [4], the per-release choice is described with no time limit.

**What turning it off loses, for Prosa (inference from the above):**

- The prompt shown to people running a copied Play APK without a Play entitlement.
- Nothing else that applies to us. Anti-tamper protection and device check were never available, and we don't use Play Licensing.

**What keeping it on costs (verified facts, applied to Prosa):**

- The Play copy runs code we did not write and cannot inspect. It changes over time, and Google warns it may cause crashes ("You may notice an increase in crashes" [1]).
- Code transparency becomes impossible.
- Each release needs testing on Play's protected build, as [1] recommends.

## Facts for the keep-or-turn-off decision (no decision here)

- Our unprotected GitHub and F-Droid APKs, same certificate and package, are the case where Google says protection "will no longer work" [2]. The check cannot keep Prosa inside Play, and that is not something we want.
- What remains is the prompt for people who copy the Play APK itself.
- Prosa is free, open source and reproducible. Its Play copy would contain Google code that is not in our sources [1][2]. People who check Prosa's code against its source cannot do so for the Play copy.
- Off is documented per release: the next upload is protected again [1]. **If it stays on at app level, every first upload to any track is protected unless it is turned off for that release when the release is prepared.**
- The current help page has no step to "turn off" the whole feature. Whether the Console has one is an open question.

## What would settle the unknowns

Upload the AAB to internal testing (the same step #301 needs), once with protection and once without. Then, for each build:

1. In App bundle explorer, read the protection status on the Details tab [2].
2. Download the device APKs from the Downloads tab [4].
3. Run `apksigner verify -v --print-certs` on them, to see the signers and whether a v3.2 block is present (#301).
4. Unzip both builds and diff the `classes*.dex` and `lib/` files against our build. That shows what the check adds.
5. On a phone, install the protected APK with `adb install-multiple` (no Play entitlement), and record what the prompt does: dismissable or blocking, online and offline.
6. Install our GitHub APK over a Play install, and the reverse.

# Citations

1. Play Console Help, "Prevent unauthorized redistribution with automatic protection and prompt users to get your app on Google Play", <https://support.google.com/googleplay/android-developer/answer/10183279?hl=en>, read 2026-12-16.
2. Play Console Help, "Prevent unauthorised modification and redistribution with installer check" (probably superseded), <https://support.google.com/googleplay/android-developer/answer/15621622?hl=en-GB>, read 2026-12-16.
3. Android Developers, "App updates", <https://developer.android.com/google/play/app-updates>, read 2026-12-16.
4. Play Console Help, "Use Play App Signing", <https://support.google.com/googleplay/android-developer/answer/9842756?hl=en>, read 2026-12-16.
5. Android Developers, "Secure the environment" (fraud prevention), section "Automatic integrity protection", <https://developer.android.com/security/fraud-prevention/environment>, read 2026-12-16.
6. Android Developers, "Code transparency for app bundles", <https://developer.android.com/guide/app-bundle/code-transparency>, read 2026-12-16.
7. Android Developers Blog, "Stronger threat detection, simpler integration: Protect your growth with the Play Integrity API" (October 2025), <https://developer.android.com/blog/posts/stronger-threat-detection-simpler-integration-protect-your-growth-with-the-play-integrity-api>, read 2026-12-16.
8. Android Developers, "Integrity verdicts", <https://developer.android.com/google/play/integrity/verdicts>, read 2026-12-16.
9. Android Developers reference, `PackageInstaller.SessionParams.setRequestUpdateOwnership`, <https://developer.android.com/reference/android/content/pm/PackageInstaller.SessionParams#setRequestUpdateOwnership(boolean)>, read 2026-12-16.
10. Play Console Help, "Prepare and roll out a release", <https://support.google.com/googleplay/android-developer/answer/9859348?hl=en>, read 2026-12-16.
11. Play Console Help, "Use Protected with Play to protect your app and your users", <https://support.google.com/googleplay/android-developer/answer/13857328?hl=en>, read 2026-12-16.

# The Android app

`Money` is a small native Android app around the client: one screen holding a WebView that loads the production app, keeps its session, and updates itself from this repository's GitHub releases. It is for the two people who use the app, installed by sideloading. There is no Play Store and nothing from Google's services in it.

What it does not do: it bundles no copy of the client (a deploy of the server reaches an open app at its next change of screen), keeps no bank data of its own (the client already keeps none on the device, [app.md](app.md)), sends no notifications, uploads and downloads no files, and works only online.

## What it is made of

```text
android/
  toolchain.sh        fetches this repository's own JDK and Android SDK
  loadenv.bash        puts them first on PATH, for one shell
  app/                the one module
    src/main/kotlin/  MainActivity, Web (the WebView and its client),
                      update/ (UpdatePolicy, Updates, InstallReceiver)
    src/test/kotlin/  the JVM unit tests
  gradle/             the wrapper, and verification-metadata.xml
```

- **In the APK: Kotlin's standard library, and nothing else.** No AndroidX: with `minSdk` 34 (Android 14) the platform has every API the app uses, `OnBackInvokedDispatcher`, `WindowInsetsController`, `PackageInstaller`, `org.json` and `HttpURLConnection` among them.
- **To build:** Gradle and the Android Gradle Plugin (AGP), which compiles Kotlin itself. The Kotlin Gradle plugin is on the build's classpath only to choose the Kotlin version (2.5.0): the one AGP 9.5.3 brings uses a Gradle API that is deprecated, and every build would warn about it. To test: JUnit 4 and `org.json:json` (Android's own `org.json` is a stub on the JVM). Neither ships.
- **Pinned.** The wrapper's distribution by `distributionSha256Sum`, its jar by `toolchain.sh`, and every artifact Gradle downloads by `gradle/verification-metadata.xml`, the counterpart of `package-lock.json`'s integrity hashes. A changed or unknown artifact fails the build.
- **`applicationId`: `io.github.branneman.money`,** permanent: changing it makes a new app, and its people log in again. A debug build is `io.github.branneman.money.debug`, so both install side by side.
- **The page is the whole screen, and the shell draws nothing over it.** No title bar: a header, with the menu, is the client's to draw. The system bars are transparent, and the window's background shows under them: under the status bar the colour of the client's top bar, in both themes, with light icons, so the strip reads as part of the calculator's body; under the navigation bar the page's ground, with icons that follow the theme. The status bar's strip is as high as the top inset, a display cutout included. The shell draws no animation of its own either, so any there are come from the client: the WebView does not stretch when pulled past its end, the error view's button changes colour on a press with no ripple, the one dialog appears without a fade, and back is always the app's, so the system's predictive back animation never plays. What Android itself animates, opening the app from the launcher and a toast, stays.
- **Its colours are the client's** ([visual-design.md](visual-design.md)), in `res/values/colors.xml` and `res/values-night/colors.xml`: the ground and the ink for the padding under the system bars and the error view, the field edge and the panel for the error view's button, and the bar. A change of value in `client/src/styles/tokens.css` is made here too.
- **The launcher icon is the mark**: an adaptive icon (`res/mipmap-anydpi/ic_launcher.xml`) with a transparent background, so only the yellow `=` key shows on the home screen, with no tile around it, and the key filling the safe zone as its foreground (`ic_launcher_foreground.xml`, the web's `icon.svg` scaled up), and the key's outline and its `=` as the monochrome layer for themed icons (`ic_launcher_monochrome.xml`). All three are hand-written vector XML.
- **SDK levels:** `minSdk` 34, the oldest phone it is meant for; `compileSdk` and `targetSdk` 37, kept at the newest stable release, since installing updates silently requires a recent `targetSdk` and the requirement rises with each Android release.

## The toolchain

The JDK, the SDK and Gradle's home (its caches and the wrapper's distribution) belong to this repository, under `android/.toolchain/<platform>/`, gitignored. Nothing is installed system-wide, Android Studio is not needed, and nothing in `~/.gradle` applies: a `gradle.properties` there that sets `org.gradle.java.home`, as Android Studio's setup may, would otherwise override the repository's JDK.

```sh
android/toolchain.sh     # once, and after a version in it changes
. android/loadenv.bash   # in each shell that builds: JAVA_HOME, ANDROID_HOME, GRADLE_USER_HOME, adb
```

`toolchain.sh` downloads Temurin 21 and the SDK's packages (platform-tools, the platform, the build-tools) at the versions written in it, refuses any file whose SHA-256 is not the one pinned there, and writes `android/local.properties`. A second run downloads nothing. It runs on macOS on Intel and on Linux on x64 (CI); another platform needs its own pins.

It does not use `sdkmanager`. Since the command-line tools 24.0, `sdkmanager` hands over to the "Android CLI", which downloads itself into `~/.android`, unpinned, and sends usage metrics. So the script fetches each package's archive from Google's repository itself, as `sdkmanager` would. To move a package to a newer version, take its archive's name and SHA-1 from `https://dl.google.com/android/repository/repository2-3.xml`, download it, check the SHA-1, and pin the archive's SHA-256. The build names any build-tools it is missing.

**One adb server per machine.** adb runs a single server, on port 5037, for every checkout and every SDK. Another project's adb of a different version restarts it when you switch, which drops wireless pairings. Nothing breaks.

## Developing

The debug build loads `http://localhost:8080`, the development server, through `adb reverse`, as [app.md](app.md) describes for phones. Cleartext is allowed to `localhost` in the debug build only; a release build allows none.

```sh
npm run dev                          # in one terminal: the client and the server
. android/loadenv.bash
adb reverse tcp:8080 tcp:8080        # the phone's localhost:8080 is the computer's
cd android && ./gradlew installDebug
```

Log in with a fixture login from [app.md](app.md). The session cookie is `Secure` and `__Host-`, which the WebView keeps on `http://localhost` as Chrome does. To look inside the page, open `chrome://inspect` in Chrome on the computer; a release build cannot be inspected. A debug build never checks for updates.

The checks, which CI runs on every push (the `android` job):

```sh
cd android && ./gradlew test lint assembleDebug
```

`test` runs the JVM unit tests (the update decisions and the origin check). The pre-commit hook does not build the app; CI does.

**A warning fails the build.** Lint's warnings and the Kotlin compiler's are errors, so a passing build prints only Gradle's own lines, and a new warning is dealt with when it appears: fixed, or suppressed where it occurs with the reason beside it. Two are suppressed that way: JavaScript being on (the client is a JavaScript app, on our own origin only), and the layout's root not being a `<merge>` (its padding is set in code). Two checks are off for the whole app: a newer Gradle or AGP (`AndroidGradlePluginVersion`) and a newer library (`NewerVersionAvailable`). They fail on the calendar, not on the code: in December 2026 a Gradle release turned `main` red with nothing changed here, and an old commit would no longer build. Dependabot proposes newer versions instead. A failing lint prints its findings; it writes no report files. The build's configuration is cached (Gradle's configuration cache), so a second run starts at once.

### Changing a dependency

Dependabot proposes newer versions of Gradle, its plugins and the test library once a week, a week after their release ([`.github/dependabot.yml`](../.github/dependabot.yml)). Its pull request cannot write the verification metadata, so its CI fails until that is written again as below, on its branch.

Every Gradle artifact is in `gradle/verification-metadata.xml`. After changing AGP, Kotlin, Gradle or a test library, write it again from an empty cache, every task rerun (a task that is up to date resolves nothing, and its artifacts would be missing), on the Mac and on Linux, since some artifacts (aapt2) differ per platform and Gradle merges what each run adds:

```sh
# release tasks need a throwaway key: keytool -genkeypair -storetype PKCS12 ...
GRADLE_USER_HOME=$(mktemp -d) ./gradlew --write-verification-metadata sha256 --rerun-tasks \
  assembleDebug test lint lintRelease assembleRelease \
  -Pmoney.baseUrl=https://example.org -Pmoney.versionCode=10000 -Pmoney.versionName=1.0.0
```

and the same in an `ubuntu:24.04` container over a copy of the checkout, after `android/toolchain.sh`. Read the diff: every new entry is a new artifact.

## The release key

Every release is signed with one key, forever. Android installs an update only when it is signed by the key that signed the installed app, so losing the key means no update can ever be installed over the app again: both phones uninstall it, which also logs them out, and install a new one. The key never enters the repository; `*.p12`, `*.jks` and `*.keystore` are gitignored anyway.

Make it once, outside the repository:

```sh
. android/loadenv.bash
keytool -genkeypair -v -storetype PKCS12 -keystore ~/money-release.p12 \
  -alias money -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=Money"
```

It asks for one password; in a PKCS12 keystore the key's password is the same. Then:

- **Back it up twice:** the `.p12` file and its password in the password manager, and the file on an offline medium.
- **Note its certificate's fingerprint**, which identifies the app's signer, for instance to Google's developer verification: `keytool -list -v -keystore ~/money-release.p12 | grep SHA256`.

## The release environment and its secrets

The release workflow, `.github/workflows/android-release.yml`, reads its secrets from a GitHub environment, `android-release`, that only tags `android-v*` may use, so no branch's workflow can read them. Make it once:

```sh
gh api -X PUT repos/branneman/money/environments/android-release \
  -F 'deployment_branch_policy[protected_branches]=false' \
  -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST repos/branneman/money/environments/android-release/deployment-branch-policies \
  -f name='android-v*' -f type=tag
```

and its three secrets (the last two commands ask for the value):

```sh
base64 -i ~/money-release.p12 | gh secret set ANDROID_KEYSTORE_BASE64 --env android-release
gh secret set ANDROID_KEYSTORE_PASSWORD --env android-release
gh secret set MONEY_BASE_URL --env android-release         # https://<the app's host>
```

`MONEY_BASE_URL` is the production address. This repository is public and never names the host, so it is built into the APK from here. It must be `https://` and a host, nothing else, as in `https://money.example.org`; a trailing `/` is accepted and dropped, and the build refuses anything more.

## Releasing

From `main`, once the change is on the remote:

```sh
git tag android-v1.2.3
git push origin android-v1.2.3
gh run watch $(gh run list --workflow android-release.yml --limit 1 --json databaseId --jq '.[0].databaseId') --exit-status
```

The workflow refuses a tag whose commit is not on `main` and a tag that is not `android-vX.Y.Z` (no leading zeros, X at least 1, Y and Z at most 99). The version code is X·10000 + Y·100 + Z, so it always rises with the tag, and the workflow refuses one that is not above the latest release's. It runs the tests and lint, builds and signs the APK, checks its signature, writes `android-manifest.json`, and publishes both as a GitHub release marked latest. `scripts/android-release.ts` does the version arithmetic and writes the manifest.

Only native changes need a release. A change to the client is an ordinary deploy. An app that is open takes it at its next change of screen, and last night's data when it is first brought back after 06:00 (or at the next change of screen, if a sheet is open or something is being typed); a fresh launch loads it anyway, since the server sends `index.html` with `no-cache` and the hashed assets as immutable ([app.md](app.md), "A page that stays open catches up").

**A push to `main` redeploys the server**, even when it changes only `android/`, because every push to `main` publishes the image. Push Android work as any other: not while an `auth` or an `import --write` runs, and not around the nightly sync and backup.

## Installing on a phone, the first time

1. On the phone, open this repository's latest release in the browser (`github.com/branneman/money/releases/latest`) and download `money-X.Y.Z.apk`.
2. Open it. Android asks to allow the browser to install apps; allow it, install, and turn the permission off again if you like.
3. Open Money and log in. Proton Pass fills the login (see below).
4. When Money first finds an update, it explains that it installs its own updates and opens the setting "Install unknown apps" for itself; turn it on. This is asked once.

## How updates work

- **When:** at every launch, when the app starts afresh rather than coming back from the background, and when it comes back to the front if the last check is more than four hours old. A debug build never checks.
- **What:** it reads `android-manifest.json` from the latest release, which holds `versionCode`, `versionName`, `apkUrl` and `sha256`, and refuses it unless every field is exactly as expected and the APK is this repository's for that version. A higher `versionCode` than its own is an update.
- **Download:** to the app's cache, with the SHA-256 checked as it is written; a mismatch, or a download that breaks off, leaves nothing. Then the APK's signing certificate must be the running app's, and its package name the same.
- **Install:** when the app goes to the background, never while it is in use, through an installer session that asks for no tap. The installer replaces the app and ends its process; the next launch is the new version, still logged in, since the WebView's cookies survive an update.
- **When Android asks anyway:** if the installer wants a tap (it may on the first update after a sideload, or on some phones), the prompt is shown the next time Money is opened.
- **When it fails:** a short message, once per version and step (`manifest`, `download`, `checksum`, `signer`, `install`), and it tries again at the next check. The log (`adb logcat -s money-update`) holds the step and the version code, never an address.

## Proton Pass

The login form gives a password manager what it looks for: a form, labels, and `autocomplete="username"` and `autocomplete="current-password"`. In a browser, the Proton Pass extension fills it. In the app, Proton Pass is an Android autofill service, and the WebView passes it the fields and the page's domain. On the first installs (December 2026), Proton Pass filled the login in the release app, and in a debug build it offered to save the login after logging in, although that is a `fetch`, not a page load.

## Checking it by hand

On both phones, after an install:

1. Install fresh, log in, force-stop the app, open it again: still logged in.
2. Rotate the phone, and switch to another app and back: the page does not reload. (Two exceptions, on purpose: after a deploy that changes the client, the next change of screen loads a new page; and a page last loaded before 06:00 reloads when it is brought back.)
3. Move through several screens; back steps through them one at a time, then puts the app in the background, with no animation from the app; opening it again shows the same page, not reloaded. Pull the page past its top and its end: it does not stretch.
4. In a debug build, run `location.href = "https://example.org"` in `chrome://inspect`'s console: the page opens in the browser, and the app stays where it was. An `intent:` address shows "No app on this phone opens that link."
5. In aeroplane mode, launch the app: the error view, and Try again loads the app once the phone is back online.
6. Proton Pass fills the login in Firefox and Chrome, and in the app.
7. With v1 installed, publish v2, open the app and go to the home screen: it updates (silently, or with one prompt the next time it is opened), and opens as v2, still logged in. Publish v3: silent.

## Later

From 2027, Google's developer verification may require the app's `applicationId` and signing certificate to be registered for it to install on certified phones. The `applicationId` is permanent and the key is one key, so registering them then needs nothing changed here.

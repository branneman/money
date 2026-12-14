import com.android.build.api.variant.BuildConfigField
import java.net.URI

plugins {
    id("com.android.application")
}

// A release build is given its address, its version and its key from outside: the address
// is the production host, which this public repository never names, and the version comes
// from the release's tag (docs/android.md). A debug build needs none of them, so they are
// read lazily and checked only when a release task runs.

// An object, not functions of the script: the configuration cache stores the lambdas that
// call these, and a lambda that called a script function would hold the whole script.
object ReleaseInputs {
    fun refuse(message: String): Nothing = throw GradleException(message)

    fun present(name: String, value: String): String =
        value.ifEmpty { refuse("A release build needs -P$name") }

    // The origin the app loads: https, a host, nothing else. Stored without a trailing slash.
    fun baseUrl(value: String): String {
        val uri = runCatching { URI(value) }.getOrNull()
            ?: refuse("money.baseUrl is not a URL")
        val plain = uri.scheme == "https" && uri.host != null && uri.rawUserInfo == null &&
            uri.port == -1 && uri.rawQuery == null && uri.rawFragment == null &&
            (uri.rawPath == "" || uri.rawPath == "/")
        if (!plain) refuse("money.baseUrl must be https://<host>, with no port, path, query or userinfo")
        return "https://${uri.host}"
    }

    fun versionCode(value: String): Int =
        value.toIntOrNull()?.takeIf { it > 0 } ?: refuse("money.versionCode must be a positive integer")

    fun versionName(value: String): String =
        if (Regex("""[1-9][0-9]*\.(0|[1-9][0-9]?)\.(0|[1-9][0-9]?)""").matches(value)) value
        else refuse("money.versionName must be X.Y.Z")
}

// Evaluated only when a release task is in the build, never for a debug build.
fun required(name: String): Provider<String> =
    providers.gradleProperty(name).orElse("").map { ReleaseInputs.present(name, it) }

val releaseBaseUrl = required("money.baseUrl").map { ReleaseInputs.baseUrl(it) }
val releaseVersionCode = required("money.versionCode").map { ReleaseInputs.versionCode(it) }
val releaseVersionName = required("money.versionName").map { ReleaseInputs.versionName(it) }

val signingVariables = listOf(
    "ANDROID_KEYSTORE_PATH",
    "ANDROID_KEYSTORE_PASSWORD",
    "ANDROID_KEY_ALIAS",
)

android {
    namespace = "io.github.branneman.money"
    compileSdk = 37

    defaultConfig {
        applicationId = "io.github.branneman.money"
        minSdk = 34
        targetSdk = 37
        versionCode = 1
        versionName = "0.0.0-debug"
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    // A warning fails the build, so its output stays clean. A failing lint prints its
    // findings, which is where CI's log shows them.
    lint {
        warningsAsErrors = true
        // These two fail on the calendar, not on the code: a release upstream turned main
        // red with nothing changed here, and an old commit would no longer build. Newer
        // versions arrive as Dependabot pull requests instead (.github/dependabot.yml).
        disable += setOf("AndroidGradlePluginVersion", "NewerVersionAvailable")
    }

    signingConfigs {
        create("release") {
            System.getenv("ANDROID_KEYSTORE_PATH")?.let { storeFile = file(it) }
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")
            // A PKCS12 keystore has one password, for the store and its key alike.
            keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            storeType = "PKCS12"
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            buildConfigField("String", "BASE_URL", "\"http://localhost:8080\"")
            buildConfigField("boolean", "UPDATES_ENABLED", "false")
        }
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
            buildConfigField("boolean", "UPDATES_ENABLED", "true")
        }
    }
}

kotlin {
    compilerOptions {
        allWarningsAsErrors = true
    }
}

androidComponents {
    onVariants(selector().withBuildType("release")) { variant ->
        variant.buildConfigFields?.put(
            "BASE_URL",
            releaseBaseUrl.map { BuildConfigField("String", "\"$it\"", "the production origin") },
        )
        variant.outputs.forEach { output ->
            output.versionCode.set(releaseVersionCode)
            output.versionName.set(releaseVersionName)
        }
    }
}

// The message is worked out when the build is configured, so the action holds only a string
// (as the configuration cache requires), and fails only when a release task runs.
val missingSigning = signingVariables.filter { System.getenv(it).isNullOrEmpty() }
val signingProblem = if (missingSigning.isEmpty()) "" else "A release build needs ${missingSigning.joinToString()} in the environment"
val checkReleaseSigning = tasks.register("checkReleaseSigning") {
    val problem = signingProblem
    doLast {
        if (problem.isNotEmpty()) throw GradleException(problem)
    }
}

tasks.matching { it.name == "preReleaseBuild" }.configureEach {
    dependsOn(checkReleaseSigning)
}

dependencies {
    testImplementation("junit:junit:4.13.2")
    // Android's own org.json is a stub on the JVM; this is the same API, for tests only.
    testImplementation("org.json:json:20260814")
}

import com.android.build.api.variant.BuildConfigField
import java.net.URI

plugins {
    id("com.android.application")
}

// A release build is given its address, its version and its key from outside: the address
// is the production host, which this public repository never names, and the version comes
// from the release's tag (docs/android.md). A debug build needs none of them, so they are
// read lazily and checked only when a release task runs.

fun refuse(message: String): Nothing = throw GradleException(message)

fun required(name: String): Provider<String> =
    providers.gradleProperty(name).orElse(providers.provider { refuse("A release build needs -P$name") })

// The origin the app loads: https, a host, nothing else. Stored without a trailing slash.
fun checkedBaseUrl(value: String): String {
    val uri = runCatching { URI(value) }.getOrNull()
        ?: refuse("money.baseUrl is not a URL")
    val plain = uri.scheme == "https" && uri.host != null && uri.rawUserInfo == null &&
        uri.port == -1 && uri.rawQuery == null && uri.rawFragment == null &&
        (uri.rawPath == "" || uri.rawPath == "/")
    if (!plain) refuse("money.baseUrl must be https://<host>, with no port, path, query or userinfo")
    return "https://${uri.host}"
}

val releaseBaseUrl = required("money.baseUrl").map(::checkedBaseUrl)
val releaseVersionCode = required("money.versionCode").map {
    it.toIntOrNull()?.takeIf { code -> code > 0 } ?: refuse("money.versionCode must be a positive integer")
}
val releaseVersionName = required("money.versionName").map {
    if (Regex("""[1-9][0-9]*\.(0|[1-9][0-9]?)\.(0|[1-9][0-9]?)""").matches(it)) it
    else refuse("money.versionName must be X.Y.Z")
}

val signingVariables = listOf(
    "ANDROID_KEYSTORE_PATH",
    "ANDROID_KEYSTORE_PASSWORD",
    "ANDROID_KEY_ALIAS",
    "ANDROID_KEY_PASSWORD",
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

    signingConfigs {
        create("release") {
            System.getenv("ANDROID_KEYSTORE_PATH")?.let { storeFile = file(it) }
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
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

val checkReleaseSigning = tasks.register("checkReleaseSigning") {
    val missing = signingVariables.filter { System.getenv(it).isNullOrEmpty() }
    doLast {
        if (missing.isNotEmpty()) refuse("A release build needs ${missing.joinToString()} in the environment")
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

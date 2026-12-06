plugins {
    // Compiles Kotlin itself (AGP 9's built-in Kotlin), so no Kotlin plugin is applied.
    id("com.android.application") version "9.5.3" apply false
    // Only sets the Kotlin version AGP compiles with. The one AGP 9.5.3 brings, 2.2.10, uses
    // a Gradle API that is deprecated, which every build would warn about.
    id("org.jetbrains.kotlin.android") version "2.5.0" apply false
}

import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Release signing comes from android/key.properties (local) or the same file written by CI from GitHub Secrets.
val keys = Properties().apply {
    val f = rootProject.file("key.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

// Set by the "Android build" workflow for the phone test app (ORG_GRADLE_PROJECT_testBuild=<run number>).
// Test builds have no permanent signing key, and Android refuses to replace an app signed with another key,
// so each one gets its own id and name and installs next to any earlier one.
val testBuild = providers.gradleProperty("testBuild").orNull

android {
    namespace = "com.mehfilparty.app"
    compileSdk = 37 // required by permission_handler; targetSdk is unchanged
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "com.mehfilparty.app"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        manifestPlaceholders["appLabel"] = if (testBuild == null) "@string/app_name" else "Mehfil Test $testBuild"
        if (testBuild != null) applicationIdSuffix = ".test$testBuild"
    }

    if (testBuild != null) packaging {
        // One file for 32-bit and 64-bit phones, compressed to keep the download small.
        jniLibs.useLegacyPackaging = true
        jniLibs.excludes += listOf("lib/x86/**", "lib/x86_64/**")
    }

    signingConfigs {
        if (keys.containsKey("storeFile")) create("release") {
            storeFile = rootProject.file(keys.getProperty("storeFile"))
            storePassword = keys.getProperty("storePassword")
            keyAlias = keys.getProperty("keyAlias")
            keyPassword = keys.getProperty("keyPassword")
        }
    }

    buildTypes {
        release {
            // Without a release key the build is signed with the debug key: installable for testing, not for Play.
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
}

// Voice only: drop Agora's optional video libraries. The core library does not link to any of them.
androidComponents.onVariants { v ->
    listOf(
        "lip_sync", "clear_vision", "spatial_audio", "face_capture", "face_detection", "segmentation", "content_inspect",
        "video_quality_analyzer", "video_av1_encoder", "video_encoder", "screen_capture",
    ).forEach { v.packaging.jniLibs.excludes.add("**/libagora_${it}_extension.so") }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

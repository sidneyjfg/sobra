plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

// Valores de configuração: -P na linha de comando ou variável de ambiente (nada de segredo aqui).
fun config(prop: String, env: String, padrao: String): String =
    (project.findProperty(prop) as String?) ?: System.getenv(env) ?: padrao

android {
    namespace = "br.com.sobra"
    compileSdk = 34

    defaultConfig {
        applicationId = "br.com.sobra"
        minSdk = 26
        targetSdk = 34
        versionCode = (project.findProperty("versionCode") as String?)?.toIntOrNull() ?: 1
        versionName = (project.findProperty("versionName") as String?) ?: "0.1.0"

        buildConfigField("String", "API_BASE_URL", "\"${config("sobra.apiUrl", "SOBRA_API_URL", "https://configure-me.invalid")}\"")
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"${config("sobra.googleClientId", "GOOGLE_WEB_CLIENT_ID", "configure-me")}\"")
        buildConfigField("String", "GITHUB_REPO", "\"${config("sobra.githubRepo", "GITHUB_REPO", "sidneyjfg/sobra")}\"")
    }

    // A chave de assinatura nunca fica no repositório: o CI entrega o arquivo por variável de ambiente.
    val keystore = System.getenv("KEYSTORE_FILE")
    signingConfigs {
        if (keystore != null) {
            create("release") {
                storeFile = file(keystore)
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KEY_ALIAS")
                keyPassword = System.getenv("KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (keystore != null) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    buildFeatures {
        compose = true
        buildConfig = true
    }
    packaging { resources { excludes += "/META-INF/{AL2.0,LGPL2.1}" } }
    testOptions { unitTests.isReturnDefaultValues = true }
}

dependencies {
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.graphics)
    implementation(libs.compose.material3)
    implementation(libs.compose.icons.core)
    implementation(libs.activity.compose)
    implementation(libs.navigation.compose)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.lifecycle.viewmodel.compose)
    implementation(libs.coroutines.android)
    implementation(libs.serialization.json)
    implementation(libs.okhttp)
    implementation(libs.credentials)
    implementation(libs.credentials.play)
    implementation(libs.googleid)
    implementation(libs.security.crypto)
    implementation(libs.core.ktx)

    testImplementation(libs.junit)
}

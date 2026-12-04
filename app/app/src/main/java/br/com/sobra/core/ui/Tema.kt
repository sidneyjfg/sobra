package br.com.sobra.core.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val Verde = Color(0xFF0F766E)
private val Claro = lightColorScheme(
    primary = Verde, onPrimary = Color.White,
    primaryContainer = Color(0xFFD7EFEA), onPrimaryContainer = Color(0xFF053B36),
    background = Color(0xFFF6F5F0), surface = Color.White, onSurface = Color(0xFF14201C),
    surfaceVariant = Color(0xFFEDEAE0), error = Color(0xFF9A3412), errorContainer = Color(0xFFFBE4D5),
)
private val Escuro = darkColorScheme(
    primary = Color(0xFF4FD1C0), onPrimary = Color(0xFF00201C),
    primaryContainer = Color(0xFF0B3B36), onPrimaryContainer = Color(0xFFBFF3EA),
    background = Color(0xFF0E1513), surface = Color(0xFF16201D), onSurface = Color(0xFFE4EAE7),
    surfaceVariant = Color(0xFF22302C), error = Color(0xFFFFB68A), errorContainer = Color(0xFF4A2210),
)

@Composable
fun SobraTheme(conteudo: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Escuro else Claro, content = conteudo)
}

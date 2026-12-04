package br.com.sobra.core.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

/** Cores do esboço (claro e escuro). */
class Cores(
    val bg: Color, val surface: Color, val ink: Color, val muted: Color, val line: Color, val soft: Color,
    val warn: Color, val warnInk: Color, val primary: Color, val onPrimary: Color, val secondary: Color, val alert: Color,
    val escuro: Boolean,
)

val CoresClaras = Cores(
    bg = Color(0xFFF7F5EF), surface = Color(0xFFFFFFFF), ink = Color(0xFF14201C), muted = Color(0xFF5B6B65),
    line = Color(0xFFE7E4DA), soft = Color(0xFFE1F2EF), warn = Color(0xFFFEF3C7), warnInk = Color(0xFF78350F),
    primary = Color(0xFF0F766E), onPrimary = Color(0xFFFFFFFF), secondary = Color(0xFF0E7490), alert = Color(0xFF9A3412),
    escuro = false,
)
val CoresEscuras = Cores(
    bg = Color(0xFF0B1110), surface = Color(0xFF151D1B), ink = Color(0xFFEAF2EF), muted = Color(0xFF9DB0A9),
    line = Color(0xFF1F2B28), soft = Color(0xFF17302C), warn = Color(0xFF3A2A0B), warnInk = Color(0xFFFCD34D),
    primary = Color(0xFF2DD4BF), onPrimary = Color(0xFF06201C), secondary = Color(0xFF67E8F9), alert = Color(0xFFFDBA74),
    escuro = true,
)

val LocalCores = staticCompositionLocalOf { CoresClaras }

/** Atalho: `cores.primary`, `cores.muted`... dentro de qualquer @Composable. */
val cores: Cores
    @Composable get() = LocalCores.current

@Composable
fun SobraTheme(escuro: Boolean, conteudo: @Composable () -> Unit) {
    val c = if (escuro) CoresEscuras else CoresClaras
    val esquema = if (escuro) {
        darkColorScheme(
            primary = c.primary, onPrimary = c.onPrimary, primaryContainer = c.soft, onPrimaryContainer = c.primary,
            background = c.bg, onBackground = c.ink, surface = c.surface, onSurface = c.ink, surfaceVariant = c.line,
            onSurfaceVariant = c.muted, error = c.alert, errorContainer = c.warn, outline = c.line,
        )
    } else {
        lightColorScheme(
            primary = c.primary, onPrimary = c.onPrimary, primaryContainer = c.soft, onPrimaryContainer = c.primary,
            background = c.bg, onBackground = c.ink, surface = c.surface, onSurface = c.ink, surfaceVariant = c.line,
            onSurfaceVariant = c.muted, error = c.alert, errorContainer = c.warn, outline = c.line,
        )
    }
    CompositionLocalProvider(LocalCores provides c) {
        MaterialTheme(colorScheme = esquema, content = conteudo)
    }
}

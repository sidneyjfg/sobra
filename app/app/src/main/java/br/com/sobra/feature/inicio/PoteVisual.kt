package br.com.sobra.feature.inicio

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.material3.Text
import br.com.sobra.core.Money
import br.com.sobra.core.ui.cores

/** O Pote: círculo com líquido ondulando; o nível é a fração do que ainda está livre. */
@Composable
fun PoteVisual(rotuloTopo: String, valor: Long, linhaA: String, linhaB: String, nivel: Float, vermelho: Boolean, modifier: Modifier = Modifier) {
    val c = cores
    val sobe = remember { Animatable(nivel.coerceIn(0.03f, 0.97f)) }
    val subida = remember { Animatable(0f) }
    LaunchedEffect(Unit) { subida.animateTo(1f, tween(1800, easing = androidx.compose.animation.core.CubicBezierEasing(0.2f, 0.8f, 0.2f, 1f))) }
    LaunchedEffect(nivel) { sobe.animateTo(nivel.coerceIn(0.03f, 0.97f), tween(800)) }
    val t = rememberInfiniteTransition(label = "ondas")
    val giro1 by t.animateFloat(0f, 360f, infiniteRepeatable(tween(9000, easing = LinearEasing), RepeatMode.Restart), label = "g1")
    val giro2 by t.animateFloat(360f, 0f, infiniteRepeatable(tween(13000, easing = LinearEasing), RepeatMode.Restart), label = "g2")
    val liquido = if (vermelho) c.alert else c.primary

    Box(modifier.size(250.dp), contentAlignment = Alignment.TopCenter) {
        Canvas(Modifier.size(250.dp).shadow(18.dp, androidx.compose.foundation.shape.CircleShape, ambientColor = liquido.copy(alpha = 0.3f), spotColor = liquido.copy(alpha = 0.4f))) {
            val w = size.width
            val r = w / 2f
            val disco = Path().apply { addOval(androidx.compose.ui.geometry.Rect(0f, 0f, w, w)) }
            drawCircle(c.surface, radius = r)
            clipPath(disco) {
                // como no esboço: dois quadrados arredondados de 200% girando; o topo deles desenha a onda
                val nivelFinal = sobe.value
                val base = w * (1f - nivelFinal) + (1f - subida.value) * 0.55f * w
                fun quadrado(topo: Float, giro: Float, raio: Float, cor: androidx.compose.ui.graphics.Color) {
                    val lado = 2f * w
                    rotate(giro, pivot = Offset(w / 2f, topo + lado / 2f)) {
                        drawRoundRect(cor, topLeft = Offset(-w / 2f, topo), size = androidx.compose.ui.geometry.Size(lado, lado), cornerRadius = androidx.compose.ui.geometry.CornerRadius(lado * raio))
                    }
                }
                quadrado(base - 0.02f * w, giro2, 0.42f, liquido.copy(alpha = 0.35f))
                quadrado(base, giro1, 0.40f, liquido)
            }
            drawCircle(liquido, radius = r - 1f, style = Stroke(width = 4f))
        }
        // Texto sempre sobre uma "pílula" sólida do tom da tela: lê bem no claro e no escuro, com ou sem água por trás.
        Column(
            Modifier.align(Alignment.TopCenter).padding(top = 34.dp)
                .clip(RoundedCornerShape(18.dp)).background(c.surface.copy(alpha = 0.92f)).padding(horizontal = 14.dp, vertical = 6.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(rotuloTopo, color = c.muted, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            Text(Money.format(valor), color = c.ink, fontSize = if (Money.format(valor).length > 12) 28.sp else 34.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
        }
        val textoBase = c.ink
        Column(
            Modifier.align(Alignment.BottomCenter).padding(bottom = 46.dp)
                .clip(RoundedCornerShape(14.dp)).background(c.surface.copy(alpha = 0.92f)).padding(horizontal = 12.dp, vertical = 5.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(linhaA, color = textoBase, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
            Text(linhaB, color = textoBase, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        }
    }
}

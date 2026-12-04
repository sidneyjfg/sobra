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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.material3.Text
import br.com.sobra.core.Money
import br.com.sobra.core.ui.cores
import kotlin.math.PI
import kotlin.math.sin

/** O Pote: círculo com líquido ondulando; o nível é a fração do que ainda está livre. */
@Composable
fun PoteVisual(rotuloTopo: String, valor: Long, linhaA: String, linhaB: String, nivel: Float, vermelho: Boolean, modifier: Modifier = Modifier) {
    val c = cores
    val sobe = remember { Animatable(0f) }
    LaunchedEffect(nivel) { sobe.animateTo(nivel.coerceIn(0.08f, 0.95f), tween(1800)) }
    val t = rememberInfiniteTransition(label = "ondas")
    val fase1 by t.animateFloat(0f, (2 * PI).toFloat(), infiniteRepeatable(tween(4200, easing = LinearEasing), RepeatMode.Restart), label = "f1")
    val fase2 by t.animateFloat((2 * PI).toFloat(), 0f, infiniteRepeatable(tween(6200, easing = LinearEasing), RepeatMode.Restart), label = "f2")
    val liquido = if (vermelho) c.alert else c.primary

    Box(modifier.size(250.dp), contentAlignment = Alignment.TopCenter) {
        Canvas(Modifier.size(250.dp)) {
            val r = size.width / 2f
            val disco = Path().apply { addOval(androidx.compose.ui.geometry.Rect(0f, 0f, size.width, size.height)) }
            drawCircle(c.surface, radius = r)
            clipPath(disco) {
                val topo = size.height * (1f - sobe.value)
                fun onda(fase: Float, amp: Float, freq: Float, cor: androidx.compose.ui.graphics.Color) {
                    val p = Path()
                    p.moveTo(0f, size.height)
                    var x = 0f
                    while (x <= size.width) {
                        p.lineTo(x, topo + amp * sin(x / size.width * 2f * PI.toFloat() * freq + fase))
                        x += 4f
                    }
                    p.lineTo(size.width, size.height)
                    p.close()
                    drawPath(p, cor)
                }
                onda(fase2, 9f, 1.2f, liquido.copy(alpha = 0.35f))
                onda(fase1, 7f, 1.6f, liquido)
            }
            drawCircle(liquido, radius = r - 1f, style = Stroke(width = 4f))
        }
        Column(Modifier.fillMaxWidth().padding(top = 34.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(rotuloTopo, color = c.muted, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            Text(Money.formatInteiro(valor), color = c.ink, fontSize = 36.sp, fontWeight = FontWeight.Bold)
        }
        val textoBase = if (nivel > 0.45f) c.onPrimary else c.ink
        Column(Modifier.align(Alignment.BottomCenter).padding(bottom = 30.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(linhaA, color = textoBase, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
            Text(linhaB, color = textoBase, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        }
    }
}

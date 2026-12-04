package br.com.sobra.feature.abertura

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

private val Menta = Color(0xFFB7E4DC)
private val Ouro = Color(0xFFF5C451)

private fun faixa(p: Float, de: Float, ate: Float) = ((p - de) / (ate - de)).coerceIn(0f, 1f)

private fun corpoDoPote(): Path = Path().apply {
    moveTo(-36f, -40f)
    quadraticBezierTo(-56f, -20f, -56f, 10f)
    lineTo(-56f, 40f)
    quadraticBezierTo(-56f, 60f, -36f, 60f)
    lineTo(36f, 60f)
    quadraticBezierTo(56f, 60f, 56f, 40f)
    lineTo(56f, 10f)
    quadraticBezierTo(56f, -20f, 36f, -40f)
    close()
}

private fun DrawScope.desenharPote(desenho: Float, traco: Stroke) {
    val corpo = corpoDoPote()
    val m = PathMeasure().apply { setPath(corpo, false) }
    val parcial = Path()
    m.getSegment(0f, m.length * desenho, parcial, true)
    drawPath(parcial, Menta, style = traco)
    if (desenho > 0.9f) drawLine(Menta, Offset(-30f, -48f), Offset(30f, -48f), strokeWidth = traco.width, cap = StrokeCap.Round)
}

/** Abertura: o pote se desenha, uma moeda cai, o martelo quebra o pote e a marca "Sobra" aparece. */
@Composable
fun AberturaTela(aoTerminar: () -> Unit) {
    val progresso = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        progresso.animateTo(1f, tween(4800, easing = LinearEasing))
        delay(500)
        aoTerminar()
    }
    val p = progresso.value
    Box(
        Modifier.fillMaxSize().background(Brush.radialGradient(listOf(Color(0xFF0E4F49), Color(0xFF062624)))).clickable { aoTerminar() },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.size(320.dp).padding(bottom = 80.dp)) {
            val k = size.width / 200f
            translate(size.width / 2f, size.height / 2f) {
                val escala = k
                val traco = Stroke(width = 3.2f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                scale(escala, escala, pivot = Offset.Zero) {
                    val quebra = faixa(p, 0.46f, 0.58f)
                    // brilho depois da quebra
                    val brilho = faixa(p, 0.5f, 0.64f) * (1f - faixa(p, 0.86f, 1f))
                    if (brilho > 0f) drawCircle(Brush.radialGradient(listOf(Ouro.copy(alpha = 0.55f * brilho), Color.Transparent), radius = 110f), radius = 110f)
                    // moeda caindo
                    val cai = faixa(p, 0.14f, 0.34f)
                    val moedaY = -54f + (cai * cai) * 60f
                    if (p in 0.14f..0.45f) {
                        drawCircle(Ouro, radius = 12f, center = Offset(0f, moedaY))
                        drawCircle(Color(0xFF8A6A1A), radius = 12f, center = Offset(0f, moedaY), style = Stroke(1.6f))
                    }
                    if (quebra == 0f) {
                        desenharPote(faixa(p, 0.05f, 0.22f), traco)
                        if (p > 0.45f) {
                            val z = Path().apply { moveTo(0f, -40f); lineTo(8f, -20f); lineTo(-6f, 0f); lineTo(7f, 20f); lineTo(-4f, 40f); lineTo(0f, 60f) }
                            drawPath(z, Ouro, style = Stroke(2.4f, cap = StrokeCap.Round, join = StrokeJoin.Round))
                        }
                        // martelo
                        val martelo = faixa(p, 0.33f, 0.46f)
                        if (p in 0.34f..0.46f) {
                            rotate(55f * (1f - martelo), pivot = Offset(60f, -40f)) {
                                drawLine(Color(0xFFD9B27C), Offset(60f, -40f), Offset(20f, -70f), strokeWidth = 5f, cap = StrokeCap.Round)
                                drawRect(Color(0xFFE2E8E6), topLeft = Offset(8f, -82f), size = androidx.compose.ui.geometry.Size(26f, 16f))
                            }
                        }
                    } else {
                        val alfa = 1f - faixa(p, 0.56f, 0.7f)
                        val dx = 26f * quebra
                        val dy = 18f * quebra
                        clipRect(left = -100f, top = -100f, right = 0f, bottom = 100f) {
                            translate(-dx, dy) { rotate(-14f * quebra, pivot = Offset.Zero) { drawPath(corpoDoPote(), Menta.copy(alpha = alfa), style = traco) } }
                        }
                        clipRect(left = 0f, top = -100f, right = 100f, bottom = 100f) {
                            translate(dx, dy) { rotate(14f * quebra, pivot = Offset.Zero) { drawPath(corpoDoPote(), Menta.copy(alpha = alfa), style = traco) } }
                        }
                    }
                }
            }
        }
        Column(
            Modifier.align(Alignment.Center).padding(top = 220.dp).alpha(faixa(p, 0.72f, 0.86f)),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text("Sobra", color = Color.White, fontSize = 44.sp, fontWeight = FontWeight.Bold)
            Text("As contas da casa, sem bagunça.", color = Menta, fontSize = 15.sp, modifier = Modifier.alpha(faixa(p, 0.84f, 0.95f)))
        }
    }
}

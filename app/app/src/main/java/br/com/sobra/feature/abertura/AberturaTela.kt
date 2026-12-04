package br.com.sobra.feature.abertura

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val Menta = Color(0xFFB7E4DC)
private val Claro = Color(0xFFCCFBF1)
private val Escuro = Color(0xFF0B5A54)

/** Valor de uma curva por pontos (p em 0..1), interpolando linearmente entre eles. */
private fun curva(p: Float, vararg pts: Pair<Float, Float>): Float {
    if (p <= pts.first().first) return pts.first().second
    for (i in 1 until pts.size) {
        if (p <= pts[i].first) {
            val (x0, y0) = pts[i - 1]
            val (x1, y1) = pts[i]
            return if (x1 == x0) y1 else y0 + (y1 - y0) * (p - x0) / (x1 - x0)
        }
    }
    return pts.last().second
}

private val POTE = PathParser().parsePathString("M38 30V36C38 40 28 44 28 54V68A10 10 0 0 0 38 78H62A10 10 0 0 0 72 68V54C72 44 62 40 62 36V30").toPath()
private val TAMPA = PathParser().parsePathString("M33 26H67").toPath()
private val RACHADURA = PathParser().parsePathString("M50 20L54 34L46 46L54 58L46 70L52 84").toPath()
private val ESQ = Path().apply { moveTo(0f, 0f); lineTo(50f, 0f); lineTo(50f, 20f); lineTo(54f, 34f); lineTo(46f, 46f); lineTo(54f, 58f); lineTo(46f, 70f); lineTo(52f, 84f); lineTo(50f, 100f); lineTo(0f, 100f); close() }
private val DIR = Path().apply { moveTo(100f, 0f); lineTo(50f, 0f); lineTo(50f, 20f); lineTo(54f, 34f); lineTo(46f, 46f); lineTo(54f, 58f); lineTo(46f, 70f); lineTo(52f, 84f); lineTo(50f, 100f); lineTo(100f, 100f); close() }

private fun DrawScope.metade(clip: Path, desenho: Float, mostrarRachadura: Boolean) {
    clipPath(clip) {
        drawPath(POTE, Color.White.copy(alpha = 0.14f), style = Fill)
        val m = PathMeasure()
        m.setPath(POTE, false)
        val seg = Path()
        m.getSegment(0f, m.length * desenho, seg, true)
        drawPath(seg, Color.White, style = Stroke(5f, cap = StrokeCap.Butt, join = StrokeJoin.Round))
        val t = PathMeasure()
        t.setPath(TAMPA, false)
        val seg2 = Path()
        t.getSegment(0f, t.length * desenho, seg2, true)
        drawPath(seg2, Color.White, style = Stroke(5f, cap = StrokeCap.Round))
        if (mostrarRachadura) drawPath(RACHADURA, Color.White, style = Stroke(3f, join = StrokeJoin.Round))
    }
}

private fun DrawScope.moedaChata(x: Float, y: Float, w: Float, brilho: Boolean = true) {
    drawRoundRect(Claro, Offset(x, y), Size(w, if (w > 15f) 4.6f else 3.4f), CornerRadius(1.7f))
    if (brilho) drawRoundRect(Color.White.copy(alpha = 0.7f), Offset(x + 1.5f, y + 0.4f), Size(w - 3f, 1.1f), CornerRadius(0.55f))
}

@Composable
fun AberturaTela(aoTerminar: () -> Unit) {
    val progresso = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        progresso.animateTo(1f, tween(6500, easing = LinearEasing))
        aoTerminar()
    }
    val p = progresso.value

    Column(
        Modifier.fillMaxSize().clickable { aoTerminar() }
            .background(Brush.radialGradient(listOf(Color(0xFF0E4F49), Color(0xFF062624)), center = Offset(540f, 1000f), radius = 1500f)),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        val pop = curva(p, 0f to 0.6f, 0.08f to 1.05f, 0.13f to 1f, 0.88f to 1f)
        val opacidadeIcone = curva(p, 0f to 0f, 0.08f to 1f, 0.88f to 1f, 1f to 0f)
        Canvas(
            Modifier.size(150.dp).graphicsLayer { scaleX = pop; scaleY = pop; alpha = opacidadeIcone },
        ) {
            val k = size.width / 100f
            scale(k, k, pivot = Offset.Zero) {
                drawRoundRect(
                    Brush.linearGradient(listOf(Color(0xFF2DD4BF), Escuro), start = Offset(0f, 0f), end = Offset(100f, 100f)),
                    size = Size(100f, 100f), cornerRadius = CornerRadius(23f),
                )
                translate(0f, 6f) {
                    val desenho = curva(p, 0f to 0f, 0.05f to 0f, 0.22f to 1f)
                    val rachou = p >= 0.46f
                    val brilho = curva(p, 0f to 0f, 0.52f to 0f, 0.64f to 1f, 0.88f to 1f, 1f to 0f)
                    if (brilho > 0f) drawCircle(Brush.radialGradient(listOf(Claro.copy(alpha = 0.95f * brilho), Claro.copy(alpha = 0f)), center = Offset(50f, 50f), radius = 30f), radius = 30f, center = Offset(50f, 50f))

                    // metades do pote: ficam juntas até 44% e se afastam, girando, até 54%
                    val sep = curva(p, 0f to 0f, 0.44f to 0f, 0.54f to 1f)
                    val alfaMetade = 1f - sep
                    if (alfaMetade > 0f) {
                        translate(-12f * sep, 16f * sep) {
                            rotate(-14f * sep, pivot = Offset(39f, 52f)) { metade(ESQ, desenho, rachou) }
                        }
                        translate(12f * sep, 16f * sep) {
                            rotate(14f * sep, pivot = Offset(61f, 52f)) { metade(DIR, desenho, rachou) }
                        }
                    }

                    // martelo
                    val opMartelo = curva(p, 0f to 0f, 0.33f to 0f, 0.36f to 1f, 0.51f to 1f, 0.511f to 0f)
                    if (opMartelo > 0f && p < 0.512f) {
                        val ang = curva(p, 0f to 55f, 0.36f to 55f, 0.43f to 0f, 0.46f to 9f, 0.51f to 14f)
                        rotate(ang, pivot = Offset(100f, 76f)) {
                            drawLine(Color(0xFFE8D5B5), Offset(70f, 43f), Offset(100f, 76f), strokeWidth = 4f, cap = StrokeCap.Round)
                            rotate(48f, pivot = Offset(70f, 43f)) {
                                drawRoundRect(Claro, Offset(64.5f, 34f), Size(11f, 18f), CornerRadius(3f))
                            }
                        }
                    }

                    // cacos no chão e moedas chatas
                    val cacos = curva(p, 0f to 0f, 0.46f to 0f, 0.49f to 1f, 0.88f to 1f, 1f to 0f)
                    if (cacos > 0f) {
                        val c = Color.White.copy(alpha = 0.45f * cacos)
                        val b = Color.White.copy(alpha = cacos)
                        listOf(
                            listOf(14f to 78.5f, 27f to 78.5f, 23f to 75.8f), listOf(30f to 78.5f, 41f to 78.5f, 37f to 76.4f),
                            listOf(56f to 78.5f, 70f to 78.5f, 66f to 75.6f), listOf(73f to 78.5f, 84f to 78.5f, 80f to 76.5f),
                        ).forEach { pts ->
                            val t = Path().apply { moveTo(pts[0].first, pts[0].second); lineTo(pts[1].first, pts[1].second); lineTo(pts[2].first, pts[2].second); close() }
                            drawPath(t, c); drawPath(t, b, style = Stroke(1.4f, join = StrokeJoin.Round))
                        }
                    }
                    val esc = curva(p, 0f to 0.3f, 0.48f to 0.3f, 0.54f to 1f)
                    val opFc = curva(p, 0f to 0f, 0.48f to 0f, 0.54f to 1f, 0.88f to 1f, 1f to 0f)
                    if (opFc > 0f) {
                        listOf(Triple(20f, 74.6f, 12f), Triple(60f, 74.6f, 12f), Triple(41f, 75.2f, 11f)).forEach { (x, y, w) ->
                            scale(esc, esc, pivot = Offset(x + w / 2, y + 1.7f)) { moedaChata(x, y, w) }
                        }
                    }

                    // moeda que cai no pote
                    val opMoeda = curva(p, 0f to 0f, 0.14f to 0f, 0.1401f to 0f, 0.17f to 1f, 0.45f to 1f, 0.451f to 0f)
                    if (opMoeda > 0f && p < 0.451f) {
                        val y = curva(p, 0.17f to -54f, 0.31f to 0f, 0.34f to -3f, 0.37f to 0f)
                        translate(0f, y) { moedaChata(41f, 71f, 18f) }
                    }
                }
            }
        }

        Column(Modifier.padding(top = 34.dp).graphicsLayer { alpha = curva(p, 0f to 1f, 0.94f to 1f, 1f to 0f) }, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Revelar(curva(p, 0f to 0f, 0.73f to 0f, 0.77f to 1f)) { Text("S", color = Color.White, fontSize = 40.sp, fontWeight = FontWeight.Bold) }
                MoedaO(p)
                Revelar(curva(p, 0f to 0f, 0.77f to 0f, 0.88f to 1f)) { Text("bra", color = Color.White, fontSize = 40.sp, fontWeight = FontWeight.Bold) }
            }
            val tg = curva(p, 0f to 0f, 0.86f to 0f, 0.92f to 1f)
            Text("As contas da casa, sem bagunça.", color = Menta, fontSize = 15.sp, fontWeight = FontWeight.Medium,
                modifier = Modifier.graphicsLayer { alpha = tg; translationY = (1f - tg) * 8.dp.toPx() })
        }
    }
}

/** Mostra o conteúdo da esquerda para a direita (clip-path inset do esboço). */
@Composable
private fun Revelar(fracao: Float, conteudo: @Composable () -> Unit) {
    Column(
        Modifier.drawWithContent {
            clipRect(right = size.width * fracao) { this@drawWithContent.drawContent() }
        },
    ) { conteudo() }
}

/** A moeda que rola até virar o "o" de Sobra. */
@Composable
private fun MoedaO(p: Float) {
    val visivel = p >= 0.44f
    val ty = curva(p, 0.46f to -98f, 0.49f to -93f, 0.72f to 0f)
    val tx = curva(p, 0.46f to 19f, 0.49f to 18f, 0.72f to 0f)
    val rot = curva(p, 0.46f to 0f, 0.49f to 30f, 0.72f to 720f, 0.74f to 727f, 0.76f to 720f)
    val sy = curva(p, 0.46f to 0.2f, 0.49f to 1f)
    Canvas(
        Modifier.padding(start = 1.dp, end = 1.dp, top = 4.dp).size(26.dp).graphicsLayer {
            alpha = if (visivel) 1f else 0f
            translationX = tx.dp.toPx(); translationY = ty.dp.toPx()
            rotationZ = rot; scaleY = sy
        },
    ) {
        val k = size.width / 26f
        scale(k, k, pivot = Offset.Zero) {
            drawCircle(Claro, radius = 12f, center = Offset(13f, 13f))
            drawCircle(Escuro, radius = 7f, center = Offset(13f, 13f), style = Stroke(3f))
            drawCircle(Escuro, radius = 1.6f, center = Offset(13f, 3.4f))
            drawCircle(Escuro, radius = 1f, center = Offset(21.2f, 17.4f))
        }
    }
}

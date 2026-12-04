package br.com.sobra.feature.atualizacao

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import br.com.sobra.BuildConfig
import br.com.sobra.core.ui.BotaoPrimario
import br.com.sobra.core.ui.BotaoSecundario
import br.com.sobra.core.ui.Icones
import br.com.sobra.core.ui.cores
import br.com.sobra.core.update.AtualizadorDoApp
import br.com.sobra.core.update.EstadoAtualizacao

/** Tela de atualização: aparece quando há versão nova e some quando o app está em dia. */
@Composable
fun AtualizacaoTela(atualizador: AtualizadorDoApp, aoEntrar: () -> Unit) {
    val estado by atualizador.estado.collectAsStateWithLifecycle()
    val giro = rememberInfiniteTransition(label = "giro")
    val angulo by giro.animateFloat(0f, 360f, infiniteRepeatable(tween(1400, easing = LinearEasing), RepeatMode.Restart), label = "angulo")

    Column(
        Modifier.fillMaxSize().background(cores.bg).padding(24.dp),
        verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        val girando = estado is EstadoAtualizacao.Verificando || estado is EstadoAtualizacao.Baixando
        Box(Modifier.size(96.dp).clip(CircleShape).background(cores.soft), contentAlignment = Alignment.Center) {
            Icon(Icones.Atualizar, contentDescription = null, tint = cores.primary, modifier = Modifier.size(44.dp).rotate(if (girando) angulo else 0f))
        }
        Column(Modifier.padding(top = 24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            when (val e = estado) {
                is EstadoAtualizacao.Ocioso, is EstadoAtualizacao.Verificando -> Titulo("Procurando atualização…", "Versão atual ${BuildConfig.VERSION_NAME}")
                is EstadoAtualizacao.EmDia -> Titulo("Tudo em dia", "Você está na versão ${BuildConfig.VERSION_NAME}")
                is EstadoAtualizacao.Disponivel -> {
                    Titulo("Nova versão ${e.release.versao}", "Você está na ${BuildConfig.VERSION_NAME}")
                    if (e.release.notas.isNotBlank()) Text(e.release.notas.take(240), color = cores.muted, fontSize = 13.sp, textAlign = TextAlign.Center)
                }
                is EstadoAtualizacao.SemPermissao -> Titulo("Falta uma permissão", "Permita instalar apps desta fonte e volte.")
                is EstadoAtualizacao.Baixando -> {
                    Titulo("Baixando ${(e.progresso * 100).toInt()}%", "Versão ${e.release.versao}")
                    LinearProgressIndicator(progress = { e.progresso }, color = cores.primary, trackColor = cores.line, modifier = Modifier.fillMaxWidth().padding(top = 8.dp))
                }
                is EstadoAtualizacao.Pronta -> Titulo("Pronto para instalar", "O Android vai pedir a confirmação.")
                is EstadoAtualizacao.Erro -> Titulo("Não deu certo", e.mensagem)
            }
        }
        Column(Modifier.padding(top = 32.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            when (estado) {
                is EstadoAtualizacao.Disponivel -> { BotaoPrimario("Atualizar", { atualizador.atualizar() }); BotaoSecundario("Agora não", aoEntrar) }
                is EstadoAtualizacao.SemPermissao -> { BotaoPrimario("Abrir permissão", { atualizador.abrirPermissao() }); BotaoSecundario("Agora não", aoEntrar) }
                is EstadoAtualizacao.Pronta -> { BotaoPrimario("Instalar agora", { atualizador.instalar() }); BotaoSecundario("Depois", aoEntrar) }
                is EstadoAtualizacao.Erro -> { BotaoPrimario("Tentar de novo", { atualizador.verificar() }); BotaoSecundario("Entrar mesmo assim", aoEntrar) }
                is EstadoAtualizacao.EmDia -> BotaoPrimario("Entrar", aoEntrar)
                else -> {}
            }
        }
    }
}

@Composable
private fun Titulo(titulo: String, sub: String) {
    Text(titulo, color = cores.ink, fontSize = 24.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
    Text(sub, color = cores.muted, fontSize = 15.sp, textAlign = TextAlign.Center)
}

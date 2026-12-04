package br.com.sobra.feature.perfil

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import br.com.sobra.AppContainer
import br.com.sobra.BuildConfig
import br.com.sobra.core.net.Pessoa
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.update.EstadoAtualizacao

@Composable
fun PerfilTela(container: AppContainer) {
    val vm = viewModel { PerfilViewModel(container.api, container.tokens) }
    val pessoas by vm.pessoas.collectAsStateWithLifecycle()
    val versaoApi by vm.versaoApi.collectAsStateWithLifecycle()
    val estado by container.atualizador.estado.collectAsStateWithLifecycle()
    val atualizador = container.atualizador

    Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
        Text("Perfil", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)

        Cartao(Modifier.padding(top = 12.dp)) {
            Text("Versão do app", style = MaterialTheme.typography.labelMedium)
            Text(BuildConfig.VERSION_NAME, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text("Versão da API: $versaoApi", style = MaterialTheme.typography.bodySmall)
            when (val e = estado) {
                is EstadoAtualizacao.Ocioso, is EstadoAtualizacao.EmDia -> {
                    Text(if (e is EstadoAtualizacao.EmDia) "Você está na versão mais nova." else "Ainda não verifiquei.", modifier = Modifier.padding(top = 4.dp))
                    OutlinedButton(onClick = { atualizador.verificar() }, modifier = Modifier.padding(top = 8.dp)) { Text("Procurar atualização") }
                }
                is EstadoAtualizacao.Verificando -> Pulsando { Text("Procurando atualização…", modifier = Modifier.padding(top = 4.dp)) }
                is EstadoAtualizacao.Disponivel -> {
                    Text("Nova versão ${e.release.versao}", fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(top = 4.dp))
                    if (e.release.notas.isNotBlank()) Text(e.release.notas.take(300), style = MaterialTheme.typography.bodySmall)
                    Button(onClick = { atualizador.atualizar() }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) { Text("Atualizar") }
                }
                is EstadoAtualizacao.SemPermissao -> {
                    Text("Para instalar, permita instalar apps desta fonte e volte.", modifier = Modifier.padding(top = 4.dp))
                    Button(onClick = { atualizador.abrirPermissao() }, modifier = Modifier.padding(top = 8.dp)) { Text("Abrir permissão") }
                }
                is EstadoAtualizacao.Baixando -> {
                    Text("Baixando ${(e.progresso * 100).toInt()}%", modifier = Modifier.padding(top = 4.dp))
                    LinearProgressIndicator(progress = { e.progresso }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp))
                }
                is EstadoAtualizacao.Pronta -> {
                    Text("Pronto para instalar.", modifier = Modifier.padding(top = 4.dp))
                    Button(onClick = { atualizador.instalar() }, modifier = Modifier.padding(top = 8.dp)) { Text("Instalar agora") }
                }
                is EstadoAtualizacao.Erro -> {
                    Text(e.mensagem, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(top = 4.dp))
                    OutlinedButton(onClick = { atualizador.verificar() }, modifier = Modifier.padding(top = 8.dp)) { Text("Tentar de novo") }
                }
            }
        }

        Cartao(Modifier.padding(top = 12.dp)) {
            Text("Pessoas", style = MaterialTheme.typography.titleSmall)
            when (val p = pessoas) {
                is br.com.sobra.core.Carga.Ok -> p.dados.forEach { x: Pessoa -> Text("${x.nome} (${if (x.tipo == "eu") "eu" else "ela"})", modifier = Modifier.padding(top = 4.dp)) }
                is br.com.sobra.core.Carga.Erro -> Text(p.mensagem, color = MaterialTheme.colorScheme.error)
                else -> Text("Carregando…")
            }
        }

        Cartao(Modifier.padding(top = 12.dp)) {
            Text("Sessão", style = MaterialTheme.typography.titleSmall)
            OutlinedButton(onClick = { vm.sair(false) }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) { Text("Sair deste aparelho") }
            OutlinedButton(onClick = { vm.sair(true) }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) {
                Text("Sair de todos os aparelhos", color = MaterialTheme.colorScheme.error)
            }
        }
    }
}

@Composable
private fun Pulsando(conteudo: @Composable () -> Unit) {
    val t = rememberInfiniteTransition(label = "pulso")
    val a by t.animateFloat(0.4f, 1f, infiniteRepeatable(tween(700, easing = LinearEasing), RepeatMode.Reverse), label = "alfa")
    Column(Modifier.alpha(a)) { conteudo() }
}

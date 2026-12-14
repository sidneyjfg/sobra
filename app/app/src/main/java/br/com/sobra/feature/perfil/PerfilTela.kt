package br.com.sobra.feature.perfil

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.padding
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import br.com.sobra.AppContainer
import br.com.sobra.BuildConfig
import br.com.sobra.Destino
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.Etiqueta
import br.com.sobra.core.ui.Grupo
import br.com.sobra.core.ui.Icones
import br.com.sobra.core.ui.Interruptor
import br.com.sobra.core.ui.Linha
import br.com.sobra.core.ui.Rotulo
import br.com.sobra.core.ui.Tela
import br.com.sobra.core.ui.Topo
import br.com.sobra.core.ui.carregador
import br.com.sobra.core.ui.cores
import br.com.sobra.core.update.EstadoAtualizacao
import kotlinx.coroutines.launch

@Composable
fun PerfilTela(c: AppContainer, recarga: Int, ir: (Destino) -> Unit) {
    val pessoas = carregador(recarga) { c.api.pessoas() }
    val estado by c.atualizador.estado.collectAsStateWithLifecycle()
    val escuroSalvo by c.escuro.collectAsStateWithLifecycle()
    val escuro = escuroSalvo ?: cores.escuro
    val escopo = rememberCoroutineScope()
    var versaoApi by remember { mutableStateOf("…") }
    var confirmaSair by remember { mutableStateOf<Boolean?>(null) }
    LaunchedEffect(Unit) { versaoApi = try { c.api.versaoDaApi() ?: "desconhecida" } catch (e: Exception) { "indisponível" } }

    val nome = pessoas.dados?.firstOrNull { it.tipo == "eu" }?.nome ?: "Você"
    val nova = (estado as? EstadoAtualizacao.Disponivel)?.release?.versao ?: (estado as? EstadoAtualizacao.Pronta)?.release?.versao

    var limpando by remember { mutableStateOf(false) }
    var frase by remember { mutableStateOf("") }
    var avisoLimpar by remember { mutableStateOf<String?>(null) }
    Tela {
        Topo("Perfil")
        Cartao {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Box(Modifier.size(52.dp).clip(CircleShape).background(cores.soft), contentAlignment = Alignment.Center) {
                    Text(nome.take(1).uppercase(), color = cores.primary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                }
                Column {
                    Text(nome, color = cores.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    Rotulo("Conta do casal")
                }
            }
        }
        Grupo {
            Linha("Categorias e limites", icone = Icones.Lista, aoTocar = { ir(Destino.Limites) })
            Linha("Cartões", icone = Icones.Lista, aoTocar = { ir(Destino.Cartoes) })
            Linha("Metas", icone = Icones.Alvo, aoTocar = { ir(Destino.Metas) })
            Linha("Vales", icone = Icones.Presente, aoTocar = { ir(Destino.Vales) })
            Linha("Recebimentos", icone = Icones.Moeda, aoTocar = { ir(Destino.Recebimentos) })
            Linha("Parcelados", "Com juros em destaque", Icones.Carrinho, aoTocar = { ir(Destino.Parcelados) })
            Linha("Extrato", icone = Icones.Calendario, aoTocar = { ir(Destino.Extrato) })
            Linha("Importar planilha", "Traz os meses da sua planilha", Icones.Lista, aoTocar = { ir(Destino.Importar) })
        }
        Grupo {
            Linha("App", "Versão ${BuildConfig.VERSION_NAME}", Icones.Pacote, tag = nova?.let { "Nova $it" }, tagAlerta = true, aoTocar = { c.atualizador.verificar(); ir(Destino.Atualizacao) })
            Linha("API", "Versão $versaoApi", Icones.Raio)
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(40.dp).clip(androidx.compose.foundation.shape.RoundedCornerShape(12.dp)).background(cores.soft), contentAlignment = Alignment.Center) {
                    androidx.compose.material3.Icon(Icones.Lua, contentDescription = null, tint = cores.primary, modifier = Modifier.size(20.dp))
                }
                Text("Modo escuro", color = cores.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Interruptor(escuro) { novo ->
                    c.definirEscuro(novo)
                    escopo.launch { try { c.api.mudarTema(if (novo) "escuro" else "claro") } catch (_: Exception) { } }
                }
            }
            Linha("Sair deste aparelho", icone = Icones.Sair, aoTocar = { confirmaSair = false })
            Linha("Sair de todos os aparelhos", icone = Icones.Sair, aoTocar = { confirmaSair = true })
            Linha("Limpar tudo", "Apaga todos os lançamentos", Icones.Lixo, tag = "Cuidado", tagAlerta = true, aoTocar = { frase = ""; limpando = true })
        }
    }
    avisoLimpar?.let { m -> AlertDialog(onDismissRequest = { avisoLimpar = null }, containerColor = cores.surface, text = { Text(m, color = cores.ink) }, confirmButton = { TextButton(onClick = { avisoLimpar = null }) { Text("Ok") } }) }
    if (limpando) AlertDialog(
        onDismissRequest = { limpando = false },
        containerColor = cores.surface,
        title = { Text("Limpar tudo?", color = cores.ink) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Apaga entradas, contas, compras, parcelados, dívidas, metas, vales, lembretes e fechamentos de todos os meses. Não dá para desfazer. Seu login, os nomes de vocês dois e as categorias ficam.", color = cores.ink)
                Text("Para confirmar, digite LIMPAR:", color = cores.muted)
                br.com.sobra.core.ui.CampoTexto(frase, { frase = it }, "LIMPAR")
            }
        },
        confirmButton = {
            TextButton(enabled = frase.trim().uppercase() == "LIMPAR", onClick = {
                limpando = false
                escopo.launch {
                    try { c.api.limparTudo(); c.mudou(); avisoLimpar = "Tudo limpo. Agora você pode importar a planilha de novo." }
                    catch (e: Exception) { avisoLimpar = "Não consegui limpar: ${br.com.sobra.core.mensagemDeErro(e)}" }
                }
            }) { Text("Apagar tudo", color = cores.alert) }
        },
        dismissButton = { TextButton(onClick = { limpando = false }) { Text("Cancelar") } },
    )
    confirmaSair?.let { todos ->
        AlertDialog(
            onDismissRequest = { confirmaSair = null }, containerColor = cores.surface,
            title = { Text(if (todos) "Sair de todos os aparelhos?" else "Sair da conta?", color = cores.ink) },
            text = { Text(if (todos) "Derruba o login em todo celular. Use se perder o aparelho." else "Você entra de novo com o Google.", color = cores.muted) },
            confirmButton = {
                TextButton(onClick = {
                    confirmaSair = null
                    escopo.launch { try { if (todos) c.api.sairDeTodos() else c.api.sair() } catch (_: Exception) { }; c.tokens.limpar() }
                }) { Text("Sair", color = cores.alert) }
            },
            dismissButton = { TextButton(onClick = { confirmaSair = null }) { Text("Cancelar") } },
        )
    }
}

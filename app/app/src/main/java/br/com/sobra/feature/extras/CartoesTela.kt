package br.com.sobra.feature.extras

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import br.com.sobra.AppContainer
import br.com.sobra.core.Competencia
import br.com.sobra.core.Money
import br.com.sobra.core.net.CartaoMes
import br.com.sobra.core.ui.BotaoPrimario
import br.com.sobra.core.ui.BotaoSecundario
import br.com.sobra.core.ui.CampoDinheiro
import br.com.sobra.core.ui.CampoTexto
import br.com.sobra.core.ui.CargaView
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.Rotulo
import br.com.sobra.core.ui.Segmentado
import br.com.sobra.core.ui.Tela
import br.com.sobra.core.ui.Topo
import br.com.sobra.core.ui.Vazio
import br.com.sobra.core.ui.carregador
import br.com.sobra.core.ui.cores
import br.com.sobra.core.ui.rememberExecutor

private fun dono(c: CartaoMes) = when (c.titular) { "eu" -> "Seu"; "ela" -> "Dela"; else -> c.quem?.takeIf { it.isNotBlank() } ?: "De outra pessoa" }

@Composable
fun CartoesTela(c: AppContainer, mes: String, recarga: Int, aoVoltar: () -> Unit) {
    val dados = carregador(mes to recarga) { c.api.cartoes(mes) }
    val exec = rememberExecutor()
    var abrindo by remember { mutableStateOf(false) }
    var editando by remember { mutableStateOf<CartaoMes?>(null) }
    var apagando by remember { mutableStateOf<CartaoMes?>(null) }
    var nome by remember { mutableStateOf("") }
    var titular by remember { mutableStateOf("eu") }
    var quem by remember { mutableStateOf("") }
    var limite by remember { mutableStateOf("") }

    Tela {
        Topo("Cartões", aoVoltar)
        Rotulo("Fatura de ${Competencia.rotuloLongo(mes)} e quanto do limite está tomado. Inclua os cartões dos pais para ver o peso de cada um.")
        exec.aviso?.let { Text(it, color = cores.alert) }
        CargaView(dados.carga, dados.recarregar) { r ->
            if (r.cartoes.isEmpty()) Vazio("Sem cartões", "Cadastre os cartões (o seu, os dela, os dos pais) com o limite de cada um.")
            else {
                Cartao {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Faturas do mês", color = cores.muted)
                        Text(Money.format(r.totalFaturas), color = cores.ink, fontWeight = FontWeight.Bold)
                    }
                    if (r.semCartaoDefinido > 0) Text("${Money.format(r.semCartaoDefinido)} no cartão ainda sem cartão definido", color = cores.muted, modifier = Modifier.padding(top = 4.dp))
                }
            }
            r.cartoes.forEach { cc ->
                val lim = cc.limite
                Cartao(Modifier.clip(RoundedCornerShape(16.dp))) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(Modifier.weight(1f)) {
                            Text(cc.nome, color = cores.ink, fontWeight = FontWeight.SemiBold)
                            Text(dono(cc), color = cores.muted)
                        }
                        Column(horizontalAlignment = androidx.compose.ui.Alignment.End) {
                            Text(Money.format(cc.fatura), color = cores.ink, fontWeight = FontWeight.Bold)
                            Text("${cc.participacaoPct}% das faturas", color = cores.muted)
                        }
                    }
                    if (lim != null && lim > 0) {
                        Row(Modifier.fillMaxWidth().padding(top = 10.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Limite usado: ${Money.format(cc.usado)} de ${Money.format(lim)}", color = if ((cc.disponivel ?: 0) < 0) cores.alert else cores.muted)
                        }
                        Column(Modifier.padding(top = 6.dp)) { Barra(cc.usado.toFloat() / lim, alerta = (cc.usoPct ?: 0) >= 80) }
                        val disp = cc.disponivel ?: 0
                        Text(if (disp >= 0) "Disponível: ${Money.format(disp)}" else "Passou ${Money.format(-disp)} do limite", color = if (disp >= 0) cores.muted else cores.alert, modifier = Modifier.padding(top = 4.dp))
                    } else Text("Sem limite definido", color = cores.muted, modifier = Modifier.padding(top = 8.dp))
                    Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        BotaoSecundario("Editar", {
                            editando = cc; nome = cc.nome; titular = cc.titular; quem = cc.quem ?: ""
                            limite = cc.limite?.let { Money.format(it).removePrefix("R$ ") } ?: ""
                        })
                        BotaoSecundario("Apagar", { apagando = cc }, perigo = true)
                    }
                }
            }
        }
        BotaoPrimario("Adicionar cartão", { editando = null; nome = ""; titular = "eu"; quem = ""; limite = ""; abrindo = true })
    }

    if (abrindo || editando != null) {
        val atual = editando
        AlertDialog(
            onDismissRequest = { abrindo = false; editando = null }, containerColor = cores.surface,
            title = { Text(if (atual == null) "Novo cartão" else "Editar cartão", color = cores.ink) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    CampoTexto(nome, { nome = it }, "Nome (ex.: Nubank dela)")
                    Segmentado(listOf("eu" to "Meu", "ela" to "Dela", "outro" to "Outro"), titular, { titular = it })
                    if (titular == "outro") CampoTexto(quem, { quem = it }, "De quem (ex.: Mãe dela)")
                    CampoDinheiro(limite, { limite = it }, "Limite (vazio = sem limite)")
                }
            },
            confirmButton = {
                TextButton(enabled = nome.isNotBlank(), onClick = {
                    val v = Money.parse(limite); val n = nome.trim(); val t = titular; val q = quem.trim()
                    abrindo = false; editando = null
                    exec.rodar(aoFim = { c.mudou() }) {
                        if (atual == null) c.api.criarCartao(n, t, q, v) else c.api.editarCartao(atual.id, n, t, q, v)
                    }
                }) { Text("Salvar") }
            },
            dismissButton = { TextButton(onClick = { abrindo = false; editando = null }) { Text("Cancelar") } },
        )
    }
    apagando?.let { cc ->
        AlertDialog(
            onDismissRequest = { apagando = null }, containerColor = cores.surface,
            title = { Text("Apagar ${cc.nome}?", color = cores.ink) },
            text = { Text("Os gastos continuam, só ficam sem cartão definido.", color = cores.muted) },
            confirmButton = { TextButton(onClick = { apagando = null; exec.rodar(aoFim = { c.mudou() }) { c.api.apagarCartao(cc.id) } }) { Text("Apagar") } },
            dismissButton = { TextButton(onClick = { apagando = null }) { Text("Cancelar") } },
        )
    }
}

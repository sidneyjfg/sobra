package br.com.sobra.feature.dividas

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.sobra.AppContainer
import br.com.sobra.Destino
import br.com.sobra.core.Competencia
import br.com.sobra.core.Money
import br.com.sobra.core.net.Divida
import br.com.sobra.core.ui.BotaoPrimario
import br.com.sobra.core.ui.CampoDinheiro
import br.com.sobra.core.ui.CampoTexto
import br.com.sobra.core.ui.CargaView
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.Chips
import br.com.sobra.core.ui.Grupo
import br.com.sobra.core.ui.Icones
import br.com.sobra.core.ui.Linha
import br.com.sobra.core.ui.Rotulo
import br.com.sobra.core.ui.SeletorMes
import br.com.sobra.core.ui.Segmentado
import br.com.sobra.core.ui.Tela
import br.com.sobra.core.ui.Topo
import br.com.sobra.core.ui.Vazio
import br.com.sobra.core.ui.carregador
import br.com.sobra.core.ui.cores
import br.com.sobra.core.ui.rememberExecutor
import java.util.UUID

@Composable
fun DividasTela(c: AppContainer, recarga: Int, ir: (Destino) -> Unit) {
    var editandoDivida by remember { mutableStateOf<br.com.sobra.core.net.Divida?>(null) }
    val dados = carregador(recarga) { c.api.dividas() }
    val exec = rememberExecutor()
    var pagando by remember { mutableStateOf<Divida?>(null) }

    Tela {
        Topo("Dívidas") {
            Box(Modifier.size(44.dp).clickable { ir(Destino.NovaDivida) }, contentAlignment = Alignment.Center) {
                Icon(Icones.Mais, contentDescription = "Nova dívida", tint = cores.primary)
            }
        }
        exec.aviso?.let { Text(it, color = cores.alert) }
        CargaView(dados.carga, aoTentarDeNovo = dados.recarregar) { lista ->
            val abertas = lista.filter { it.saldo > 0 }
            if (abertas.isEmpty()) {
                Vazio("Sem dívidas", "Quando você dever alguém (pai, mãe...), cadastre aqui com o botão +.")
            } else {
                Cartao {
                    Rotulo("Você deve")
                    Text(Money.formatInteiro(abertas.sumOf { it.saldo }), color = cores.ink, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                }
                Grupo {
                    abertas.forEach { d ->
                        Linha(
                            titulo = d.pessoa,
                            subtitulo = listOfNotNull(d.descricao, d.parcelas?.let { "$it parcelas" }, d.origem?.let { "de ${Competencia.rotulo(it)}" }, d.vence?.let { "cai em ${Competencia.rotulo(it)}" }, if (d.dono == "ela") "dela" else null).joinToString(" · ").ifBlank { null },
                            icone = Icones.Pessoa, tag = if (d.forma == "cartao") "Cartão" else "Pix",
                            valor = Money.format(d.saldo), aoTocar = { pagando = d },
                        )
                    }
                }
                Rotulo("Toque numa dívida para pagar ou editar os meses.")
            }
        }
    }
    pagando?.let { d ->
        var valor by remember(d.id) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { pagando = null },
            containerColor = cores.surface,
            title = { Text("Pagar ${d.pessoa}", color = cores.ink) },
            text = { CampoDinheiro(valor, { valor = it }, "Valor pago (deve ${Money.format(d.saldo)})") },
            confirmButton = {
                TextButton(onClick = {
                    val v = Money.parse(valor)
                    pagando = null
                    if (v != null && v > 0) exec.rodar(aoFim = { c.mudou() }) { c.api.pagarDivida(d.id, v, Competencia.hoje(), UUID.randomUUID().toString()) }
                }) { Text("Registrar") }
            },
            dismissButton = {
                Row {
                    TextButton(onClick = { editandoDivida = d; pagando = null }) { Text("Editar meses") }
                    TextButton(onClick = { pagando = null }) { Text("Cancelar") }
                }
            },
        )
    }
    editandoDivida?.let { d ->
        var dono by remember(d.id) { mutableStateOf(d.dono) }
        var origem by remember(d.id) { mutableStateOf(d.origem ?: Competencia.anterior(Competencia.atual())) }
        var cai by remember(d.id) { mutableStateOf(d.vence != null) }
        var vence by remember(d.id) { mutableStateOf(d.vence ?: Competencia.atual()) }
        AlertDialog(
            onDismissRequest = { editandoDivida = null },
            containerColor = cores.surface,
            title = { Text("Editar ${d.pessoa}", color = cores.ink) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Rotulo("Quem paga")
                    Segmentado(listOf("eu" to "Eu", "ela" to "Ela"), dono, { dono = it })
                    Rotulo("De qual mês é")
                    SeletorMes(origem, { origem = it })
                    Rotulo("Cai em qual mês?")
                    Segmentado(listOf("sim" to "Cai num mês", "nao" to "Sem mês"), if (cai) "sim" else "nao", { cai = it == "sim" })
                    if (cai) SeletorMes(vence, { vence = it })
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    editandoDivida = null
                    exec.rodar(aoFim = { c.mudou() }) { c.api.ajustarDivida(d.id, dono, origem, if (cai) vence else null) }
                }) { Text("Salvar") }
            },
            dismissButton = { TextButton(onClick = { editandoDivida = null }) { Text("Cancelar") } },
        )
    }
}

@Composable
fun NovaDividaTela(c: AppContainer, aoVoltar: () -> Unit) {
    val pessoas = carregador(Unit) { c.api.pessoas().filter { it.tipo == "terceiro" } }
    val exec = rememberExecutor()
    var nome by remember { mutableStateOf("") }
    var forma by remember { mutableStateOf("cartao") }
    var total by remember { mutableStateOf("") }
    var desc by remember { mutableStateOf("") }
    var parcelas by remember { mutableStateOf("") }
    var dono by remember { mutableStateOf("eu") }
    var cai by remember { mutableStateOf(true) }
    var origem by remember { mutableStateOf(Competencia.anterior(Competencia.atual())) }
    var vence by remember { mutableStateOf(Competencia.atual()) }
    val v = Money.parse(total)

    Tela {
        Topo("Nova dívida", aoVoltar)
        Rotulo("A quem você deve")
        pessoas.dados?.let { ps -> if (ps.isNotEmpty()) Chips(ps.map { it.nome }, nome, { nome = it }) }
        CampoTexto(nome, { nome = it }, "Nome (ex.: Pai)")
        Rotulo("Forma")
        Segmentado(listOf("cartao" to "Cartão", "pix" to "Pix"), forma, { forma = it })
        CampoDinheiro(total, { total = it }, "Valor total")
        CampoTexto(desc, { desc = it }, "Descrição (opcional)")
        CampoTexto(parcelas, { parcelas = it.filter { ch -> ch.isDigit() } }, "Parcelas (opcional)", numero = true)
        Rotulo("Quem paga")
        Segmentado(listOf("eu" to "Eu", "ela" to "Ela"), dono, { dono = it })
        Rotulo("De qual mês é a dívida")
        SeletorMes(origem, { origem = it })
        Rotulo("Cai em qual mês? (sai do saldo de quem paga naquele mês)")
        Segmentado(listOf("sim" to "Cai num mês", "nao" to "Sem mês"), if (cai) "sim" else "nao", { cai = it == "sim" })
        if (cai) SeletorMes(vence, { vence = it })
        exec.aviso?.let { Text(it, color = cores.alert) }
        BotaoPrimario("Salvar", {
            exec.rodar(aoFim = { c.mudou(); aoVoltar() }) {
                val existente = c.api.pessoas().firstOrNull { it.tipo == "terceiro" && it.nome.equals(nome.trim(), ignoreCase = true) }
                if (existente == null) c.api.criarPessoa(nome.trim(), "terceiro")
                val id = (existente ?: c.api.pessoas().first { it.tipo == "terceiro" && it.nome.equals(nome.trim(), ignoreCase = true) }).id
                c.api.criarDivida(id, forma, v!!, desc.trim().ifBlank { null }, parcelas.toIntOrNull(), dono, origem, if (cai) vence else null)
            }
        }, habilitado = nome.isNotBlank() && v != null && v > 0 && !exec.ocupado)
    }
}

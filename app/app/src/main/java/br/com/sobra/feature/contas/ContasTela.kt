package br.com.sobra.feature.contas

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import br.com.sobra.AppContainer
import br.com.sobra.core.Competencia
import br.com.sobra.core.Money
import br.com.sobra.core.net.ContaMes
import br.com.sobra.core.net.ContasResposta
import br.com.sobra.core.net.GerarResposta
import br.com.sobra.core.net.ParcelaDoMes
import br.com.sobra.core.ui.CampoDinheiro
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.CargaView
import br.com.sobra.core.ui.SeletorMes

@Composable
fun ContasTela(container: AppContainer) {
    val vm = viewModel { ContasViewModel(container.api, container.mes) }
    val carga by vm.contas.collectAsStateWithLifecycle()
    val mes by vm.mesAtual.collectAsStateWithLifecycle()
    val resultado by vm.resultadoGerar.collectAsStateWithLifecycle()
    val aviso by vm.aviso.collectAsStateWithLifecycle()
    var confirmarGerar by remember { mutableStateOf(false) }
    var editando by remember { mutableStateOf<ContaMes?>(null) }

    Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
        SeletorMes(mes) { vm.mudarMes(it) }
        aviso?.let { Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.clickable { vm.limparAviso() }) }
        CargaView(carga, aoTentarDeNovo = { vm.recarregar() }) { r ->
            ContasConteudo(
                r, onConta = { editando = it },
                onParcela = { p -> vm.marcarParcela(p.planoId, p.numero, p.status != "paga") },
            )
        }
        Spacer(Modifier.height(16.dp))
        Button(onClick = { confirmarGerar = true }, modifier = Modifier.fillMaxWidth()) {
            Text("Gerar ${Competencia.rotulo(Competencia.proximo(mes))}")
        }
    }

    if (confirmarGerar) {
        AlertDialog(
            onDismissRequest = { confirmarGerar = false },
            title = { Text("Gerar ${Competencia.rotulo(Competencia.proximo(mes))}?") },
            text = { Text("Copia as contas fixas em aberto e traz as próximas parcelas. Contas variáveis ficam como \"falta valor\". Pode repetir sem duplicar.") },
            confirmButton = { TextButton(onClick = { confirmarGerar = false; vm.gerarProximo() }) { Text("Gerar") } },
            dismissButton = { TextButton(onClick = { confirmarGerar = false }) { Text("Cancelar") } },
        )
    }
    resultado?.let { r -> ResultadoGerar(r, aoFechar = { vm.fecharResultado() }, aoIr = { vm.fecharResultado(); vm.irPara(r.destino) }) }
    editando?.let { c ->
        EditarConta(
            c,
            aoFechar = { editando = null },
            aoInformar = { vm.informarValor(c.id, it); editando = null },
            aoPagar = { vm.marcarPaga(c.id, c.status != "paga"); editando = null },
            aoTirar = { vm.tirarDoMes(c.id); editando = null },
        )
    }
}

@Composable
private fun ContasConteudo(r: ContasResposta, onConta: (ContaMes) -> Unit, onParcela: (ParcelaDoMes) -> Unit) {
    if (r.contas.isEmpty() && r.parcelas.isEmpty()) {
        Cartao(Modifier.padding(top = 8.dp)) { Text("Nenhuma conta neste mês. Use o botão abaixo no mês anterior para gerar este.") }
        return
    }
    val total = r.contas.sumOf { it.valor } + r.parcelas.sumOf { it.valor }
    Cartao(Modifier.padding(top = 8.dp), destaque = true) {
        Text("Total do mês", style = MaterialTheme.typography.labelLarge)
        Text(Money.format(total), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
    }
    r.contas.forEach { c ->
        Cartao(Modifier.padding(top = 8.dp).clickable { onConta(c) }) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(c.nome, fontWeight = FontWeight.SemiBold)
                    Text("dia ${c.diaVenc} · " + rotuloStatus(c), style = MaterialTheme.typography.bodySmall,
                        color = if (c.status == "falta_valor") MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface)
                }
                Text(Money.format(c.valor) + if (c.estimada) " (est.)" else "", fontWeight = FontWeight.Bold)
            }
        }
    }
    if (r.parcelas.isNotEmpty()) {
        Text("Parcelas", style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 16.dp))
        r.parcelas.forEach { p ->
            Cartao(Modifier.padding(top = 8.dp).clickable { onParcela(p) }) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(p.descricao, fontWeight = FontWeight.SemiBold)
                        Text("parcela ${p.rotulo} · " + if (p.status == "paga") "paga" else "em aberto", style = MaterialTheme.typography.bodySmall)
                    }
                    Text(Money.format(p.valor), fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

private fun rotuloStatus(c: ContaMes): String = when (c.status) {
    "paga" -> "paga"
    "falta_valor" -> "falta informar o valor"
    else -> "em aberto"
}

@Composable
private fun EditarConta(c: ContaMes, aoFechar: () -> Unit, aoInformar: (Long) -> Unit, aoPagar: () -> Unit, aoTirar: () -> Unit) {
    var valor by remember { mutableStateOf(if (c.valor > 0) Money.format(c.valor).removePrefix("R$ ") else "") }
    var confirmaTirar by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = aoFechar,
        title = { Text(c.nome) },
        text = {
            Column {
                CampoDinheiro(valor, { valor = it }, "Valor deste mês")
                OutlinedButton(onClick = aoPagar, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) {
                    Text(if (c.status == "paga") "Voltar para em aberto" else "Marcar como paga")
                }
                TextButton(onClick = { confirmaTirar = true }, modifier = Modifier.fillMaxWidth()) {
                    Text("Tirar só deste mês", color = MaterialTheme.colorScheme.error)
                }
                if (confirmaTirar) {
                    Text("Isso remove a linha só deste mês. Toque de novo para confirmar.", style = MaterialTheme.typography.bodySmall)
                    Button(onClick = aoTirar, modifier = Modifier.fillMaxWidth()) { Text("Tirar") }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { Money.parse(valor)?.let(aoInformar) }, enabled = Money.parse(valor) != null) { Text("Salvar valor") }
        },
        dismissButton = { TextButton(onClick = aoFechar) { Text("Fechar") } },
    )
}

@Composable
private fun ResultadoGerar(r: GerarResposta, aoFechar: () -> Unit, aoIr: () -> Unit) {
    AlertDialog(
        onDismissRequest = aoFechar,
        title = { Text(if (r.jaExistia) "${Competencia.rotulo(r.destino)} já estava gerado" else "${Competencia.rotulo(r.destino)} gerado") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text("${r.contasCriadas.size} contas copiadas")
                r.contasCriadas.forEach {
                    Text("• ${it.nome ?: "Conta"} · ${Money.format(it.valor)}" + if (it.status == "falta_valor") " (falta valor)" else "",
                        style = MaterialTheme.typography.bodySmall)
                }
                Text("${r.parcelasDoMes.size} parcelas neste mês", modifier = Modifier.padding(top = 8.dp))
                r.parcelasDoMes.forEach {
                    Text("• ${it.descricao} ${it.rotulo} · ${Money.format(it.valor)}" + if (it.ultima) " (última)" else "",
                        style = MaterialTheme.typography.bodySmall)
                }
            }
        },
        confirmButton = { TextButton(onClick = aoIr) { Text("Ver o mês") } },
        dismissButton = { TextButton(onClick = aoFechar) { Text("Fechar") } },
    )
}

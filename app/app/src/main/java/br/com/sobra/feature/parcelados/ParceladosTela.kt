package br.com.sobra.feature.parcelados

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import br.com.sobra.core.net.Parcelado
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.CargaView
import br.com.sobra.core.ui.LinhaValor

@Composable
private fun EtiquetaJuros(p: Parcelado) {
    Surface(color = MaterialTheme.colorScheme.errorContainer, shape = MaterialTheme.shapes.small) {
        Text(
            "Juros ${Money.format(p.juros)} (+${Money.percentual(p.percentual)})",
            color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.SemiBold,
            style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
        )
    }
}

@Composable
fun ParceladosTela(container: AppContainer, aoAbrir: (String) -> Unit) {
    val vm = viewModel { ParceladosViewModel(container.api) }
    val carga by vm.lista.collectAsStateWithLifecycle()

    Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
        Text("Parcelados", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        CargaView(carga, aoTentarDeNovo = { vm.recarregar() }) { r ->
            if (r.planos.isEmpty()) {
                Cartao(Modifier.padding(top = 8.dp)) { Text("Nenhum parcelado. Lance um em Lançar → Parcelado.") }
            } else {
                Cartao(Modifier.padding(top = 8.dp), destaque = true) {
                    LinhaValor("Você paga por mês", r.resumo.porMes, negrito = true)
                    LinhaValor("Ainda falta pagar", r.resumo.faltaPagar)
                    LinhaValor("Juros de todos os parcelados", r.resumo.jurosTotal, cor = if (r.resumo.jurosTotal > 0) MaterialTheme.colorScheme.error else androidx.compose.ui.graphics.Color.Unspecified)
                }
                r.planos.forEach { p ->
                    Cartao(Modifier.padding(top = 8.dp).clickable { aoAbrir(p.id) }) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(p.descricao, fontWeight = FontWeight.SemiBold)
                            Text(Money.format(p.faltaPagar), style = MaterialTheme.typography.bodySmall)
                        }
                        Text("${p.nParcelas}x de ${Money.format(p.valorParcela)}", style = MaterialTheme.typography.bodyMedium)
                        if (p.temJuros) Row(Modifier.padding(top = 6.dp)) { EtiquetaJuros(p) }
                        Text(
                            "${p.pagas} de ${p.nParcelas} pagas" + (p.terminaEm?.let { " · termina em ${Competencia.rotulo(it)}" } ?: ""),
                            style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun ParceladoDetalheTela(container: AppContainer, id: String, aoVoltar: () -> Unit) {
    val vm = viewModel(key = "parcelado-$id") { ParceladoDetalheViewModel(container.api, id) }
    val carga by vm.detalhe.collectAsStateWithLifecycle()
    val aviso by vm.aviso.collectAsStateWithLifecycle()
    val apagado by vm.apagado.collectAsStateWithLifecycle()
    var confirmaApagar by remember { mutableStateOf(false) }

    LaunchedEffect(apagado) { if (apagado) aoVoltar() }

    Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
        TextButton(onClick = aoVoltar) { Text("← Voltar") }
        aviso?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        CargaView(carga, aoTentarDeNovo = { vm.recarregar() }) { p ->
            Text(p.descricao, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            Cartao(Modifier.padding(top = 8.dp), destaque = true) {
                LinhaValor("Valor à vista", p.avista)
                LinhaValor("Você paga (${p.nParcelas}x de ${Money.format(p.valorParcela)})", p.totalPago, negrito = true)
                if (p.temJuros) {
                    LinhaValor("Juros", p.juros, cor = MaterialTheme.colorScheme.error, negrito = true)
                    Text("+${Money.percentual(p.percentual)} sobre o valor à vista", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                } else {
                    Text("Sem juros", style = MaterialTheme.typography.bodySmall)
                }
            }
            Text("Cronograma", style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 16.dp))
            p.cronograma.forEach { c ->
                Cartao(Modifier.padding(top = 6.dp).clickable { vm.marcar(c.numero, c.status != "paga") }) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column {
                            Text("${c.rotulo} · ${Competencia.rotulo(c.competencia)}", fontWeight = FontWeight.SemiBold)
                            Text(if (c.status == "paga") "paga" else "em aberto", style = MaterialTheme.typography.bodySmall)
                        }
                        Text(Money.format(c.valor), fontWeight = FontWeight.Bold)
                    }
                }
            }
            Text("Toque numa parcela para marcar como paga.", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 8.dp))
            OutlinedButton(onClick = { confirmaApagar = true }, modifier = Modifier.fillMaxWidth().padding(top = 16.dp)) {
                Text("Apagar este parcelado", color = MaterialTheme.colorScheme.error)
            }
        }
    }

    if (confirmaApagar) {
        AlertDialog(
            onDismissRequest = { confirmaApagar = false },
            title = { Text("Apagar parcelado?") },
            text = { Text("Todas as parcelas somem de todos os meses.") },
            confirmButton = { Button(onClick = { confirmaApagar = false; vm.apagar() }) { Text("Apagar") } },
            dismissButton = { TextButton(onClick = { confirmaApagar = false }) { Text("Cancelar") } },
        )
    }
}

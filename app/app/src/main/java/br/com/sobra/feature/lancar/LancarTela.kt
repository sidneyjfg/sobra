package br.com.sobra.feature.lancar

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import br.com.sobra.AppContainer
import br.com.sobra.core.Competencia
import br.com.sobra.core.Money
import br.com.sobra.core.ui.CampoDinheiro
import br.com.sobra.core.ui.CampoTexto
import br.com.sobra.core.ui.Cartao

@Composable
fun LancarTela(container: AppContainer) {
    val vm = viewModel { LancarViewModel(container.api) }
    val msg by vm.mensagem.collectAsStateWithLifecycle()
    val erro by vm.erro.collectAsStateWithLifecycle()
    val salvando by vm.salvando.collectAsStateWithLifecycle()
    var aba by remember { mutableStateOf(0) }

    Column(Modifier.verticalScroll(rememberScrollState())) {
        TabRow(selectedTabIndex = aba) {
            listOf("Compra", "Parcelado", "Entrada").forEachIndexed { i, t ->
                Tab(selected = aba == i, onClick = { aba = i; vm.limpar() }, text = { Text(t) })
            }
        }
        Column(Modifier.padding(16.dp)) {
            when (aba) {
                0 -> FormCompra(vm, salvando)
                1 -> FormParcelado(vm, salvando)
                else -> FormEntrada(vm, salvando, container.mes.value)
            }
            msg?.let {
                Text(it, modifier = Modifier.padding(top = 12.dp), fontWeight = FontWeight.SemiBold,
                    color = if (erro) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@Composable
private fun Opcoes(opcoes: List<Pair<String, String>>, escolhido: String, aoEscolher: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        opcoes.forEach { (valor, rotulo) ->
            FilterChip(selected = escolhido == valor, onClick = { aoEscolher(valor) }, label = { Text(rotulo) })
        }
    }
}

private val DONOS = listOf("casa" to "Casa", "eu" to "Eu", "ela" to "Ela")

@Composable
private fun FormCompra(vm: LancarViewModel, salvando: Boolean) {
    var valor by remember { mutableStateOf("") }
    var local by remember { mutableStateOf("") }
    var dono by remember { mutableStateOf("casa") }
    var data by remember { mutableStateOf(Competencia.hoje()) }
    var venc by remember { mutableStateOf("") }
    val v = Money.parse(valor)
    val ok = v != null && v > 0 && local.isNotBlank() && Competencia.dataValida(data) && (venc.isBlank() || Competencia.dataValida(venc))

    CampoDinheiro(valor, { valor = it }, "Valor")
    CampoTexto(local, { local = it }, "Onde foi", Modifier.padding(top = 8.dp))
    Opcoes(DONOS, dono) { dono = it }
    CampoTexto(data, { data = it }, "Data (AAAA-MM-DD)", Modifier.padding(top = 8.dp))
    CampoTexto(venc, { venc = it }, "Vencimento do cartão (opcional)", Modifier.padding(top = 8.dp))
    Text("Compra no cartão pesa no mês do vencimento.", style = MaterialTheme.typography.bodySmall)
    Button(
        onClick = { vm.compra(v!!, local.trim(), dono, data, venc.ifBlank { null }) { valor = ""; local = ""; venc = "" } },
        enabled = ok && !salvando, modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
    ) { Text("Lançar compra") }
}

@Composable
private fun FormParcelado(vm: LancarViewModel, salvando: Boolean) {
    var descricao by remember { mutableStateOf("") }
    var avista by remember { mutableStateOf("") }
    var n by remember { mutableStateOf("") }
    var parcela by remember { mutableStateOf("") }
    var primeira by remember { mutableStateOf(Competencia.atual()) }
    var dono by remember { mutableStateOf("casa") }
    val va = Money.parse(avista)
    val vp = Money.parse(parcela)
    val nn = n.toIntOrNull()
    val ok = descricao.isNotBlank() && va != null && va > 0 && vp != null && vp > 0 && nn != null && nn in 2..120 && Competencia.valida(primeira)

    CampoTexto(descricao, { descricao = it }, "O que é")
    CampoDinheiro(avista, { avista = it }, "Valor à vista (preço da compra)", Modifier.padding(top = 8.dp))
    CampoTexto(n, { n = it.filter { c -> c.isDigit() } }, "Número de parcelas", Modifier.padding(top = 8.dp), numero = true)
    CampoDinheiro(parcela, { parcela = it }, "Valor de cada parcela", Modifier.padding(top = 8.dp))
    CampoTexto(primeira, { primeira = it }, "Primeira parcela (AAAA-MM)", Modifier.padding(top = 8.dp))
    Opcoes(DONOS, dono) { dono = it }

    if (va != null && vp != null && nn != null && nn >= 2) {
        val total = vp * nn
        val juros = total - va
        Cartao(Modifier.padding(top = 8.dp), destaque = juros <= 0) {
            Text("Você paga ${Money.format(total)}", fontWeight = FontWeight.Bold)
            if (juros > 0) {
                Text("Juros: ${Money.format(juros)} (+${Money.percentual(juros * 100.0 / va)})", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.SemiBold)
            } else {
                Text("Sem juros")
            }
        }
    }
    Button(
        onClick = { vm.parcelado(descricao.trim(), va!!, nn!!, vp!!, primeira, dono) { descricao = ""; avista = ""; n = ""; parcela = "" } },
        enabled = ok && !salvando, modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
    ) { Text("Lançar parcelado") }
}

@Composable
private fun FormEntrada(vm: LancarViewModel, salvando: Boolean, mes: String) {
    var pessoa by remember { mutableStateOf("eu") }
    var tipo by remember { mutableStateOf("salario") }
    var valor by remember { mutableStateOf("") }
    var comp by remember { mutableStateOf(mes) }
    val v = Money.parse(valor)
    val ok = v != null && v > 0 && Competencia.valida(comp)

    Opcoes(listOf("eu" to "Eu", "ela" to "Ela"), pessoa) { pessoa = it }
    Opcoes(listOf("salario" to "Salário", "extra" to "Extra", "freela" to "Freela"), tipo) { tipo = it }
    Opcoes(listOf("13o" to "13º", "outro" to "Outro"), tipo) { tipo = it }
    CampoDinheiro(valor, { valor = it }, "Valor", Modifier.padding(top = 8.dp))
    CampoTexto(comp, { comp = it }, "Mês (AAAA-MM)", Modifier.padding(top = 8.dp))
    Button(
        onClick = { vm.entrada(pessoa, tipo, v!!, comp, Competencia.hoje()) { valor = "" } },
        enabled = ok && !salvando, modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
    ) { Text("Lançar entrada") }
}

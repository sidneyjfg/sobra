package br.com.sobra.feature.pote

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import br.com.sobra.AppContainer
import br.com.sobra.core.Money
import br.com.sobra.core.net.Pote
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.CampoTexto
import br.com.sobra.core.ui.CargaView
import br.com.sobra.core.ui.LinhaValor
import br.com.sobra.core.ui.SeletorMes

@Composable
fun PoteTela(container: AppContainer) {
    val vm = viewModel { PoteViewModel(container.api, container.mes) }
    val carga by vm.pote.collectAsStateWithLifecycle()
    val mes by vm.mesAtual.collectAsStateWithLifecycle()
    val faltaPessoas by vm.pessoasFaltando.collectAsStateWithLifecycle()

    Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
        SeletorMes(mes) { vm.mudarMes(it) }
        if (faltaPessoas) CadastroPessoas { eu, ela -> vm.criarPessoas(eu, ela) }
        CargaView(carga, aoTentarDeNovo = { vm.recarregar() }) { r -> PoteConteudo(r.pote) }
    }
}

@Composable
private fun PoteConteudo(p: Pote) {
    if (p.estado == "vazio") {
        Cartao(Modifier.padding(top = 8.dp)) {
            Text("Mês novo", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            Text("Ainda não há entradas neste mês. Lance o salário em Lançar → Entrada para o Pote aparecer.")
        }
        return
    }
    val vermelho = p.estado == "no_vermelho"
    Cartao(Modifier.padding(top = 8.dp), destaque = !vermelho) {
        Text(if (vermelho) "Faltam" else "Livre", style = MaterialTheme.typography.labelLarge)
        Text(
            Money.format(if (vermelho) p.falta else p.livreReal),
            fontSize = 34.sp, fontWeight = FontWeight.Bold,
            color = if (vermelho) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onPrimaryContainer,
        )
        if (p.pendentesTotal > 0) {
            Text(
                "Se as pendentes estiverem certas: ${Money.format(p.livreSePendentesCorretos)}",
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
    Spacer(Modifier.height(12.dp))
    Row(Modifier.fillMaxWidth()) {
        Cartao(Modifier.weight(1f)) {
            Text("Eu", style = MaterialTheme.typography.labelLarge)
            Text(Money.format(p.saldosPessoais.eu), fontWeight = FontWeight.Bold, fontSize = 20.sp)
        }
        Spacer(Modifier.padding(4.dp))
        Cartao(Modifier.weight(1f)) {
            Text("Ela", style = MaterialTheme.typography.labelLarge)
            Text(Money.format(p.saldosPessoais.ela), fontWeight = FontWeight.Bold, fontSize = 20.sp)
        }
    }
    Spacer(Modifier.height(12.dp))
    Cartao {
        LinhaValor("Entradas", p.entradas)
        LinhaValor("− Contas" + if (p.contasEstimadas) " (com estimativa)" else "", p.contas)
        LinhaValor("= Sobra", p.sobra, negrito = true)
        LinhaValor("− Gastos da casa", p.gastosCasa)
        LinhaValor("− Comprometido", p.comprometido.total)
        if (p.comprometido.cartoes > 0) Text("  cartão que vence neste mês: ${Money.format(p.comprometido.cartoes)}", style = MaterialTheme.typography.bodySmall)
        if (p.comprometido.deficit > 0) Text("  faltou no mês anterior: ${Money.format(p.comprometido.deficit)}", style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun CadastroPessoas(aoSalvar: (String, String) -> Unit) {
    var eu by remember { mutableStateOf("") }
    var ela by remember { mutableStateOf("") }
    Cartao(Modifier.padding(top = 8.dp)) {
        Text("Primeiro acesso", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        Text("Quem divide o Pote? Digite os dois nomes.")
        CampoTexto(eu, { eu = it }, "Seu nome", Modifier.padding(top = 8.dp))
        CampoTexto(ela, { ela = it }, "Nome dela", Modifier.padding(top = 8.dp))
        Button(
            onClick = { aoSalvar(eu.trim(), ela.trim()) },
            enabled = eu.isNotBlank() && ela.isNotBlank(),
            modifier = Modifier.padding(top = 8.dp),
        ) { Text("Salvar") }
    }
}

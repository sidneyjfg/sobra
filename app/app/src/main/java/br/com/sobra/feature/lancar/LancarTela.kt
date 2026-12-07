package br.com.sobra.feature.lancar

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import br.com.sobra.AppContainer
import br.com.sobra.Destino
import br.com.sobra.core.Competencia
import br.com.sobra.core.Money
import br.com.sobra.core.ui.BotaoPrimario
import br.com.sobra.core.ui.CampoDinheiro
import br.com.sobra.core.ui.CampoTexto
import br.com.sobra.core.ui.Chip
import br.com.sobra.core.ui.Chips
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.Etiqueta
import br.com.sobra.core.ui.Icones
import br.com.sobra.core.ui.Interruptor
import br.com.sobra.core.ui.Linha
import br.com.sobra.core.ui.Rotulo
import br.com.sobra.core.ui.Segmentado
import br.com.sobra.core.ui.Tela
import br.com.sobra.core.ui.Topo
import br.com.sobra.core.ui.carregador
import br.com.sobra.core.ui.cores
import br.com.sobra.core.ui.rememberExecutor
import androidx.compose.foundation.layout.Column
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import java.util.UUID

/** Menu que sobe quando se toca no botão +. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LancarMenu(aoFechar: () -> Unit, ir: (Destino) -> Unit) {
    ModalBottomSheet(onDismissRequest = aoFechar, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = cores.surface) {
        Column(Modifier.padding(horizontal = 4.dp, vertical = 4.dp)) {
            Linha("Gasto", "Compra do dia a dia", Icones.Carrinho, aoTocar = { ir(Destino.Lancar("gasto")) })
            Linha("Entrada", "Salário, extra, 13º", Icones.Moeda, aoTocar = { ir(Destino.Lancar("entrada")) })
            Linha("Conta fixa", "Aluguel, luz, prestação", Icones.Calendario, aoTocar = { ir(Destino.NovaConta) })
            Linha("Parcelado", "Compra parcelada, com juros", Icones.Cartao, aoTocar = { ir(Destino.NovoParcelado) })
            Linha("Vale", "Caju, Alelo: usei ou caiu", Icones.Presente, aoTocar = { ir(Destino.Lancar("vale")) })
            Linha("Meta", "Guardar pra reforma", Icones.Alvo, aoTocar = { ir(Destino.Metas) })
        }
    }
}

private val DONOS = listOf("casa" to "Casa", "eu" to "Eu", "ela" to "Ela")

@Composable
fun LancarTela(c: AppContainer, abaInicial: String, mes: String, aoVoltar: () -> Unit) {
    var aba by remember { mutableStateOf(abaInicial) }
    Tela {
        Topo("Lançar", aoVoltar)
        Segmentado(listOf("gasto" to "Gasto", "entrada" to "Entrada", "vale" to "Vale"), aba, { aba = it })
        when (aba) {
            "gasto" -> FormGasto(c, mes, aoVoltar)
            "entrada" -> FormEntrada(c, mes, aoVoltar)
            else -> FormVale(c, aoVoltar)
        }
    }
}

@Composable
private fun FormGasto(c: AppContainer, mes: String, aoVoltar: () -> Unit) {
    val cats = carregador(mes) { c.api.categorias(mes) }
    val exec = rememberExecutor()
    var valor by remember { mutableStateOf("") }
    var onde by remember { mutableStateOf("") }
    var categoria by remember { mutableStateOf<String?>(null) }
    var novaCat by remember { mutableStateOf("") }
    var dono by remember { mutableStateOf("casa") }
    var temVenc by remember { mutableStateOf(false) }
    var venc by remember { mutableStateOf("") }
    val v = Money.parse(valor)
    val ok = v != null && v > 0 && onde.isNotBlank() && (!temVenc || Competencia.dataValida(venc)) && !exec.ocupado

    CampoDinheiro(valor, { valor = it }, "Valor", grande = true)
    CampoTexto(onde, { onde = it }, "Onde")
    Rotulo("Categoria")
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        val lista = cats.dados.orEmpty()
        Chips(lista.map { it.nome } + "+ Nova", lista.firstOrNull { it.id == categoria }?.nome ?: "", { n ->
            if (n == "+ Nova") categoria = "__nova" else categoria = lista.firstOrNull { it.nome == n }?.id
        })
    }
    if (categoria == "__nova") CampoTexto(novaCat, { novaCat = it }, "Nome da nova categoria")
    Rotulo("De quem")
    Segmentado(DONOS, dono, { dono = it })
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text("Vencimento", color = cores.ink, fontWeight = FontWeight.SemiBold)
            Rotulo("Opcional (compra no cartão)")
        }
        Interruptor(temVenc) { temVenc = it }
    }
    if (temVenc) CampoTexto(venc, { venc = it }, "Vencimento (AAAA-MM-DD)")
    exec.aviso?.let { Text(it, color = cores.alert) }
    BotaoPrimario("Salvar", {
        exec.rodar(aoFim = { c.mudou(); aoVoltar() }) {
            var catId = categoria?.takeIf { it != "__nova" }
            if (categoria == "__nova" && novaCat.isNotBlank()) {
                c.api.criarCategoria(novaCat.trim(), null)
                catId = c.api.categorias(mes).firstOrNull { it.nome.equals(novaCat.trim(), true) }?.id
            }
            c.api.criarCompra(v!!, onde.trim(), dono, Competencia.hoje(), if (temVenc) venc else null, UUID.randomUUID().toString(), catId)
        }
    }, Modifier.padding(top = 8.dp), habilitado = ok)
}

@Composable
private fun FormEntrada(c: AppContainer, mes: String, aoVoltar: () -> Unit) {
    val exec = rememberExecutor()
    var pessoa by remember { mutableStateOf("eu") }
    var tipo by remember { mutableStateOf("salario") }
    var valor by remember { mutableStateOf("") }
    var comp by remember { mutableStateOf(mes) }
    val v = Money.parse(valor)
    CampoDinheiro(valor, { valor = it }, "Valor", grande = true)
    Rotulo("Quem recebeu")
    Segmentado(listOf("eu" to "Eu", "ela" to "Ela"), pessoa, { pessoa = it })
    Rotulo("Tipo")
    Segmentado(listOf("salario" to "Salário", "extra" to "Extra", "freela" to "Freela"), tipo, { tipo = it })
    Segmentado(listOf("13o" to "13º", "outro" to "Outro"), tipo, { tipo = it })
    CampoTexto(comp, { comp = it }, "Mês (AAAA-MM)")
    exec.aviso?.let { Text(it, color = cores.alert) }
    BotaoPrimario("Salvar", {
        exec.rodar(aoFim = { c.mudou(); aoVoltar() }) { c.api.criarEntrada(pessoa, tipo, v!!, comp, Competencia.hoje()) }
    }, Modifier.padding(top = 8.dp), habilitado = v != null && v > 0 && Competencia.valida(comp) && !exec.ocupado)
}

@Composable
private fun FormVale(c: AppContainer, aoVoltar: () -> Unit) {
    val vales = carregador(Unit) { c.api.vales() }
    val exec = rememberExecutor()
    var vale by remember { mutableStateOf<String?>(null) }
    var novo by remember { mutableStateOf("") }
    var tipo by remember { mutableStateOf("usei") }
    var valor by remember { mutableStateOf("") }
    var onde by remember { mutableStateOf("") }
    val v = Money.parse(valor)
    val lista = vales.dados.orEmpty()
    Rotulo("Qual vale")
    Chips(lista.map { it.nome } + "+ Novo", lista.firstOrNull { it.id == vale }?.nome ?: "", { n ->
        if (n == "+ Novo") vale = "__novo" else vale = lista.firstOrNull { it.nome == n }?.id
    })
    if (vale == "__novo") CampoTexto(novo, { novo = it }, "Nome do vale (ex.: Caju)")
    Segmentado(listOf("usei" to "Usei", "caiu" to "Caiu"), tipo, { tipo = it })
    CampoDinheiro(valor, { valor = it }, "Valor", grande = true)
    if (tipo == "usei") CampoTexto(onde, { onde = it }, "Onde (opcional)")
    exec.aviso?.let { Text(it, color = cores.alert) }
    BotaoPrimario("Salvar", {
        exec.rodar(aoFim = { c.mudou(); aoVoltar() }) {
            var id = vale?.takeIf { it != "__novo" }
            if (vale == "__novo" && novo.isNotBlank()) {
                c.api.criarVale(novo.trim())
                id = c.api.vales().firstOrNull { it.nome.equals(novo.trim(), true) }?.id
            }
            requireNotNull(id) { "Escolha um vale" }
            c.api.moverVale(id, tipo, v!!, onde.trim().ifBlank { null }, Competencia.hoje(), UUID.randomUUID().toString())
        }
    }, Modifier.padding(top = 8.dp), habilitado = v != null && v > 0 && vale != null && !exec.ocupado)
}

@Composable
fun NovaContaTela(c: AppContainer, mes: String, aoVoltar: () -> Unit) {
    val exec = rememberExecutor()
    var nome by remember { mutableStateOf("") }
    var valor by remember { mutableStateOf("") }
    var tipo by remember { mutableStateOf("fixa") }
    var variavel by remember { mutableStateOf(false) }
    var dia by remember { mutableStateOf("5") }
    var dono by remember { mutableStateOf("casa") }
    var inicio by remember { mutableStateOf(mes) }
    var fim by remember { mutableStateOf("") }
    val v = Money.parse(valor) ?: 0L
    val d = dia.toIntOrNull()
    val ok = nome.isNotBlank() && d != null && d in 1..31 && Competencia.valida(inicio) && (fim.isBlank() || Competencia.valida(fim)) && !exec.ocupado

    Tela {
        Topo("Conta fixa", aoVoltar)
        CampoTexto(nome, { nome = it }, "Nome (ex.: Aluguel)")
        CampoDinheiro(valor, { valor = it }, "Valor padrão")
        Rotulo("Tipo")
        Segmentado(listOf("fixa" to "Fixa", "divida" to "Dívida", "temporaria" to "Temporária"), tipo, { tipo = it })
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Valor varia todo mês", color = cores.ink, fontWeight = FontWeight.SemiBold)
                Rotulo("Luz, água: você informa o valor depois")
            }
            Interruptor(variavel) { variavel = it }
        }
        CampoTexto(dia, { dia = it.filter { ch -> ch.isDigit() } }, "Dia do vencimento", numero = true)
        Rotulo("De quem")
        Segmentado(DONOS, dono, { dono = it })
        CampoTexto(inicio, { inicio = it }, "Começa em (AAAA-MM)")
        if (tipo == "temporaria") CampoTexto(fim, { fim = it }, "Termina em (AAAA-MM)")
        exec.aviso?.let { Text(it, color = cores.alert) }
        BotaoPrimario("Salvar", {
            exec.rodar(aoFim = { c.mudou(); aoVoltar() }) {
                c.api.criarConta(nome.trim(), v, tipo, variavel, d!!, dono, inicio, if (tipo == "temporaria" && fim.isNotBlank()) fim else null)
            }
        }, habilitado = ok)
    }
}

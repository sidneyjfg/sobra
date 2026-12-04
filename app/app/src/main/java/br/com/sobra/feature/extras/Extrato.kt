package br.com.sobra.feature.extras

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import br.com.sobra.AppContainer
import br.com.sobra.core.Money
import br.com.sobra.core.ui.CargaView
import br.com.sobra.core.ui.Chips
import br.com.sobra.core.ui.Grupo
import br.com.sobra.core.ui.Icones
import br.com.sobra.core.ui.Linha
import br.com.sobra.core.ui.SeletorMes
import br.com.sobra.core.ui.Segmentado
import br.com.sobra.core.ui.Tela
import br.com.sobra.core.ui.Topo
import br.com.sobra.core.ui.Vazio
import br.com.sobra.core.ui.carregador
import br.com.sobra.core.ui.cores

private class ItemExtrato(val titulo: String, val sub: String, val valor: Long, val entrada: Boolean, val dono: String, val tipo: String, val ordem: String)

@Composable
fun ExtratoTela(c: AppContainer, mes: String, aoMudarMes: (String) -> Unit, recarga: Int, aoVoltar: () -> Unit) {
    val compras = carregador(mes to recarga) { c.api.transacoes(mes) }
    val entradas = carregador(mes to recarga) { c.api.entradas(mes) }
    val contas = carregador(mes to recarga) { c.api.contas(mes) }
    val cats = carregador(mes to recarga) { c.api.categorias(mes) }
    var filtro by remember { mutableStateOf("Todas") }
    var dono by remember { mutableStateOf("casa") }

    Tela {
        Topo("Extrato", aoVoltar)
        SeletorMes(mes, aoMudarMes)
        Chips(listOf("Todas", "Fixas", "Dívidas", "Temporárias", "Parceladas"), filtro, { filtro = it })
        Segmentado(listOf("casa" to "Casa", "eu" to "Eu", "ela" to "Ela"), dono, { dono = it })
        CargaView(compras.carga, compras.recarregar) { ts ->
            val nomes = cats.dados.orEmpty().associate { it.id to it.nome }
            val itens = mutableListOf<ItemExtrato>()
            if (filtro == "Todas") {
                ts.filter { it.dono == dono }.forEach { itens += ItemExtrato(it.estabelecimento, listOfNotNull(it.data.takeLast(5).replace('-', '/').split("/").reversed().joinToString("/"), it.categoriaId?.let { id -> nomes[id] }).joinToString(" · "), it.valor, false, it.dono, "gasto", it.data) }
                if (dono != "casa") entradas.dados.orEmpty().filter { it.pessoa == dono }.forEach { itens += ItemExtrato(it.tipo.replaceFirstChar { ch -> ch.uppercase() }, "Entrada", it.valor, true, it.pessoa, "entrada", it.recebidoEm) }
            }
            contas.dados?.let { r ->
                r.contas.filter { it.dono == dono && when (filtro) { "Fixas" -> it.tipo == "fixa"; "Dívidas" -> it.tipo == "divida"; "Temporárias" -> it.tipo == "temporaria"; "Parceladas" -> false; else -> true } }
                    .forEach { itens += ItemExtrato(it.nome, "Dia ${it.diaVenc} · ${it.tipo.replaceFirstChar { ch -> ch.uppercase() }}", it.valor, false, it.dono, "conta", "0000-00-${it.diaVenc.toString().padStart(2, '0')}") }
                if (dono == "casa" && (filtro == "Todas" || filtro == "Parceladas")) r.parcelas.forEach { itens += ItemExtrato(it.descricao, "Parcela ${it.rotulo}", it.valor, false, "casa", "parcela", "0000-00-00") }
            }
            if (itens.isEmpty()) Vazio("Nada por aqui", "Não há lançamentos neste mês com esse filtro.")
            else Grupo {
                itens.sortedByDescending { it.ordem }.forEach {
                    Linha(it.titulo, it.sub, if (it.entrada) Icones.Moeda else Icones.Carrinho, tag = if (it.entrada) "Entrada" else null,
                        valor = (if (it.entrada) "+ " else "- ") + Money.format(it.valor), valorCor = if (it.entrada) cores.primary else androidx.compose.ui.graphics.Color.Unspecified)
                }
            }
        }
    }
}

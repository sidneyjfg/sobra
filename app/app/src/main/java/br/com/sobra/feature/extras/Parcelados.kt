package br.com.sobra.feature.extras

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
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
import androidx.compose.ui.unit.sp
import br.com.sobra.AppContainer
import br.com.sobra.core.Competencia
import br.com.sobra.core.Money
import br.com.sobra.core.ui.BotaoPrimario
import br.com.sobra.core.ui.BotaoSecundario
import br.com.sobra.core.ui.CampoDinheiro
import br.com.sobra.core.ui.CampoTexto
import br.com.sobra.core.ui.CargaView
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.Etiqueta
import br.com.sobra.core.ui.Grupo
import br.com.sobra.core.ui.Icones
import br.com.sobra.core.ui.Linha
import br.com.sobra.core.ui.LinhaValor
import br.com.sobra.core.ui.Rotulo
import br.com.sobra.core.ui.Segmentado
import br.com.sobra.core.ui.Tela
import br.com.sobra.core.ui.Topo
import br.com.sobra.core.ui.Vazio
import br.com.sobra.core.ui.carregador
import br.com.sobra.core.ui.cores
import br.com.sobra.core.ui.rememberExecutor

@Composable
fun ParceladosTela(c: AppContainer, recarga: Int, aoVoltar: () -> Unit, abrir: (String) -> Unit, novo: () -> Unit) {
    val dados = carregador(recarga) { c.api.parcelados() }
    Tela {
        Topo("Parcelados", aoVoltar)
        CargaView(dados.carga, dados.recarregar) { r ->
            if (r.planos.isEmpty()) Vazio("Nenhum parcelado", "Lance uma compra parcelada pelo botão +. O app mostra quanto você paga de juros.")
            else {
                Cartao(destaque = true) {
                    LinhaValor("Você paga por mês", r.resumo.porMes, negrito = true)
                    LinhaValor("Ainda falta pagar", r.resumo.faltaPagar)
                    LinhaValor("Juros de todos os parcelados", r.resumo.jurosTotal, cor = if (r.resumo.jurosTotal > 0) cores.alert else androidx.compose.ui.graphics.Color.Unspecified)
                }
                Grupo {
                    r.planos.forEach { p ->
                        Linha(
                            p.descricao,
                            "${p.nParcelas}x de ${Money.format(p.valorParcela)} · ${p.pagas}/${p.nParcelas} pagas" + (p.terminaEm?.let { " · até ${Competencia.rotulo(it)}" } ?: ""),
                            Icones.Carrinho,
                            tag = if (p.temJuros) "Juros ${Money.format(p.juros)} (+${Money.percentual(p.percentual)})" else null, tagAlerta = true,
                            valor = Money.format(p.faltaPagar), dono = p.dono, aoTocar = { abrir(p.id) },
                        )
                    }
                }
            }
        }
        BotaoSecundario("Novo parcelado", novo)
    }
}

@Composable
fun ParceladoDetalheTela(c: AppContainer, id: String, recarga: Int, aoVoltar: () -> Unit) {
    val dados = carregador(id to recarga) { c.api.parcelado(id) }
    val exec = rememberExecutor()
    var apagar by remember { mutableStateOf(false) }
    Tela {
        Topo("Parcelado", aoVoltar)
        exec.aviso?.let { Text(it, color = cores.alert) }
        CargaView(dados.carga, dados.recarregar) { p ->
            Text(p.descricao, color = cores.ink, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            Cartao(destaque = true) {
                LinhaValor("Valor à vista", p.avista)
                LinhaValor("Você paga (${p.nParcelas}x de ${Money.format(p.valorParcela)})", p.totalPago, negrito = true)
                if (p.temJuros) {
                    LinhaValor("Juros", p.juros, cor = cores.alert, negrito = true)
                    Text("+${Money.percentual(p.percentual)} sobre o valor à vista", color = cores.alert, fontSize = 13.sp)
                } else Rotulo("Sem juros")
            }
            Text("De quem é este parcelado", color = cores.ink, fontWeight = FontWeight.SemiBold)
            Segmentado(listOf("casa" to "Casa", "eu" to "Meu", "ela" to "Dela"), p.dono, { novo -> exec.rodar(aoFim = { dados.recarregar(); c.mudou() }) { c.api.donoParcelado(id, novo) } })
            Rotulo(if (p.dono == "casa") "Sai do Livre do casal." else "Sai só do saldo de quem é, não do Livre do casal.")
            Text("Cronograma", color = cores.ink, fontWeight = FontWeight.SemiBold)
            Grupo {
                p.cronograma.forEach { it2 ->
                    Linha("${it2.rotulo} · ${Competencia.rotulo(it2.competencia)}", if (it2.status == "paga") "paga" else "em aberto", Icones.Calendario,
                        tag = if (it2.status == "paga") "Pago" else null, valor = Money.format(it2.valor),
                        aoTocar = { exec.rodar(aoFim = { dados.recarregar(); c.mudou() }) { c.api.marcarParcela(id, it2.numero, if (it2.status == "paga") "aberta" else "paga") } })
                }
            }
            Rotulo("Toque numa parcela para marcar como paga.")
            BotaoSecundario("Apagar este parcelado", { apagar = true }, perigo = true)
        }
    }
    if (apagar) {
        AlertDialog(
            onDismissRequest = { apagar = false }, containerColor = cores.surface,
            title = { Text("Apagar parcelado?", color = cores.ink) }, text = { Text("Todas as parcelas somem de todos os meses.", color = cores.muted) },
            confirmButton = { TextButton(onClick = { apagar = false; exec.rodar(aoFim = { c.mudou(); aoVoltar() }) { c.api.apagarParcelado(id) } }) { Text("Apagar", color = cores.alert) } },
            dismissButton = { TextButton(onClick = { apagar = false }) { Text("Cancelar") } },
        )
    }
}

@Composable
fun NovoParceladoTela(c: AppContainer, aoVoltar: () -> Unit) {
    val exec = rememberExecutor()
    var descricao by remember { mutableStateOf("") }
    var avista by remember { mutableStateOf("") }
    var n by remember { mutableStateOf("") }
    var parcela by remember { mutableStateOf("") }
    var primeira by remember { mutableStateOf(Competencia.atual()) }
    var atual by remember { mutableStateOf("1") }
    var dono by remember { mutableStateOf("casa") }
    val va = Money.parse(avista)
    val vp = Money.parse(parcela)
    val nn = n.toIntOrNull()
    val ok = descricao.isNotBlank() && va != null && va > 0 && vp != null && vp > 0 && nn != null && nn in 2..120 && Competencia.valida(primeira) && (atual.toIntOrNull() ?: 0) in 1..nn && !exec.ocupado

    Tela {
        Topo("Novo parcelado", aoVoltar)
        CampoTexto(descricao, { descricao = it }, "O que é")
        CampoDinheiro(avista, { avista = it }, "Valor à vista (preço da compra)")
        CampoTexto(n, { n = it.filter { ch -> ch.isDigit() } }, "Número de parcelas", numero = true)
        CampoDinheiro(parcela, { parcela = it }, "Valor de cada parcela")
        CampoTexto(atual, { atual = it.filter { ch -> ch.isDigit() } }, "Parcela em que está agora (1 se começou agora)", numero = true)
        CampoTexto(primeira, { primeira = it }, "Mês da parcela atual (AAAA-MM)")
        Rotulo("Ex.: já está na 2 de 4 e vence neste mês: parcela atual 2 e o mês de agora. As anteriores não entram.")
        Segmentado(listOf("casa" to "Casa", "eu" to "Eu", "ela" to "Ela"), dono, { dono = it })
        if (va != null && vp != null && nn != null && nn >= 2) {
            val total = vp * nn
            val juros = total - va
            Cartao(destaque = juros <= 0) {
                Text("Você paga ${Money.format(total)}", color = cores.ink, fontWeight = FontWeight.Bold)
                if (juros > 0) Text("Juros: ${Money.format(juros)} (+${Money.percentual(juros * 100.0 / va)})", color = cores.alert, fontWeight = FontWeight.SemiBold)
                else Text("Sem juros", color = cores.muted)
            }
        }
        exec.aviso?.let { Text(it, color = cores.alert) }
        BotaoPrimario("Lançar parcelado", { exec.rodar(aoFim = { c.mudou(); aoVoltar() }) { c.api.criarParcelado(descricao.trim(), va!!, nn!!, vp!!, primeira, dono, atual.toInt()) } }, habilitado = ok)
    }
}

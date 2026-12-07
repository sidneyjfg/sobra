package br.com.sobra.feature.inicio

import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import br.com.sobra.AppContainer
import br.com.sobra.core.Money
import br.com.sobra.core.net.EntradaDoMes
import br.com.sobra.core.ui.CargaView
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.Grupo
import br.com.sobra.core.ui.Icones
import br.com.sobra.core.ui.Linha
import br.com.sobra.core.ui.Rotulo
import br.com.sobra.core.ui.Tela
import br.com.sobra.core.ui.Topo
import br.com.sobra.core.ui.carregador
import br.com.sobra.core.ui.cores
import br.com.sobra.core.ui.rememberExecutor

/** Explica o Livre: de onde vêm as entradas e as contas, e deixa apagar uma entrada lançada em dobro. */
@Composable
fun ComoChegouTela(c: AppContainer, mes: String, recarga: Int, aoVoltar: () -> Unit) {
    val pote = carregador(mes to recarga) { c.api.pote(mes) }
    val entradas = carregador(mes to recarga) { c.api.entradas(mes) }
    val exec = rememberExecutor()
    var apagando by remember { mutableStateOf<EntradaDoMes?>(null) }

    Tela {
        Topo("Como chegou nesse valor", aoVoltar)
        Cartao {
            Text("A conta do Pote", color = cores.ink)
            Rotulo("Entradas − Contas do mês = Sobra.  Sobra − Gastos da casa − Comprometido = Livre.  O Livre é dividido entre vocês dois.")
            Rotulo("Pagar uma conta não muda o Livre: ela já foi descontada quando o mês começou.")
        }
        exec.aviso?.let { Text(it, color = cores.alert) }
        CargaView(entradas.carga, entradas.recarregar) { lista ->
            Rotulo("Entradas lançadas neste mês (${lista.size}) — toque para apagar uma lançada por engano")
            if (lista.isEmpty()) Rotulo("Nenhuma entrada.")
            else Grupo {
                lista.sortedBy { it.recebidoEm }.forEach { e ->
                    Linha(
                        (if (e.pessoa == "eu") "Meu " else "Dela ") + e.tipo,
                        e.recebidoEm.takeLast(5).replace('-', '/').split("/").reversed().joinToString("/"),
                        Icones.Moeda, valor = Money.format(e.valor), aoTocar = { apagando = e },
                    )
                }
            }
            val total = lista.sumOf { it.valor }
            Rotulo("Soma das entradas: ${Money.format(total)}", Modifier.padding(top = 4.dp))
        }
        pote.dados?.pote?.let { p ->
            Rotulo("Contas do mês somam ${Money.format(p.contas)}${if (p.contasEstimadas) " (algumas estimadas)" else ""}. Veja uma a uma na aba Contas.")
        }
    }
    apagando?.let { e ->
        AlertDialog(
            onDismissRequest = { apagando = null },
            containerColor = cores.surface,
            title = { Text("Apagar esta entrada?", color = cores.ink) },
            text = { Text("${if (e.pessoa == "eu") "Meu" else "Dela"} ${e.tipo} de ${Money.format(e.valor)}. O Livre do mês será recalculado.", color = cores.ink) },
            confirmButton = { TextButton(onClick = { apagando = null; exec.rodar(aoFim = { c.mudou() }) { c.api.apagarEntrada(e.id) } }) { Text("Apagar", color = cores.alert) } },
            dismissButton = { TextButton(onClick = { apagando = null }) { Text("Cancelar") } },
        )
    }
}

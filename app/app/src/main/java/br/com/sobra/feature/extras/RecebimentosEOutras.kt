package br.com.sobra.feature.extras

import androidx.compose.foundation.layout.Column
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.sobra.AppContainer
import br.com.sobra.core.Money
import br.com.sobra.core.net.Ocorrencia
import br.com.sobra.core.ui.BotaoPrimario
import br.com.sobra.core.ui.BotaoSecundario
import br.com.sobra.core.ui.CampoDinheiro
import br.com.sobra.core.ui.CampoTexto
import br.com.sobra.core.ui.CargaView
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.Grupo
import br.com.sobra.core.ui.Icones
import br.com.sobra.core.ui.Linha
import br.com.sobra.core.ui.Rotulo
import br.com.sobra.core.ui.Segmentado
import br.com.sobra.core.ui.SeletorMes
import br.com.sobra.core.ui.Tela
import br.com.sobra.core.ui.Topo
import br.com.sobra.core.ui.Vazio
import br.com.sobra.core.ui.carregador
import br.com.sobra.core.ui.cores
import br.com.sobra.core.ui.rememberExecutor

@Composable
fun RecebimentosTela(c: AppContainer, mes: String, aoMudarMes: (String) -> Unit, recarga: Int, aoVoltar: () -> Unit) {
    val dados = carregador(mes to recarga) { c.api.ocorrencias(mes) }
    val pessoas = carregador(recarga) { c.api.pessoas() }
    val exec = rememberExecutor()
    var informando by remember { mutableStateOf<Ocorrencia?>(null) }
    var editando by remember { mutableStateOf<Ocorrencia?>(null) }
    var rotulo by remember { mutableStateOf("") }
    var dia by remember { mutableStateOf("5") }
    var quem by remember { mutableStateOf("eu") }

    Tela {
        Topo("Recebimentos", aoVoltar)
        SeletorMes(mes, aoMudarMes)
        Rotulo("Lembretes de salário e extras. O app avisa no dia e repete até você informar o valor.")
        exec.aviso?.let { Text(it, color = cores.alert) }
        CargaView(dados.carga, dados.recarregar) { lista ->
            if (lista.isEmpty()) Vazio("Nenhum lembrete", "Crie um lembrete (ex.: Salário, dia 5) abaixo.")
            else Grupo {
                lista.forEach { o ->
                    val dono = pessoas.dados.orEmpty().firstOrNull { it.id == o.refId }?.let { if (it.tipo == "eu") "Meu" else "Dela" }
                    Linha(o.rotulo, "Dia ${o.diaDoMes}" + (dono?.let { " · $it" } ?: ""), Icones.Moeda, tag = if (o.informadoEm != null) "Recebido" else "Falta informar", tagAlerta = o.informadoEm == null,
                        aoTocar = { editando = o; rotulo = o.rotulo; dia = o.diaDoMes.toString(); quem = pessoas.dados.orEmpty().firstOrNull { it.id == o.refId }?.tipo ?: "eu" })
                }
            }
        }
        Cartao {
            Text(if (editando != null) "Editar lembrete" else "Novo lembrete", color = cores.ink, fontWeight = FontWeight.SemiBold)
            CampoTexto(rotulo, { rotulo = it }, "Nome (ex.: Salário)", Modifier.padding(top = 8.dp))
            CampoTexto(dia, { dia = it.filter { ch -> ch.isDigit() } }, "Dia do mês", Modifier.padding(top = 8.dp), numero = true)
            Segmentado(listOf("eu" to "Meu", "ela" to "Dela"), quem, { quem = it }, Modifier.padding(top = 8.dp))
            val d = dia.toIntOrNull()
            val ed = editando
            BotaoPrimario(if (ed != null) "Salvar alterações" else "Criar lembrete", {
                exec.rodar(aoFim = { rotulo = ""; dia = "5"; editando = null; c.mudou() }) {
                    val p = pessoas.dados.orEmpty().firstOrNull { it.tipo == quem } ?: error("Cadastre as pessoas no Início primeiro")
                    if (ed != null) c.api.editarLembrete(ed.agendaId, rotulo.trim(), d!!, p.id)
                    else c.api.criarLembrete(rotulo.trim(), d!!, p.id)
                }
            }, Modifier.padding(top = 10.dp), habilitado = rotulo.isNotBlank() && d != null && d in 1..31 && !exec.ocupado)
            if (ed != null) {
                if (ed.informadoEm == null) BotaoSecundario("Informar quanto caiu", { informando = ed }, Modifier.padding(top = 8.dp))
                BotaoSecundario("Apagar lembrete", {
                    exec.rodar(aoFim = { rotulo = ""; dia = "5"; editando = null; c.mudou() }) { c.api.apagarLembrete(ed.agendaId) }
                }, Modifier.padding(top = 8.dp), perigo = true)
                BotaoSecundario("Cancelar edição", { editando = null; rotulo = ""; dia = "5" }, Modifier.padding(top = 8.dp))
            }
        }
    }
    informando?.let { o ->
        var valor by remember(o.id) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { informando = null }, containerColor = cores.surface,
            title = { Text("${o.rotulo}: quanto caiu?", color = cores.ink) },
            text = { CampoDinheiro(valor, { valor = it }, "Valor") },
            confirmButton = {
                TextButton(onClick = {
                    val v = Money.parse(valor); informando = null
                    if (v != null && v > 0) exec.rodar(aoFim = { c.mudou() }) { c.api.informarOcorrencia(o.id, v, "salario") }
                }) { Text("Informar") }
            },
            dismissButton = { TextButton(onClick = { informando = null }) { Text("Cancelar") } },
        )
    }
}

@Composable
fun NotificacoesTela(c: AppContainer, recarga: Int, aoVoltar: () -> Unit) {
    val dados = carregador(recarga) { c.api.capturas() }
    val exec = rememberExecutor()
    Tela {
        Topo("Notificações", aoVoltar)
        Rotulo("Compras lidas das notificações do banco, com o texto guardado cifrado.")
        exec.aviso?.let { Text(it, color = cores.alert) }
        CargaView(dados.carga, dados.recarregar) { lista ->
            if (lista.isEmpty()) Vazio("Nada capturado", "Quando a leitura de notificações do banco estiver ligada, as compras aparecem aqui.")
            else Grupo {
                lista.forEach { n ->
                    Linha(n.estabelecimento ?: n.app ?: "Notificação", n.texto.take(60), Icones.Sino, tag = n.status.ifBlank { null },
                        valor = n.valor?.let { Money.format(it) }, aoTocar = { exec.rodar(aoFim = { dados.recarregar() }) { c.api.apagarCaptura(n.id) } })
                }
            }
            if (lista.isNotEmpty()) Rotulo("Toque numa notificação para apagá-la.")
        }
    }
}

@Composable
fun RevisarComprasTela(c: AppContainer, mes: String, recarga: Int, aoVoltar: () -> Unit) {
    val dados = carregador(mes to recarga) { c.api.transacoes(mes) }
    val exec = rememberExecutor()
    Tela {
        Topo("Revisar compras", aoVoltar)
        Rotulo("Compras que ainda não foram confirmadas. Confirmadas, elas entram no Pote.")
        exec.aviso?.let { Text(it, color = cores.alert) }
        CargaView(dados.carga, dados.recarregar) { todas ->
            val lista = todas.filter { it.status == "a_classificar" }
            if (lista.isEmpty()) Vazio("Tudo revisado", "Nenhuma compra esperando confirmação.")
            lista.forEach { t ->
                Cartao {
                    Text(t.estabelecimento, color = cores.ink, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                    Rotulo("${t.data} · ${Money.format(t.valor)}")
                    BotaoPrimario("Confirmar", { exec.rodar(aoFim = { c.mudou() }) { c.api.confirmarCompra(t.id) } }, Modifier.padding(top = 10.dp), habilitado = !exec.ocupado)
                    BotaoSecundario("Não é gasto, apagar", { exec.rodar(aoFim = { c.mudou() }) { c.api.apagarCompra(t.id) } }, Modifier.padding(top = 8.dp), perigo = true)
                }
            }
        }
    }
}

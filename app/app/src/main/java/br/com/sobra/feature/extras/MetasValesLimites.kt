package br.com.sobra.feature.extras

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.sobra.AppContainer
import br.com.sobra.core.Competencia
import br.com.sobra.core.Money
import br.com.sobra.core.net.Categoria
import br.com.sobra.core.net.Meta
import br.com.sobra.core.net.Vale
import br.com.sobra.core.ui.BotaoPrimario
import br.com.sobra.core.ui.BotaoSecundario
import br.com.sobra.core.ui.CampoDinheiro
import br.com.sobra.core.ui.CampoTexto
import br.com.sobra.core.ui.CargaView
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.Grupo
import br.com.sobra.core.ui.Linha
import br.com.sobra.core.ui.Icones
import br.com.sobra.core.ui.Rotulo
import br.com.sobra.core.ui.Segmentado
import br.com.sobra.core.ui.SeletorMes
import br.com.sobra.core.ui.Tela
import br.com.sobra.core.ui.Topo
import br.com.sobra.core.ui.Vazio
import br.com.sobra.core.ui.carregador
import br.com.sobra.core.ui.cores
import br.com.sobra.core.ui.rememberExecutor
import java.util.UUID

@Composable
fun Barra(fracao: Float, alerta: Boolean = false) {
    Box(Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)).background(cores.line)) {
        Box(Modifier.fillMaxWidth(fracao.coerceIn(0f, 1f)).height(8.dp).clip(RoundedCornerShape(4.dp)).background(if (alerta) cores.alert else cores.primary))
    }
}

@Composable
fun MetasTela(c: AppContainer, recarga: Int, aoVoltar: () -> Unit) {
    val dados = carregador(recarga) { c.api.metas() }
    val exec = rememberExecutor()
    var nome by remember { mutableStateOf("") }
    var alvo by remember { mutableStateOf("") }
    var depositando by remember { mutableStateOf<Meta?>(null) }
    var prazando by remember { mutableStateOf<Meta?>(null) }
    var comPrazo by remember { mutableStateOf(false) }
    var prazo by remember { mutableStateOf(java.time.YearMonth.parse(Competencia.atual()).plusMonths(5).toString()) }
    val va = Money.parse(alvo)

    Tela {
        Topo("Metas", aoVoltar)
        exec.aviso?.let { Text(it, color = cores.alert) }
        CargaView(dados.carga, dados.recarregar) { lista ->
            if (lista.isEmpty()) Vazio("Nenhuma meta ainda", "Crie uma meta (ex.: Reforma) e vá guardando um pouco todo mês.")
            lista.forEach { m ->
                val f = if (m.alvo > 0) m.guardado.toFloat() / m.alvo else 0f
                Cartao(Modifier.clip(RoundedCornerShape(16.dp)).let { it }) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(m.nome, color = cores.ink, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                        Text("${(f * 100).toInt()}%", color = cores.secondary, fontWeight = FontWeight.Bold)
                    }
                    Box(Modifier.padding(vertical = 8.dp)) { Barra(f) }
                    Rotulo("${Money.format(m.guardado)} de ${Money.format(m.alvo)} · faltam ${Money.format(m.falta)}")
                    if (m.prazo != null && m.falta > 0) {
                        Text(
                            "Até ${Competencia.rotuloLongo(m.prazo)}: guardar ${Money.format(m.mensal)} por mês" + if (m.mesesRestantes > 0) " (${m.mesesRestantes} ${if (m.mesesRestantes == 1) "mês" else "meses"})" else "",
                            color = cores.ink, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp),
                        )
                        Rotulo(
                            when {
                                m.atrasada -> "O prazo passou. Faltam ${Money.format(m.falta)}."
                                m.faltaNoMes == 0L -> "Este mês: já guardou o combinado ✓"
                                else -> "Este mês ainda faltam ${Money.format(m.faltaNoMes)}"
                            },
                            Modifier.padding(top = 2.dp),
                        )
                    } else if (m.prazo != null) Rotulo("Meta batida ✓", Modifier.padding(top = 8.dp))
                    Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        BotaoSecundario("Guardar", { depositando = m })
                        BotaoSecundario(if (m.prazo == null) "Definir prazo" else "Mudar prazo", { prazando = m })
                    }
                }
            }
        }
        Cartao {
            Text("Nova meta", color = cores.ink, fontWeight = FontWeight.SemiBold)
            CampoTexto(nome, { nome = it }, "Nome", Modifier.padding(top = 8.dp))
            CampoDinheiro(alvo, { alvo = it }, "Quanto quer juntar", Modifier.padding(top = 8.dp))
            Segmentado(listOf("sem" to "Sem prazo", "com" to "Até uma data"), if (comPrazo) "com" else "sem", { comPrazo = it == "com" }, Modifier.padding(top = 10.dp))
            if (comPrazo) {
                SeletorMes(prazo) { prazo = it }
                val meses = java.time.temporal.ChronoUnit.MONTHS.between(java.time.YearMonth.parse(Competencia.atual()), java.time.YearMonth.parse(prazo)).toInt() + 1
                if (meses < 1) Text("Escolha um mês a partir de agora.", color = cores.alert)
                else if (va != null && va > 0) Rotulo("Guardando ${Money.format((va + meses - 1) / meses)} por mês durante $meses ${if (meses == 1) "mês" else "meses"}")
            }
            BotaoPrimario("Criar meta", {
                exec.rodar(aoFim = { nome = ""; alvo = ""; comPrazo = false; c.mudou() }) { c.api.criarMeta(nome.trim(), va!!, if (comPrazo) prazo else null) }
            }, Modifier.padding(top = 10.dp), habilitado = nome.isNotBlank() && va != null && va > 0 && !exec.ocupado &&
                (!comPrazo || prazo >= Competencia.atual()))
        }
    }
    prazando?.let { m ->
        var comP by remember(m.id) { mutableStateOf(m.prazo != null) }
        var p by remember(m.id) { mutableStateOf(m.prazo ?: java.time.YearMonth.parse(Competencia.atual()).plusMonths(5).toString()) }
        AlertDialog(
            onDismissRequest = { prazando = null }, containerColor = cores.surface,
            title = { Text("Prazo de ${m.nome}", color = cores.ink) },
            text = {
                Column {
                    Segmentado(listOf("sem" to "Sem prazo", "com" to "Até uma data"), if (comP) "com" else "sem", { comP = it == "com" })
                    if (comP) SeletorMes(p) { p = it }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val novo = if (comP) p else null; prazando = null
                    exec.rodar(aoFim = { c.mudou() }) { c.api.prazoMeta(m.id, novo) }
                }, enabled = !comP || p >= Competencia.atual()) { Text("Salvar") }
            },
            dismissButton = { TextButton(onClick = { prazando = null }) { Text("Cancelar") } },
        )
    }
    depositando?.let { m ->
        var valor by remember(m.id) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { depositando = null }, containerColor = cores.surface,
            title = { Text("Guardar em ${m.nome}", color = cores.ink) },
            text = { CampoDinheiro(valor, { valor = it }, "Valor") },
            confirmButton = {
                TextButton(onClick = {
                    val v = Money.parse(valor); depositando = null
                    if (v != null && v > 0) exec.rodar(aoFim = { c.mudou() }) { c.api.depositarMeta(m.id, v, Competencia.hoje(), UUID.randomUUID().toString()) }
                }) { Text("Guardar") }
            },
            dismissButton = { TextButton(onClick = { depositando = null }) { Text("Cancelar") } },
        )
    }
}

@Composable
fun ValesTela(c: AppContainer, recarga: Int, aoVoltar: () -> Unit) {
    val dados = carregador(recarga) { c.api.vales() }
    val exec = rememberExecutor()
    var mexendo by remember { mutableStateOf<Vale?>(null) }
    var novo by remember { mutableStateOf("") }

    Tela {
        Topo("Vales", aoVoltar)
        exec.aviso?.let { Text(it, color = cores.alert) }
        CargaView(dados.carga, dados.recarregar) { lista ->
            if (lista.isEmpty()) Vazio("Nenhum vale", "Cadastre o Caju, o Alelo... Eles ficam fora do Pote, com saldo próprio.")
            else {
                Cartao {
                    Rotulo("Saldo total dos vales")
                    Text(Money.format(lista.sumOf { it.saldo }), color = cores.ink, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                }
                Grupo { lista.forEach { v -> Linha(v.nome, null, Icones.Presente, valor = Money.format(v.saldo), aoTocar = { mexendo = v }) } }
                Rotulo("Toque num vale para registrar \"usei\" ou \"caiu\".")
            }
        }
        Cartao {
            CampoTexto(novo, { novo = it }, "Novo vale (ex.: Caju)")
            BotaoPrimario("Criar vale", { exec.rodar(aoFim = { novo = ""; c.mudou() }) { c.api.criarVale(novo.trim()) } }, Modifier.padding(top = 10.dp), habilitado = novo.isNotBlank() && !exec.ocupado)
        }
    }
    mexendo?.let { v ->
        var tipo by remember(v.id) { mutableStateOf("usei") }
        var valor by remember(v.id) { mutableStateOf("") }
        var onde by remember(v.id) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { mexendo = null }, containerColor = cores.surface,
            title = { Text("${v.nome} · ${Money.format(v.saldo)}", color = cores.ink) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Segmentado(listOf("usei" to "Usei", "caiu" to "Caiu"), tipo, { tipo = it })
                    CampoDinheiro(valor, { valor = it }, "Valor")
                    if (tipo == "usei") CampoTexto(onde, { onde = it }, "Onde (opcional)")
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val x = Money.parse(valor); mexendo = null
                    if (x != null && x > 0) exec.rodar(aoFim = { c.mudou() }) { c.api.moverVale(v.id, tipo, x, onde.trim().ifBlank { null }, Competencia.hoje(), UUID.randomUUID().toString()) }
                }) { Text("Registrar") }
            },
            dismissButton = { TextButton(onClick = { mexendo = null }) { Text("Cancelar") } },
        )
    }
}

@Composable
fun LimitesTela(c: AppContainer, mes: String, recarga: Int, aoVoltar: () -> Unit) {
    val dados = carregador(mes to recarga) { c.api.categorias(mes) }
    val exec = rememberExecutor()
    var editando by remember { mutableStateOf<Categoria?>(null) }
    var nome by remember { mutableStateOf("") }
    var limite by remember { mutableStateOf("") }

    Tela {
        Topo("Categorias e limites", aoVoltar)
        Rotulo("Gasto de ${Competencia.rotuloLongo(mes)} por categoria. Você é avisado aos 80% e ao estourar.")
        exec.aviso?.let { Text(it, color = cores.alert) }
        CargaView(dados.carga, dados.recarregar) { lista ->
            if (lista.isEmpty()) Vazio("Sem categorias", "Crie categorias (Mercado, Transporte...) e, se quiser, um limite por mês.")
            lista.forEach { cat ->
                val l = cat.limiteMensal
                Cartao(Modifier.clip(RoundedCornerShape(16.dp))) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(cat.nome, color = cores.ink, fontWeight = FontWeight.SemiBold)
                        Text(Money.format(cat.gasto) + if (l != null) " / ${Money.format(l)}" else "", color = if (cat.nivel == "estourou") cores.alert else cores.ink, fontWeight = FontWeight.Bold)
                    }
                    if (l != null && l > 0) Box(Modifier.padding(top = 8.dp)) { Barra(cat.gasto.toFloat() / l, alerta = cat.nivel != "ok") }
                    BotaoSecundario(if (l == null) "Definir limite" else "Mudar limite", { editando = cat; limite = l?.let { Money.format(it).removePrefix("R$ ") } ?: "" }, Modifier.padding(top = 10.dp))
                }
            }
        }
        Cartao {
            Text("Nova categoria", color = cores.ink, fontWeight = FontWeight.SemiBold)
            CampoTexto(nome, { nome = it }, "Nome", Modifier.padding(top = 8.dp))
            BotaoPrimario("Criar categoria", { exec.rodar(aoFim = { nome = ""; c.mudou() }) { c.api.criarCategoria(nome.trim(), null) } }, Modifier.padding(top = 10.dp), habilitado = nome.isNotBlank() && !exec.ocupado)
        }
    }
    editando?.let { cat ->
        AlertDialog(
            onDismissRequest = { editando = null }, containerColor = cores.surface,
            title = { Text("Limite de ${cat.nome}", color = cores.ink) },
            text = { CampoDinheiro(limite, { limite = it }, "Limite por mês (vazio = sem limite)") },
            confirmButton = {
                TextButton(onClick = {
                    val v = Money.parse(limite); editando = null
                    exec.rodar(aoFim = { c.mudou() }) { c.api.mudarLimite(cat.id, v) }
                }) { Text("Salvar") }
            },
            dismissButton = { TextButton(onClick = { editando = null }) { Text("Cancelar") } },
        )
    }
}

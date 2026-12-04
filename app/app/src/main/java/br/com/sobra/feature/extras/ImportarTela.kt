package br.com.sobra.feature.extras

import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import br.com.sobra.AppContainer
import br.com.sobra.core.net.PreviaImportacao
import br.com.sobra.core.net.ResultadoImportacao
import br.com.sobra.core.ui.BotaoPrimario
import br.com.sobra.core.ui.Cartao
import br.com.sobra.core.ui.Grupo
import br.com.sobra.core.ui.Linha
import br.com.sobra.core.ui.Rotulo
import br.com.sobra.core.ui.Segmentado
import br.com.sobra.core.ui.Tela
import br.com.sobra.core.ui.Topo
import br.com.sobra.core.ui.cores
import br.com.sobra.core.ui.rememberExecutor
import br.com.sobra.core.Money

@Composable
fun ImportarTela(c: AppContainer, mesAtual: String, aoVoltar: () -> Unit) {
    val contexto = LocalContext.current
    val exec = rememberExecutor()
    var base64 by remember { mutableStateOf<String?>(null) }
    var previa by remember { mutableStateOf<PreviaImportacao?>(null) }
    var previsao by remember { mutableStateOf<List<String>>(emptyList()) }
    var resultado by remember { mutableStateOf<ResultadoImportacao?>(null) }
    val donos = remember { mutableStateMapOf<String, String>() }

    val escolher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        exec.rodar {
            val bytes = contexto.contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: error("Não consegui abrir o arquivo")
            val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
            // meses depois do atual entram como previsão (sem lançar entradas)
            val primeira = c.api.previaPlanilha(b64, emptyList())
            val futuros = primeira.meses.filter { it.competencia > mesAtual }.map { it.aba }
            val p = if (futuros.isEmpty()) primeira else c.api.previaPlanilha(b64, futuros)
            p.meses.flatMap { it.entradas }.map { it.descricao }.distinct().forEach { d ->
                if (d !in donos) donos[d] = if (d.contains("suzy", true) || d.contains("ela", true)) "ela" else "eu"
            }
            base64 = b64; previsao = futuros; previa = p; resultado = null
        }
    }

    Tela {
        Topo("Importar planilha", aoVoltar)
        Rotulo("Escolha o arquivo .xlsx. Primeiro você vê o que vai entrar; só grava quando confirmar.")
        exec.aviso?.let { Text(it, color = cores.alert) }
        resultado?.let { r ->
            Cartao {
                Text("Importação concluída", color = cores.ink, fontWeight = FontWeight.SemiBold)
                Rotulo("${r.linhasCriadas} contas dos meses, ${r.contasCriadas} contas novas, ${r.entradasCriadas} entradas. Já existiam: ${r.linhasJaExistiam} contas e ${r.entradasJaExistiam} entradas.")
            }
        }
        BotaoPrimario(if (previa == null) "Escolher planilha" else "Escolher outra", { escolher.launch(arrayOf("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream")) }, habilitado = !exec.ocupado)
        previa?.let { p ->
            Rotulo("Quem recebe cada entrada?")
            Grupo {
                donos.keys.sorted().forEach { d ->
                    Cartao {
                        Text(d, color = cores.ink, fontWeight = FontWeight.SemiBold)
                        Segmentado(listOf("eu" to "Meu", "ela" to "Dela"), donos[d] ?: "eu", { donos[d] = it }, Modifier.padding(top = 8.dp))
                    }
                }
            }
            Rotulo("Meses encontrados")
            Grupo {
                p.meses.forEach { m ->
                    val soma = m.entradas.sumOf { it.valor }
                    Linha(m.aba, "${m.fixos.size} contas" + if (m.previsao) " · previsão" else " · ${m.entradas.size} entradas (${Money.format(soma)})",
                        tag = if (m.avisos.isNotEmpty()) "${m.avisos.size} aviso(s)" else null, tagAlerta = m.avisos.isNotEmpty())
                }
            }
            val avisos = p.meses.flatMap { m -> m.avisos.map { "${m.aba}: $it" } }
            if (avisos.isNotEmpty()) {
                Rotulo("Avisos (não impedem; contas sem valor ficam como \"falta valor\")")
                avisos.take(12).forEach { Rotulo(it) }
                if (avisos.size > 12) Rotulo("e mais ${avisos.size - 12}.")
            }
            BotaoPrimario("Confirmar e importar", {
                exec.rodar(aoFim = { c.mudou() }) {
                    resultado = c.api.importarPlanilha(base64!!, previsao, donos.toMap()); previa = null
                }
            }, Modifier.padding(top = 4.dp), habilitado = !exec.ocupado)
        }
    }
}

package br.com.sobra.core.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import br.com.sobra.core.Carga
import br.com.sobra.core.carregar
import br.com.sobra.core.mensagemDeErro
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlin.coroutines.cancellation.CancellationException

class Carregador<T>(val carga: Carga<T>, val recarregar: () -> Unit) {
    val dados: T? get() = (carga as? Carga.Ok)?.dados
}

/** Carrega dados da API quando [chave] muda; `recarregar()` busca de novo. */
@Composable
fun <T> carregador(chave: Any?, bloco: suspend () -> T): Carregador<T> {
    // Mantém os dados antigos na tela enquanto busca os novos: assim a lista não some nem volta ao topo.
    var estado by remember { mutableStateOf<Carga<T>>(Carga.Carregando) }
    var n by remember(chave) { mutableStateOf(0) }
    LaunchedEffect(chave, n) { estado = carregar(bloco) }
    return Carregador(estado) { n++ }
}

/** Roda ações da API (salvar, apagar...) mostrando o erro em [aviso]. */
class Executor(private val escopo: CoroutineScope) {
    var aviso by mutableStateOf<String?>(null)
    var ocupado by mutableStateOf(false)

    fun rodar(aoFim: () -> Unit = {}, bloco: suspend () -> Unit) {
        escopo.launch {
            ocupado = true
            aviso = null
            try {
                bloco()
                aoFim()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                aviso = mensagemDeErro(e)
            } finally {
                ocupado = false
            }
        }
    }
}

@Composable
fun rememberExecutor(): Executor {
    val escopo = rememberCoroutineScope()
    return remember { Executor(escopo) }
}

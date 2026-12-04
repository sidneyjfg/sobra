package br.com.sobra.feature.contas

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import br.com.sobra.core.Carga
import br.com.sobra.core.carregar
import br.com.sobra.core.mensagemDeErro
import br.com.sobra.core.net.ContasResposta
import br.com.sobra.core.net.GerarResposta
import br.com.sobra.core.net.SobraApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlin.coroutines.cancellation.CancellationException

class ContasViewModel(private val api: SobraApi, private val mes: MutableStateFlow<String>) : ViewModel() {
    private val _contas = MutableStateFlow<Carga<ContasResposta>>(Carga.Carregando)
    val contas: StateFlow<Carga<ContasResposta>> = _contas.asStateFlow()
    val mesAtual: StateFlow<String> = mes.asStateFlow()

    private val _resultadoGerar = MutableStateFlow<GerarResposta?>(null)
    val resultadoGerar: StateFlow<GerarResposta?> = _resultadoGerar.asStateFlow()

    private val _aviso = MutableStateFlow<String?>(null)
    val aviso: StateFlow<String?> = _aviso.asStateFlow()

    init {
        viewModelScope.launch {
            mes.collectLatest { m ->
                _contas.value = Carga.Carregando
                _contas.value = carregar { api.contas(m) }
            }
        }
    }

    fun mudarMes(m: String) { mes.value = m }
    fun fecharResultado() { _resultadoGerar.value = null }
    fun limparAviso() { _aviso.value = null }

    fun recarregar() {
        viewModelScope.launch { _contas.value = carregar { api.contas(mes.value) } }
    }

    private fun acao(bloco: suspend () -> Unit) {
        viewModelScope.launch {
            try {
                bloco()
                _contas.value = carregar { api.contas(mes.value) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _aviso.value = mensagemDeErro(e)
            }
        }
    }

    fun informarValor(id: String, centavos: Long) = acao { api.informarValor(id, centavos) }
    fun marcarPaga(id: String, paga: Boolean) = acao { api.mudarStatus(id, if (paga) "paga" else "aberta") }
    fun tirarDoMes(id: String) = acao { api.tirarDoMes(id) }
    fun marcarParcela(planoId: String, numero: Int, paga: Boolean) = acao { api.marcarParcela(planoId, numero, if (paga) "paga" else "aberta") }

    /** Botão "Gerar próximo mês": só roda quando você confirma. */
    fun gerarProximo() {
        viewModelScope.launch {
            try {
                _resultadoGerar.value = api.gerarProximoMes(mes.value)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _aviso.value = mensagemDeErro(e)
            }
        }
    }

    /** Depois de gerar, vai para o mês novo. */
    fun irPara(m: String) { mes.value = m }
}

package br.com.sobra.feature.lancar

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import br.com.sobra.core.mensagemDeErro
import br.com.sobra.core.net.SobraApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.util.UUID
import kotlin.coroutines.cancellation.CancellationException

class LancarViewModel(private val api: SobraApi) : ViewModel() {
    private val _msg = MutableStateFlow<String?>(null)
    val mensagem: StateFlow<String?> = _msg.asStateFlow()
    private val _erro = MutableStateFlow(false)
    val erro: StateFlow<Boolean> = _erro.asStateFlow()
    private val _salvando = MutableStateFlow(false)
    val salvando: StateFlow<Boolean> = _salvando.asStateFlow()

    fun limpar() { _msg.value = null }

    private fun executar(sucesso: String, aoSalvar: () -> Unit, bloco: suspend () -> Unit) {
        viewModelScope.launch {
            _salvando.value = true
            try {
                bloco()
                _erro.value = false
                _msg.value = sucesso
                aoSalvar()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _erro.value = true
                _msg.value = mensagemDeErro(e)
            } finally {
                _salvando.value = false
            }
        }
    }

    fun compra(valor: Long, local: String, dono: String, data: String, vencimento: String?, aoSalvar: () -> Unit) =
        executar("Compra lançada", aoSalvar) { api.criarCompra(valor, local, dono, data, vencimento, UUID.randomUUID().toString()) }

    fun entrada(pessoa: String, tipo: String, valor: Long, competencia: String, data: String, aoSalvar: () -> Unit) =
        executar("Entrada lançada", aoSalvar) { api.criarEntrada(pessoa, tipo, valor, competencia, data) }

    fun parcelado(descricao: String, avista: Long, n: Int, parcela: Long, primeira: String, dono: String, aoSalvar: () -> Unit) =
        executar("Parcelado lançado", aoSalvar) { api.criarParcelado(descricao, avista, n, parcela, primeira, dono) }
}

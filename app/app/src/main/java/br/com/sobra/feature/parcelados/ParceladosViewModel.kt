package br.com.sobra.feature.parcelados

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import br.com.sobra.core.Carga
import br.com.sobra.core.carregar
import br.com.sobra.core.mensagemDeErro
import br.com.sobra.core.net.Parcelado
import br.com.sobra.core.net.ParceladosResposta
import br.com.sobra.core.net.SobraApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlin.coroutines.cancellation.CancellationException

class ParceladosViewModel(private val api: SobraApi) : ViewModel() {
    private val _lista = MutableStateFlow<Carga<ParceladosResposta>>(Carga.Carregando)
    val lista: StateFlow<Carga<ParceladosResposta>> = _lista.asStateFlow()

    init { recarregar() }

    fun recarregar() {
        viewModelScope.launch {
            _lista.value = Carga.Carregando
            _lista.value = carregar { api.parcelados() }
        }
    }
}

class ParceladoDetalheViewModel(private val api: SobraApi, private val id: String) : ViewModel() {
    private val _detalhe = MutableStateFlow<Carga<Parcelado>>(Carga.Carregando)
    val detalhe: StateFlow<Carga<Parcelado>> = _detalhe.asStateFlow()
    private val _aviso = MutableStateFlow<String?>(null)
    val aviso: StateFlow<String?> = _aviso.asStateFlow()
    private val _apagado = MutableStateFlow(false)
    val apagado: StateFlow<Boolean> = _apagado.asStateFlow()

    init { recarregar() }

    fun recarregar() {
        viewModelScope.launch { _detalhe.value = carregar { api.parcelado(id) } }
    }

    fun marcar(numero: Int, paga: Boolean) = executar { api.marcarParcela(id, numero, if (paga) "paga" else "aberta") }

    fun apagar() = executar(recarregarDepois = false) {
        api.apagarParcelado(id)
        _apagado.value = true
    }

    private fun executar(recarregarDepois: Boolean = true, bloco: suspend () -> Unit) {
        viewModelScope.launch {
            try {
                bloco()
                if (recarregarDepois) _detalhe.value = carregar { api.parcelado(id) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _aviso.value = mensagemDeErro(e)
            }
        }
    }
}

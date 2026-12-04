package br.com.sobra.feature.pote

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import br.com.sobra.core.Carga
import br.com.sobra.core.carregar
import br.com.sobra.core.net.PoteResposta
import br.com.sobra.core.net.SobraApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlin.coroutines.cancellation.CancellationException

class PoteViewModel(private val api: SobraApi, private val mes: MutableStateFlow<String>) : ViewModel() {
    private val _pote = MutableStateFlow<Carga<PoteResposta>>(Carga.Carregando)
    val pote: StateFlow<Carga<PoteResposta>> = _pote.asStateFlow()
    val mesAtual: StateFlow<String> = mes.asStateFlow()

    private val _pessoasFaltando = MutableStateFlow(false)
    val pessoasFaltando: StateFlow<Boolean> = _pessoasFaltando.asStateFlow()

    init {
        viewModelScope.launch {
            mes.collectLatest { m ->
                _pote.value = Carga.Carregando
                _pote.value = carregar { api.pote(m) }
                verificarPessoas()
            }
        }
    }

    fun mudarMes(m: String) { mes.value = m }

    fun recarregar() {
        viewModelScope.launch {
            _pote.value = Carga.Carregando
            _pote.value = carregar { api.pote(mes.value) }
            verificarPessoas()
        }
    }

    fun criarPessoas(eu: String, ela: String) {
        viewModelScope.launch {
            try {
                val atuais = api.pessoas()
                if (atuais.none { it.tipo == "eu" }) api.criarPessoa(eu, "eu")
                if (atuais.none { it.tipo == "ela" }) api.criarPessoa(ela, "ela")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // a tela mostra o cadastro de novo se não deu certo
            }
            verificarPessoas()
        }
    }

    private suspend fun verificarPessoas() {
        try {
            val ps = api.pessoas()
            _pessoasFaltando.value = ps.none { it.tipo == "eu" } || ps.none { it.tipo == "ela" }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // sem rede: não mostra o cadastro
        }
    }
}

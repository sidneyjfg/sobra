package br.com.sobra.feature.perfil

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import br.com.sobra.core.Carga
import br.com.sobra.core.carregar
import br.com.sobra.core.net.Pessoa
import br.com.sobra.core.net.SobraApi
import br.com.sobra.core.auth.TokenStore
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

class PerfilViewModel(private val api: SobraApi, private val tokens: TokenStore) : ViewModel() {
    private val _pessoas = MutableStateFlow<Carga<List<Pessoa>>>(Carga.Carregando)
    val pessoas: StateFlow<Carga<List<Pessoa>>> = _pessoas.asStateFlow()

    init { viewModelScope.launch { _pessoas.value = carregar { api.pessoas() } } }

    /** Avisa o servidor (que derruba a sessão) e limpa os tokens daqui, mesmo se a rede falhar. */
    fun sair(todos: Boolean) {
        viewModelScope.launch {
            try { if (todos) api.sairDeTodos() else api.sair() } catch (_: Exception) { }
            tokens.limpar()
        }
    }
}

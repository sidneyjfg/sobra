package br.com.sobra

import android.app.Application
import android.content.Context
import androidx.core.content.edit
import br.com.sobra.core.Competencia
import br.com.sobra.core.auth.TokenStore
import br.com.sobra.core.net.SobraApi
import br.com.sobra.core.update.AtualizadorDoApp
import kotlinx.coroutines.flow.MutableStateFlow

/** Montagem manual das dependências (app pequeno: dispensa framework de injeção). */
class AppContainer(contexto: Context) {
    val tokens = TokenStore(contexto)
    val api = SobraApi(BuildConfig.API_BASE_URL, tokens)
    val atualizador = AtualizadorDoApp(contexto)

    /** Mês que o Início e as Contas estão mostrando. */
    val mes = MutableStateFlow(Competencia.atual())

    /** Sobe a cada gravação: as telas abertas buscam os dados de novo. */
    val recarga = MutableStateFlow(0)
    fun mudou() { recarga.value++ }

    private val prefs = contexto.getSharedPreferences("sobra_prefs", Context.MODE_PRIVATE)

    /** Modo escuro: null = seguir o sistema. */
    val escuro = MutableStateFlow(if (prefs.contains("escuro")) prefs.getBoolean("escuro", false) else null)
    fun definirEscuro(v: Boolean) {
        prefs.edit { putBoolean("escuro", v) }
        escuro.value = v
    }
}

class SobraApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}

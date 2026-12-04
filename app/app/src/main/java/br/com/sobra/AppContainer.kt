package br.com.sobra

import android.app.Application
import android.content.Context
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
}

class SobraApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}

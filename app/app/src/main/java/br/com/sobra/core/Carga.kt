package br.com.sobra.core

import br.com.sobra.core.net.ApiException
import kotlin.coroutines.cancellation.CancellationException

/** Estado de uma tela que carrega dados da API. */
sealed interface Carga<out T> {
    data object Carregando : Carga<Nothing>
    data class Erro(val mensagem: String) : Carga<Nothing>
    data class Ok<T>(val dados: T) : Carga<T>
}

fun mensagemDeErro(e: Exception): String = when (e) {
    is ApiException -> e.message ?: "Erro no servidor"
    else -> "Algo deu errado. Tente de novo."
}

suspend fun <T> carregar(bloco: suspend () -> T): Carga<T> = try {
    Carga.Ok(bloco())
} catch (e: CancellationException) {
    throw e
} catch (e: Exception) {
    Carga.Erro(mensagemDeErro(e))
}

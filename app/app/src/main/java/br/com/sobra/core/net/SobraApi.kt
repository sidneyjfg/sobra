package br.com.sobra.core.net

import br.com.sobra.core.auth.TokenStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

class ApiException(val status: Int, mensagem: String) : Exception(mensagem)

/**
 * Cliente da API do Sobra. Só fala HTTPS, manda o access token em todo pedido
 * e, se a API responder 401, troca o refresh token uma vez e repete o pedido.
 */
class SobraApi(
    private val baseUrl: String,
    private val tokens: TokenStore,
) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()
    private val travaRefresh = Mutex()
    private val tipoJson = "application/json; charset=utf-8".toMediaType()

    private class Resp(val codigo: Int, val corpo: String)

    private fun executar(metodo: String, caminho: String, corpo: String?, token: String?): Resp {
        val b = Request.Builder().url(baseUrl.trimEnd('/') + caminho)
        token?.let { b.header("Authorization", "Bearer $it") }
        val body = when {
            corpo != null -> corpo.toRequestBody(tipoJson)
            metodo == "POST" || metodo == "PATCH" || metodo == "PUT" -> "{}".toRequestBody(tipoJson)
            else -> null
        }
        b.method(metodo, body)
        try {
            http.newCall(b.build()).execute().use { r -> return Resp(r.code, r.body?.string() ?: "") }
        } catch (e: IOException) {
            throw ApiException(0, "Sem conexão com o servidor")
        }
    }

    private fun mensagem(r: Resp): String {
        val e = try { json.decodeFromString(ErroApi.serializer(), r.corpo) } catch (x: Exception) { null }
        return e?.erro ?: "Erro ${r.codigo}"
    }

    private suspend fun enviar(metodo: String, caminho: String, corpo: String? = null, autenticado: Boolean = true): String =
        withContext(Dispatchers.IO) {
            var r = executar(metodo, caminho, corpo, if (autenticado) tokens.access else null)
            if (r.codigo == 401 && autenticado && tokens.refresh != null) {
                if (renovar(tokens.access)) r = executar(metodo, caminho, corpo, tokens.access)
            }
            if (r.codigo !in 200..299) throw ApiException(r.codigo, mensagem(r))
            r.corpo
        }

    /** Troca o refresh por um novo par. Só um pedido renova por vez; os outros reaproveitam. */
    private suspend fun renovar(tokenAntigo: String?): Boolean = travaRefresh.withLock {
        if (tokens.access != tokenAntigo) return true
        val refresh = tokens.refresh ?: return false
        val r = executar("POST", "/auth/refresh", objeto { put("refreshToken", refresh) }, null)
        if (r.codigo in 200..299) {
            val s = json.decodeFromString(Sessao.serializer(), r.corpo)
            tokens.salvar(s.accessToken, s.refreshToken)
            true
        } else {
            if (r.codigo == 401 || r.codigo == 403) tokens.limpar() // sessão encerrada: volta para o login
            false
        }
    }

    private fun objeto(bloco: JsonObjectBuilder.() -> Unit): String = buildJsonObject(bloco).toString()
    private suspend fun <T> get(caminho: String, s: KSerializer<T>, autenticado: Boolean = true): T = json.decodeFromString(s, enviar("GET", caminho, autenticado = autenticado))
    private suspend fun <T> post(caminho: String, corpo: String, s: KSerializer<T>): T = json.decodeFromString(s, enviar("POST", caminho, corpo))

    // ---------- login
    suspend fun entrarComGoogle(idToken: String): Sessao {
        val corpo = withContext(Dispatchers.IO) { enviar("POST", "/auth/google", objeto { put("idToken", idToken) }, autenticado = false) }
        val s = json.decodeFromString(Sessao.serializer(), corpo)
        tokens.salvar(s.accessToken, s.refreshToken)
        return s
    }
    suspend fun sair() {
        try { enviar("POST", "/auth/logout") } catch (e: ApiException) { /* já estava fora */ }
        tokens.limpar()
    }
    suspend fun sairDeTodos() {
        enviar("POST", "/auth/logout-all")
        tokens.limpar()
    }

    // ---------- Pote, contas e mês
    suspend fun versaoDaApi(): String? = get("/health", SaudeResposta.serializer(), autenticado = false).versao
    suspend fun pote(mes: String): PoteResposta = get("/months/$mes/pote", PoteResposta.serializer())
    suspend fun contas(mes: String): ContasResposta = get("/months/$mes/bills", ContasResposta.serializer())
    suspend fun gerarProximoMes(mes: String): GerarResposta = post("/months/$mes/generate-next", "{}", GerarResposta.serializer())
    suspend fun informarValor(instanciaId: String, valor: Long) { enviar("PATCH", "/bill-instances/$instanciaId", objeto { put("valor", valor) }) }
    suspend fun mudarStatus(instanciaId: String, status: String) { enviar("PATCH", "/bill-instances/$instanciaId", objeto { put("status", status) }) }
    suspend fun tirarDoMes(instanciaId: String) { enviar("DELETE", "/bill-instances/$instanciaId") }

    // ---------- parcelados
    suspend fun parcelados(): ParceladosResposta = get("/installments", ParceladosResposta.serializer())
    suspend fun parcelado(id: String): Parcelado = get("/installments/$id", Parcelado.serializer())
    suspend fun criarParcelado(descricao: String, avista: Long, nParcelas: Int, valorParcela: Long, primeira: String, dono: String): Parcelado =
        post("/installments", objeto {
            put("descricao", descricao); put("valorAvista", avista); put("nParcelas", nParcelas)
            put("valorParcela", valorParcela); put("primeiraCompetencia", primeira); put("dono", dono)
        }, Parcelado.serializer())
    suspend fun marcarParcela(planoId: String, numero: Int, status: String) {
        enviar("PATCH", "/installments/$planoId/parcelas/$numero", objeto { put("status", status) })
    }
    suspend fun apagarParcelado(id: String) { enviar("DELETE", "/installments/$id") }

    // ---------- lançamentos
    suspend fun criarCompra(valor: Long, estabelecimento: String, dono: String, data: String, vencimento: String?, clientId: String) {
        enviar("POST", "/transactions", objeto {
            put("valor", valor); put("estabelecimento", estabelecimento); put("dono", dono); put("data", data)
            if (vencimento != null) put("vencimento", vencimento)
            put("clientId", clientId)
        })
    }
    suspend fun criarEntrada(pessoa: String, tipo: String, valor: Long, competencia: String, recebidoEm: String) {
        enviar("POST", "/incomes", objeto {
            put("pessoa", pessoa); put("tipo", tipo); put("valor", valor); put("competencia", competencia); put("recebidoEm", recebidoEm)
        })
    }

    // ---------- pessoas
    suspend fun pessoas(): List<Pessoa> = get("/people", ListSerializer(Pessoa.serializer()))
    suspend fun criarPessoa(nome: String, tipo: String) { enviar("POST", "/people", objeto { put("nome", nome); put("tipo", tipo) }) }
}

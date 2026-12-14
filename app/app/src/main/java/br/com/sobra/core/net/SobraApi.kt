package br.com.sobra.core.net

import br.com.sobra.core.auth.TokenStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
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
        if (token == DemoServidor.TOKEN) { val d = DemoServidor.atender(metodo, caminho, corpo); return Resp(d.codigo, d.corpo) }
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
    suspend fun criarParcelado(descricao: String, avista: Long, nParcelas: Int, valorParcela: Long, primeira: String, dono: String, parcelaAtual: Int = 1): Parcelado =
        post("/installments", objeto {
            put("descricao", descricao); put("valorAvista", avista); put("nParcelas", nParcelas)
            put("valorParcela", valorParcela); put("primeiraCompetencia", primeira); put("dono", dono); put("parcelaAtual", parcelaAtual)
        }, Parcelado.serializer())
    suspend fun marcarParcela(planoId: String, numero: Int, status: String) {
        enviar("PATCH", "/installments/$planoId/parcelas/$numero", objeto { put("status", status) })
    }
    suspend fun donoParcelado(id: String, dono: String) { enviar("PATCH", "/installments/$id", objeto { put("dono", dono) }) }
    suspend fun apagarParcelado(id: String) { enviar("DELETE", "/installments/$id") }

    // ---------- lançamentos
    suspend fun criarCompra(valor: Long, estabelecimento: String, dono: String, data: String, vencimento: String?, clientId: String, categoriaId: String? = null) {
        enviar("POST", "/transactions", objeto {
            put("valor", valor); put("estabelecimento", estabelecimento); put("dono", dono); put("data", data)
            if (vencimento != null) put("vencimento", vencimento)
            if (categoriaId != null) put("categoriaId", categoriaId)
            put("clientId", clientId)
        })
    }
    suspend fun criarEntrada(pessoa: String, tipo: String, valor: Long, competencia: String, recebidoEm: String) {
        enviar("POST", "/incomes", objeto {
            put("pessoa", pessoa); put("tipo", tipo); put("valor", valor); put("competencia", competencia); put("recebidoEm", recebidoEm)
        })
    }

    // ---------- pessoas

    // --- categorias, extrato, entradas
    suspend fun categorias(mes: String): List<Categoria> = get("/months/$mes/categories", ListSerializer(Categoria.serializer()))
    suspend fun criarCategoria(nome: String, limite: Long?) { enviar("POST", "/categories", objeto { put("nome", nome); if (limite != null) put("limiteMensal", limite) }) }
    suspend fun mudarLimite(id: String, limite: Long?) { enviar("PATCH", "/categories/$id", objeto { if (limite != null) put("limiteMensal", limite) else put("limiteMensal", JsonNull) }) }
    suspend fun cartoes(mes: String): CartoesDoMes = get("/months/$mes/cards", CartoesDoMes.serializer())
    suspend fun criarCartao(nome: String, titular: String, quem: String?, limite: Long?) {
        enviar("POST", "/cards", objeto { put("nome", nome); put("titular", titular); if (titular == "outro" && !quem.isNullOrBlank()) put("quem", quem); if (limite != null) put("limite", limite) })
    }
    suspend fun editarCartao(id: String, nome: String, titular: String, quem: String?, limite: Long?) {
        enviar("PATCH", "/cards/$id", objeto {
            put("nome", nome); put("titular", titular)
            if (titular == "outro" && !quem.isNullOrBlank()) put("quem", quem) else put("quem", JsonNull)
            if (limite != null) put("limite", limite) else put("limite", JsonNull)
        })
    }
    suspend fun apagarCartao(id: String) { enviar("DELETE", "/cards/$id") }
    suspend fun transacoes(mes: String): List<Transacao> = get("/months/$mes/transactions", ListSerializer(Transacao.serializer()))
    suspend fun confirmarCompra(id: String) { enviar("PATCH", "/transactions/$id", objeto { put("status", "confirmada") }) }
    suspend fun apagarCompra(id: String) { enviar("DELETE", "/transactions/$id") }
    suspend fun entradas(mes: String): List<EntradaDoMes> = get("/months/$mes/incomes", ListSerializer(EntradaDoMes.serializer()))

    // --- contas fixas
    suspend fun criarConta(nome: String, valor: Long, tipo: String, variavel: Boolean, diaVenc: Int, dono: String, inicio: String, fim: String?) {
        enviar("POST", "/bills", objeto {
            put("nome", nome); put("valorPadrao", valor); put("tipo", tipo); put("variavel", variavel)
            put("diaVenc", diaVenc); put("dono", dono); put("inicio", inicio)
            if (fim != null) put("fim", fim)
        })
    }

    // --- dívidas
    suspend fun dividas(): List<Divida> = get("/debts", ListSerializer(Divida.serializer()))
    suspend fun criarDivida(pessoaId: String, forma: String, total: Long, descricao: String?, parcelas: Int?, dono: String = "eu", origem: String? = null, vence: String? = null) {
        enviar("POST", "/debts", objeto {
            put("pessoaId", pessoaId); put("forma", forma); put("total", total)
            if (!descricao.isNullOrBlank()) put("descricao", descricao)
            if (parcelas != null) put("parcelas", parcelas)
            put("dono", dono)
            if (origem != null) put("origem", origem)
            if (vence != null) put("vence", vence)
        })
    }
    suspend fun ajustarDivida(id: String, dono: String, origem: String?, vence: String?, total: Long, descricao: String?, forma: String) {
        enviar("PATCH", "/debts/$id", objeto {
            put("dono", dono); put("total", total); put("forma", forma)
            put("descricao", descricao?.let { kotlinx.serialization.json.JsonPrimitive(it) } ?: kotlinx.serialization.json.JsonNull)
            put("origem", origem?.let { kotlinx.serialization.json.JsonPrimitive(it) } ?: kotlinx.serialization.json.JsonNull)
            put("vence", vence?.let { kotlinx.serialization.json.JsonPrimitive(it) } ?: kotlinx.serialization.json.JsonNull)
        })
    }
    suspend fun reabrirDivida(id: String) { enviar("POST", "/debts/$id/reopen", objeto { }) }
    suspend fun apagarDivida(id: String) { enviar("DELETE", "/debts/$id") }
    suspend fun pagarDivida(id: String, valor: Long, data: String, clientId: String) {
        enviar("POST", "/debts/$id/payments", objeto { put("valor", valor); put("data", data); put("clientId", clientId) })
    }

    // --- vales
    suspend fun vales(): List<Vale> = get("/vouchers", ListSerializer(Vale.serializer()))
    suspend fun criarVale(nome: String) { enviar("POST", "/vouchers", objeto { put("nome", nome) }) }
    suspend fun movimentosDoVale(id: String): List<MovimentoVale> = get("/vouchers/$id/moves", ListSerializer(MovimentoVale.serializer()))
    suspend fun moverVale(id: String, tipo: String, valor: Long, onde: String?, data: String, clientId: String) {
        enviar("POST", "/vouchers/$id/moves", objeto {
            put("tipo", tipo); put("valor", valor); put("data", data); put("clientId", clientId)
            if (!onde.isNullOrBlank()) put("onde", onde)
        })
    }

    // --- metas
    suspend fun metas(): List<Meta> = get("/goals", ListSerializer(Meta.serializer()))
    suspend fun criarMeta(nome: String, alvo: Long, prazo: String? = null) {
        enviar("POST", "/goals", objeto { put("nome", nome); put("alvo", alvo); if (prazo != null) put("prazo", prazo) })
    }
    /** prazo = null tira o prazo da meta. */
    suspend fun prazoMeta(id: String, prazo: String?) {
        enviar("PATCH", "/goals/$id", objeto { if (prazo == null) put("prazo", kotlinx.serialization.json.JsonNull) else put("prazo", prazo) })
    }
    suspend fun depositarMeta(id: String, valor: Long, data: String, clientId: String) {
        enviar("POST", "/goals/$id/deposits", objeto { put("valor", valor); put("data", data); put("clientId", clientId) })
    }

    // --- recebimentos (avisos)
    suspend fun ocorrencias(mes: String): List<Ocorrencia> = get("/months/$mes/schedule-occurrences", ListSerializer(Ocorrencia.serializer()))
    suspend fun informarOcorrencia(id: String, valor: Long, tipo: String) {
        enviar("POST", "/schedule-occurrences/$id/informar", objeto { put("valor", valor); put("tipo", tipo) })
    }
    suspend fun criarLembrete(rotulo: String, dia: Int, pessoaId: String) {
        enviar("POST", "/schedules", objeto { put("alvo", "income"); put("refId", pessoaId); put("rotulo", rotulo); put("diaDoMes", dia) })
    }

    suspend fun editarLembrete(agendaId: String, rotulo: String, dia: Int, pessoaId: String) {
        enviar("PATCH", "/schedules/$agendaId", objeto { put("rotulo", rotulo); put("diaDoMes", dia); put("refId", pessoaId) })
    }
    suspend fun apagarLembrete(agendaId: String) { enviar("DELETE", "/schedules/$agendaId") }

    suspend fun limparTudo() { enviar("POST", "/admin/limpar-tudo", objeto { put("confirmacao", "LIMPAR TUDO") }) }
    suspend fun apagarEntrada(id: String) { enviar("DELETE", "/incomes/$id") }
    suspend fun editarConta(billId: String, nome: String, dono: String) { enviar("PATCH", "/bills/$billId", objeto { put("nome", nome); put("dono", dono) }) }
    suspend fun apagarConta(billId: String) { enviar("DELETE", "/bills/$billId") }

    // --- importação da planilha
    private fun corpoImportacao(base64: String, previsao: List<String>, donos: Map<String, String>) = objeto {
        put("arquivoBase64", base64)
        put("previsao", kotlinx.serialization.json.JsonArray(previsao.map { kotlinx.serialization.json.JsonPrimitive(it) }))
        put("donosDasEntradas", kotlinx.serialization.json.JsonObject(donos.mapValues { kotlinx.serialization.json.JsonPrimitive(it.value) }))
    }
    suspend fun previaPlanilha(base64: String, previsao: List<String>): PreviaImportacao =
        post("/imports/preview", corpoImportacao(base64, previsao, emptyMap()), PreviaImportacao.serializer())
    suspend fun importarPlanilha(base64: String, previsao: List<String>, donos: Map<String, String>): ResultadoImportacao =
        post("/imports/confirm", corpoImportacao(base64, previsao, donos), ResultadoImportacao.serializer())

    // --- notificações capturadas
    suspend fun capturas(): List<Captura> = get("/notifications/captures", ListSerializer(Captura.serializer()))
    suspend fun apagarCaptura(id: String) { enviar("DELETE", "/notifications/captures/$id") }

    // --- configurações
    suspend fun configuracoes(): Configuracoes = get("/settings", Configuracoes.serializer())
    suspend fun mudarTema(tema: String) { enviar("PATCH", "/settings", objeto { put("tema", tema) }) }

    suspend fun pessoas(): List<Pessoa> = get("/people", ListSerializer(Pessoa.serializer()))
    suspend fun criarPessoa(nome: String, tipo: String) { enviar("POST", "/people", objeto { put("nome", nome); put("tipo", tipo) }) }
}

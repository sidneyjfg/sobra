package br.com.sobra.core.net

import br.com.sobra.core.Competencia
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull
import java.util.UUID

/**
 * Servidor de demonstração que roda só no aparelho: dados de exemplo, nada vai para a internet.
 * Responde como a API (mesmos caminhos e formatos) para o app se comportar igual a uma conta normal.
 * Os dados ficam na memória: fechar o app volta ao exemplo inicial.
 */
object DemoServidor {
    const val TOKEN = "demo-local"

    class Resposta(val codigo: Int, val corpo: String)

    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private fun id() = UUID.randomUUID().toString()

    private class Entrada(val id: String, val pessoa: String, val tipo: String, val valor: Long, val competencia: String, val recebidoEm: String)
    private class Conta(val id: String, var nome: String, val tipo: String, val variavel: Boolean, var dono: String, val diaVenc: Int, val valorPadrao: Long)
    private class Instancia(val id: String, val contaId: String, val competencia: String, var valor: Long, var estimada: Boolean, var status: String, var pagoEm: String?)
    private class Parcela(val numero: Int, val competencia: String, val valor: Long, var status: String)
    private class Plano(val id: String, val descricao: String, var dono: String, val n: Int, val valorParcela: Long, val avista: Long, val parcelas: MutableList<Parcela>)
    private class Pagamento(val dividaId: String, val valor: Long)

    private val pessoas = mutableListOf<Pessoa>()
    private val entradas = mutableListOf<Entrada>()
    private val contas = mutableListOf<Conta>()
    private val instancias = mutableListOf<Instancia>()
    private val planos = mutableListOf<Plano>()
    private val dividas = mutableListOf<Divida>()
    private val compras = mutableListOf<Transacao>()
    private val vales = mutableListOf<Vale>()
    private val movimentos = mutableMapOf<String, MutableList<MovimentoVale>>()
    private val metas = mutableListOf<Meta>()
    private val guardadoNoMes = mutableMapOf<String, Long>()
    /** Mesmo cálculo da API: parcela do mês = (falta) / meses até o prazo, contando o mês atual. */
    private fun comPlano(g: Meta): Meta {
        val prazo = g.prazo ?: return g.copy(mesesRestantes = 0, mensal = 0, faltaNoMes = 0, atrasada = false)
        val falta = (g.alvo - g.guardado).coerceAtLeast(0)
        if (falta == 0L) return g.copy(mesesRestantes = 0, mensal = 0, faltaNoMes = 0, atrasada = false)
        val meses = java.time.temporal.ChronoUnit.MONTHS.between(java.time.YearMonth.parse(Competencia.atual()), java.time.YearMonth.parse(prazo)).toInt() + 1
        if (meses < 1) return g.copy(mesesRestantes = 0, mensal = falta, faltaNoMes = falta, atrasada = true)
        val noMes = guardadoNoMes[g.id] ?: 0L
        val mensal = (falta + noMes + meses - 1) / meses
        return g.copy(mesesRestantes = meses, mensal = mensal, faltaNoMes = (mensal - noMes).coerceAtLeast(0), atrasada = false)
    }
    private val agendas = mutableListOf<Ocorrencia>()
    private val categorias = mutableListOf<Categoria>()
    private val cartoesDemo = mutableListOf<CartaoMes>()
    private var tema = "sistema"
    private var semeado = false

    private fun mes(base: String, d: Int) = java.time.YearMonth.parse(base).plusMonths(d.toLong()).toString()

    @Synchronized
    private fun semear() {
        if (semeado) return
        semeado = true
        val hoje = Competencia.atual()
        val eu = Pessoa(id(), "Rafa", "eu"); val ela = Pessoa(id(), "Bia", "ela"); val tio = Pessoa(id(), "Tio Beto", "outro")
        pessoas += listOf(eu, ela, tio)
        for (d in -11..1) {
            val m = mes(hoje, d)
            entradas += Entrada(id(), "eu", "salario", if (d < -6) 580000 else 600000, m, "$m-05")
            entradas += Entrada(id(), "ela", "salario", if (d < -6) 480000 else 500000, m, "$m-07")
            if (d == -1 || d == -6) entradas += Entrada(id(), "eu", "extra", 80000, m, "$m-20")
        }
        fun conta(nome: String, valor: Long, dia: Int, dono: String = "casa", variavel: Boolean = false): Conta {
            val c = Conta(id(), nome, "fixa", variavel, dono, dia, valor)
            contas += c
            for (d in -11..3) {
                val m = mes(hoje, d)
                val paga = d < 0 || (d == 0 && dia < java.time.LocalDate.now().dayOfMonth)
                instancias += Instancia(id(), c.id, m, valor, variavel && d >= 0, if (paga) "paga" else "aberta", if (paga) "$m-%02d".format(dia) else null)
            }
            return c
        }
        conta("Aluguel", 180000, 5)
        conta("Condomínio", 45000, 8)
        conta("Luz", 18000, 12, variavel = true)
        conta("Internet", 12000, 15)
        conta("Streaming", 5500, 20)
        conta("Academia", 11000, 10, dono = "eu")
        conta("Celular", 6000, 18, dono = "ela")
        fun plano(desc: String, dono: String, n: Int, parcela: Long, iniciouHa: Int) {
            val ps = mutableListOf<Parcela>()
            for (k in 1..n) {
                val m = mes(hoje, k - 1 - iniciouHa)
                ps += Parcela(k, m, parcela, if (m < hoje) "paga" else "aberta")
            }
            planos += Plano(id(), desc, dono, n, parcela, parcela * n, ps)
        }
        plano("Fogão", "casa", 6, 19000, 9)
        plano("Geladeira", "casa", 12, 24000, 8)
        plano("Sofá", "casa", 10, 28000, 3)
        plano("Curso de inglês", "eu", 6, 15000, 1)
        dividas += Divida(id(), tio.id, tio.nome, "pix", 120000, 80000, "Empréstimo do notebook", null, "eu", mes(hoje, -2), hoje)
        dividas += Divida(id(), tio.id, tio.nome, "cartao", 60000, 60000, "Presente de aniversário", 3, "ela", hoje, mes(hoje, 1))
        for (d in -11..-1) {
            val m = mes(hoje, d)
            compras += Transacao(id(), 36000 + (d * 700L), "Mercado", null, "casa", "$m-10", null, m)
            compras += Transacao(id(), 12000 + (d * 300L), "Restaurante", null, "eu", "$m-18", null, m)
            if (d % 2 == 0) compras += Transacao(id(), 8000, "Farmácia", null, "casa", "$m-22", null, m)
        }
        dividas += Divida(id(), tio.id, tio.nome, "pix", 90000, 0, "Conserto do carro", null, "eu", mes(hoje, -9), mes(hoje, -6))
        val h = Competencia.hoje()
        compras += Transacao(id(), 38000, "Mercado", null, "casa", h, null, hoje)
        compras += Transacao(id(), 9500, "Farmácia", null, "casa", h, null, hoje)
        compras += Transacao(id(), 14000, "Restaurante", null, "eu", h, null, hoje)
        val vale = Vale(id(), "Vale-alimentação", 45000)
        vales += vale
        movimentos[vale.id] = mutableListOf(MovimentoVale(id(), "entrada", 60000, null, "$hoje-01"), MovimentoVale(id(), "saida", 15000, "Padaria", "$hoje-09"))
        metas += comPlano(Meta(id(), "Viagem de fim de ano", 500000, 150000, 350000, prazo = Competencia.atual().let { java.time.YearMonth.parse(it).plusMonths(5).toString() }))
        agendas += Ocorrencia(id(), id(), eu.id, "Salário Rafa", "income", 5)
        agendas += Ocorrencia(id(), id(), ela.id, "Salário Bia", "income", 7)
        cartoesDemo += CartaoMes(id(), "Nubank dela", "ela", null, 500000, 180000, 180000)
        cartoesDemo += CartaoMes(id(), "Inter", "eu", null, 300000, 90000, 90000)
        cartoesDemo += CartaoMes(id(), "Cartão da mãe", "outro", "Mãe dela", null, 40000, 40000)
        categorias += Categoria(id(), "Mercado", 120000, 38000)
        categorias += Categoria(id(), "Lazer", 40000, 14000)
    }

    // ---------------------------------------------------------------- cálculo do Pote
    private fun contasDoMes(m: String): List<Pair<String, Long>> =
        instancias.filter { it.competencia == m }.mapNotNull { i -> contas.find { it.id == i.contaId }?.let { it.dono to i.valor } } +
            planos.flatMap { p -> p.parcelas.filter { it.competencia == m }.map { p.dono to it.valor } }

    private fun pote(m: String): Pote {
        val ent = entradas.filter { it.competencia == m }
        val total = ent.sumOf { it.valor }
        val cs = contasDoMes(m)
        val casa = cs.filter { it.first == "casa" }.sumOf { it.second }
        val pessoais = Dupla(cs.filter { it.first == "eu" }.sumOf { it.second }, cs.filter { it.first == "ela" }.sumOf { it.second })
        val doMes = compras.filter { it.competencia == m }
        val gastosCasa = doMes.filter { it.status == "confirmada" && it.dono == "casa" }.sumOf { it.valor }
        val pend = doMes.filter { it.status == "a_classificar" && it.dono == "casa" }.sumOf { it.valor }
        val sobra = total - casa
        val vazio = total == 0L
        val bruto = sobra - gastosCasa
        val livre = if (vazio) 0L else bruto
        val ela = if (livre > 0) livre / 2 else 0L
        val saldos = Dupla(if (livre > 0) livre - ela else 0L, ela)
        val divs = Dupla(dividas.filter { it.vence == m && it.dono == "eu" }.sumOf { it.total }, dividas.filter { it.vence == m && it.dono == "ela" }.sumOf { it.total })
        val gp = { p: String -> doMes.filter { it.status == "confirmada" && it.dono == p }.sumOf { it.valor } }
        return Pote(
            estado = if (vazio) "vazio" else if (bruto < 0) "no_vermelho" else "normal",
            entradas = total, contas = casa, contasEstimadas = false, sobra = sobra, gastosCasa = gastosCasa,
            comprometido = Comprometido(), livreReal = livre, pendentesTotal = pend, livreSePendentesCorretos = livre - pend,
            falta = if (!vazio && bruto < 0) -bruto else 0, saldos = saldos,
            saldosPessoais = Dupla(saldos.eu - gp("eu") - divs.eu - pessoais.eu, saldos.ela - gp("ela") - divs.ela - pessoais.ela),
            dividasDoMes = divs, contasPessoais = pessoais,
        )
    }

    private fun contasResposta(m: String): ContasResposta {
        val cs = instancias.filter { it.competencia == m }.mapNotNull { i ->
            contas.find { it.id == i.contaId }?.let { c ->
                ContaMes(i.id, c.id, c.nome, c.tipo, c.variavel, c.dono, c.diaVenc, i.valor, i.estimada, i.status, i.pagoEm)
            }
        }.sortedBy { it.diaVenc }
        val ps = planos.flatMap { p -> p.parcelas.filter { it.competencia == m }.map { ParcelaDoMes(p.id, p.descricao, it.numero, p.n, "${it.numero}/${p.n}", it.valor, it.status, p.dono) } }
        val ds = dividas.filter { it.vence == m }.map { DividaDoMes(it.id, it.pessoa, it.dono, it.descricao, it.origem, it.vence, it.total, it.saldo) }
        return ContasResposta(m, cs, ps, ds)
    }

    private fun resumoPlano(p: Plano): Parcelado {
        val abertas = p.parcelas.filter { it.status == "aberta" }
        val total = p.valorParcela * p.n
        val juros = total - p.avista
        return Parcelado(
            id = p.id, descricao = p.descricao, nParcelas = p.n, dono = p.dono, valorParcela = p.valorParcela, avista = p.avista,
            totalPago = total, juros = maxOf(juros, 0), percentual = if (p.avista > 0 && juros > 0) juros * 100.0 / p.avista else 0.0, temJuros = juros > 0,
            pagas = p.parcelas.size - abertas.size, faltaPagar = abertas.sumOf { it.valor },
            proxima = abertas.firstOrNull()?.let { ProximaParcela(it.numero, it.competencia) }, terminaEm = p.parcelas.lastOrNull()?.competencia,
            cronograma = p.parcelas.map { ItemCronograma(it.numero, "${it.numero}/${p.n}", it.competencia, it.valor, it.status) },
        )
    }

    // ---------------------------------------------------------------- roteamento
    private fun <T> ok(s: KSerializer<T>, v: T) = Resposta(200, json.encodeToString(s, v))
    private fun <T> lista(s: KSerializer<T>, v: List<T>) = Resposta(200, json.encodeToString(ListSerializer(s), v))
    private val vazio = Resposta(200, "{}")
    private fun naoAchou() = Resposta(404, "{\"erro\":\"Não encontrado\"}")

    private fun JsonObject.txt(k: String) = (this[k] as? JsonPrimitive)?.contentOrNull
    private fun JsonObject.num(k: String) = (this[k] as? JsonPrimitive)?.longOrNull
    private fun JsonObject.bool(k: String) = (this[k] as? JsonPrimitive)?.booleanOrNull

    @Synchronized
    fun atender(metodo: String, caminho: String, corpo: String?): Resposta {
        semear()
        val c = caminho.substringBefore('?').trim('/').split('/')
        val b = (try { if (!corpo.isNullOrBlank()) json.parseToJsonElement(corpo) as? JsonObject else null } catch (e: Exception) { null }) ?: JsonObject(emptyMap())
        val m = metodo.uppercase()
        val a0 = c.getOrNull(0); val a1 = c.getOrNull(1); val a2 = c.getOrNull(2); val a3 = c.getOrNull(3)

        if (a0 == "health") return ok(SaudeResposta.serializer(), SaudeResposta(true, "demo"))
        if (a0 == "auth") return vazio
        if (a0 == "months" && a1 != null) {
            val mm = a1
            return when {
                a2 == "pote" -> ok(PoteResposta.serializer(), PoteResposta(mm, pote(mm)))
                a2 == "bills" -> ok(ContasResposta.serializer(), contasResposta(mm))
                a2 == "incomes" -> lista(EntradaDoMes.serializer(), entradas.filter { it.competencia == mm }.map { EntradaDoMes(it.id, it.pessoa, it.tipo, it.valor, it.competencia, it.recebidoEm) })
                a2 == "transactions" -> lista(Transacao.serializer(), compras.filter { it.competencia == mm })
                a2 == "categories" -> lista(Categoria.serializer(), categorias)
                a2 == "cards" -> {
                    val total = cartoesDemo.sumOf { it.fatura }
                    ok(CartoesDoMes.serializer(), CartoesDoMes(cartoesDemo.map { it.copy(
                        disponivel = it.limite?.let { l -> l - it.usado }, usoPct = it.limite?.let { l -> (it.usado * 100 / l).toInt() },
                        participacaoPct = if (total == 0L) 0 else (it.fatura * 100 / total).toInt()) }, total, 0))
                }
                a2 == "schedule-occurrences" -> lista(Ocorrencia.serializer(), agendas)
                a2 == "generate-next" -> gerarProximo(mm)
                else -> vazio
            }
        }
        when (a0) {
            "people" -> return if (m == "GET") lista(Pessoa.serializer(), pessoas) else { pessoas += Pessoa(id(), b.txt("nome") ?: "Pessoa", b.txt("tipo") ?: "outro"); vazio }
            "settings" -> { if (m == "PATCH") b.txt("tema")?.let { tema = it }; return ok(Configuracoes.serializer(), Configuracoes(tema = tema)) }
            "incomes" -> {
                if (m == "POST") { entradas += Entrada(id(), b.txt("pessoa") ?: "eu", b.txt("tipo") ?: "salario", b.num("valor") ?: 0, b.txt("competencia") ?: Competencia.atual(), b.txt("recebidoEm") ?: Competencia.hoje()); return Resposta(201, "{}") }
                if (m == "DELETE") { entradas.removeAll { it.id == a1 }; return vazio }
            }
            "bills" -> {
                if (m == "POST") {
                    val dono = b.txt("dono") ?: "casa"; val valor = b.num("valorPadrao") ?: 0
                    val nova = Conta(id(), b.txt("nome") ?: "Conta", b.txt("tipo") ?: "fixa", b.bool("variavel") ?: false, dono, (b.num("diaVenc") ?: 1).toInt(), valor)
                    contas += nova
                    var mm = b.txt("inicio") ?: Competencia.atual()
                    val fim = b.txt("fim")
                    val limite = if (nova.tipo == "fixa") mes(Competencia.atual(), 3) else mm
                    while (mm <= limite && (fim == null || mm <= fim)) {
                        instancias += Instancia(id(), nova.id, mm, valor, nova.variavel, "aberta", null)
                        mm = Competencia.proximo(mm)
                    }
                    return Resposta(201, "{}")
                }
                if (m == "PATCH") { contas.find { it.id == a1 }?.let { x -> b.txt("nome")?.let { x.nome = it }; b.txt("dono")?.let { x.dono = it } }; return vazio }
                if (m == "DELETE") { contas.removeAll { it.id == a1 }; instancias.removeAll { it.contaId == a1 }; return vazio }
            }
            "bill-instances" -> {
                val i = instancias.find { it.id == a1 } ?: return naoAchou()
                if (m == "DELETE") { instancias.remove(i); return vazio }
                if (m == "PATCH") {
                    b.num("valor")?.let { i.valor = it; i.estimada = false }
                    b.txt("status")?.let { i.status = it; i.pagoEm = if (it == "paga") Competencia.hoje() else null }
                    return vazio
                }
            }
            "installments" -> {
                if (m == "GET" && a1 == null) {
                    val l = planos.map { resumoPlano(it) }
                    return ok(ParceladosResposta.serializer(), ParceladosResposta(l, ResumoParcelados(l.sumOf { if (it.proxima != null) it.valorParcela else 0 }, l.sumOf { it.faltaPagar }, l.sumOf { it.juros })))
                }
                if (m == "POST" && a1 == null) {
                    val n = (b.num("nParcelas") ?: 2).toInt(); val vp = b.num("valorParcela") ?: 0
                    val atual = (b.num("parcelaAtual") ?: 1).toInt().coerceIn(1, n)
                    val primeira = b.txt("primeiraCompetencia") ?: Competencia.atual()
                    val ps = (atual..n).map { k -> Parcela(k, mes(primeira, k - atual), vp, "aberta") }.toMutableList()
                    val p = Plano(id(), b.txt("descricao") ?: "Parcelado", b.txt("dono") ?: "casa", n, vp, b.num("valorAvista") ?: (vp * n), ps)
                    planos += p
                    return Resposta(201, json.encodeToString(Parcelado.serializer(), resumoPlano(p)))
                }
                val p = planos.find { it.id == a1 } ?: return naoAchou()
                if (m == "GET") return ok(Parcelado.serializer(), resumoPlano(p))
                if (m == "DELETE") { planos.remove(p); return Resposta(204, "") }
                if (m == "PATCH" && a2 == "parcelas") { p.parcelas.find { it.numero.toString() == a3 }?.let { x -> b.txt("status")?.let { x.status = it } }; return vazio }
                if (m == "PATCH") { b.txt("dono")?.let { p.dono = it }; return vazio }
            }
            "debts" -> {
                if (m == "GET") return lista(Divida.serializer(), dividas)
                if (m == "POST" && a1 == null) {
                    val pid = b.txt("pessoaId") ?: ""
                    val nome = pessoas.find { it.id == pid }?.nome ?: "Pessoa"
                    val total = b.num("total") ?: 0
                    dividas += Divida(id(), pid, nome, b.txt("forma") ?: "pix", total, total, b.txt("descricao"), b.num("parcelas")?.toInt(), b.txt("dono") ?: "eu", b.txt("origem"), b.txt("vence"))
                    return Resposta(201, "{}")
                }
                val i = dividas.indexOfFirst { it.id == a1 }
                if (i < 0) return naoAchou()
                val d = dividas[i]
                if (m == "DELETE") { dividas.removeAt(i); return vazio }
                if (m == "PATCH") {
                    val total = b.num("total") ?: d.total
                    val pago = d.total - d.saldo
                    dividas[i] = d.copy(
                        dono = b.txt("dono") ?: d.dono, total = total, saldo = (total - pago).coerceAtLeast(0), forma = b.txt("forma") ?: d.forma,
                        descricao = if (b.containsKey("descricao")) b.txt("descricao") else d.descricao,
                        origem = if (b.containsKey("origem")) b.txt("origem") else d.origem, vence = if (b.containsKey("vence")) b.txt("vence") else d.vence,
                    )
                    return vazio
                }
                if (m == "POST" && a2 == "payments") { dividas[i] = d.copy(saldo = (d.saldo - (b.num("valor") ?: 0)).coerceAtLeast(0)); return Resposta(201, "{}") }
                if (m == "POST" && a2 == "reopen") { dividas[i] = d.copy(saldo = d.total); return vazio }
            }
            "transactions" -> {
                if (m == "POST") {
                    val data = b.txt("data") ?: Competencia.hoje()
                    val comp = (b.txt("vencimento") ?: data).take(7)
                    compras += Transacao(id(), b.num("valor") ?: 0, b.txt("estabelecimento") ?: "Compra", b.txt("categoriaId"), b.txt("dono") ?: "casa", data, b.txt("vencimento"), comp)
                    return Resposta(201, "{}")
                }
                if (m == "DELETE") { compras.removeAll { it.id == a1 }; return vazio }
                if (m == "PATCH") { val i = compras.indexOfFirst { it.id == a1 }; if (i >= 0) compras[i] = compras[i].copy(status = b.txt("status") ?: compras[i].status); return vazio }
            }
            "vouchers" -> {
                if (m == "GET" && a1 == null) return lista(Vale.serializer(), vales)
                if (m == "POST" && a1 == null) { vales += Vale(id(), b.txt("nome") ?: "Vale", 0); return Resposta(201, "{}") }
                if (a2 == "moves") {
                    if (m == "GET") return lista(MovimentoVale.serializer(), movimentos[a1].orEmpty().reversed())
                    val i = vales.indexOfFirst { it.id == a1 }
                    if (i >= 0) {
                        val v = b.num("valor") ?: 0; val tipo = b.txt("tipo") ?: "saida"
                        vales[i] = vales[i].copy(saldo = vales[i].saldo + if (tipo == "entrada") v else -v)
                        movimentos.getOrPut(a1!!) { mutableListOf() } += MovimentoVale(id(), tipo, v, b.txt("onde"), b.txt("data") ?: Competencia.hoje())
                    }
                    return Resposta(201, "{}")
                }
            }
            "goals" -> {
                if (m == "GET") return lista(Meta.serializer(), metas)
                if (m == "POST" && a1 == null) { val alvo = b.num("alvo") ?: 0; metas += comPlano(Meta(id(), b.txt("nome") ?: "Meta", alvo, 0, alvo, prazo = b.txt("prazo"))); return Resposta(201, "{}") }
                if (m == "PATCH" && a1 != null && a2 == null) {
                    val i = metas.indexOfFirst { it.id == a1 }
                    if (i >= 0) metas[i] = comPlano(metas[i].copy(prazo = b.txt("prazo")))
                    return vazio
                }
                if (a2 == "deposits") {
                    val i = metas.indexOfFirst { it.id == a1 }
                    if (i >= 0) { val g = metas[i].guardado + (b.num("valor") ?: 0); guardadoNoMes[a1!!] = (guardadoNoMes[a1] ?: 0L) + (b.num("valor") ?: 0); metas[i] = comPlano(metas[i].copy(guardado = g, falta = (metas[i].alvo - g).coerceAtLeast(0))) }
                    return Resposta(201, "{}")
                }
            }
            "schedules" -> {
                if (m == "POST") { agendas += Ocorrencia(id(), id(), b.txt("refId"), b.txt("rotulo") ?: "Lembrete", "income", (b.num("diaDoMes") ?: 1).toInt()); return Resposta(201, "{}") }
                val i = agendas.indexOfFirst { it.agendaId == a1 }
                if (i >= 0 && m == "DELETE") { agendas.removeAt(i); return Resposta(204, "") }
                if (i >= 0 && m == "PATCH") { agendas[i] = agendas[i].copy(rotulo = b.txt("rotulo") ?: agendas[i].rotulo, diaDoMes = (b.num("diaDoMes") ?: agendas[i].diaDoMes.toLong()).toInt(), refId = b.txt("refId") ?: agendas[i].refId); return vazio }
            }
            "schedule-occurrences" -> return vazio
            "cards" -> {
                if (m == "POST") { cartoesDemo += CartaoMes(id(), b.txt("nome") ?: "Cartão", b.txt("titular") ?: "eu", b.txt("quem"), b.num("limite")); return Resposta(201, "{}") }
                val i = cartoesDemo.indexOfFirst { it.id == a1 }
                if (i >= 0 && m == "DELETE") { cartoesDemo.removeAt(i); return Resposta(204, "") }
                if (i >= 0 && m == "PATCH") { cartoesDemo[i] = cartoesDemo[i].copy(nome = b.txt("nome") ?: cartoesDemo[i].nome, titular = b.txt("titular") ?: cartoesDemo[i].titular, quem = b.txt("quem"), limite = b.num("limite")); return vazio }
                return vazio
            }
            "categories" -> { if (m == "POST") categorias += Categoria(id(), b.txt("nome") ?: "Categoria", b.num("limiteMensal")); return vazio }
            "notifications" -> return if (m == "GET") lista(Captura.serializer(), emptyList()) else vazio
            "imports" -> return if (a1 == "preview") ok(PreviaImportacao.serializer(), PreviaImportacao()) else ok(ResultadoImportacao.serializer(), ResultadoImportacao())
            "admin" -> return vazio
        }
        return vazio
    }

    private fun gerarProximo(mm: String): Resposta {
        val destino = Competencia.proximo(mm)
        var criadas = 0
        for (c in contas.filter { it.tipo == "fixa" }) {
            if (instancias.none { it.contaId == c.id && it.competencia == destino }) {
                instancias += Instancia(id(), c.id, destino, c.valorPadrao, c.variavel, "aberta", null); criadas++
            }
        }
        val doMes = planos.flatMap { p -> p.parcelas.filter { it.competencia == destino }.map { ResumoParcela(p.id, p.descricao, it.numero, p.n, p.n - it.numero, it.valor, it.numero == p.n, "${it.numero}/${p.n}") } }
        return ok(GerarResposta.serializer(), GerarResposta(destino, criadas == 0, emptyList(), 0, doMes))
    }
}

package br.com.sobra.core.net

import kotlinx.serialization.Serializable

@Serializable data class Usuario(val email: String = "", val nome: String = "")
@Serializable data class Sessao(val accessToken: String, val refreshToken: String, val expiresIn: Int = 900, val usuario: Usuario? = null)

@Serializable data class Dupla(val eu: Long = 0, val ela: Long = 0)
@Serializable data class Comprometido(val deficit: Long = 0, val cartoes: Long = 0, val total: Long = 0)
@Serializable data class Pote(
    val estado: String = "vazio",
    val entradas: Long = 0,
    val contas: Long = 0,
    val contasEstimadas: Boolean = false,
    val sobra: Long = 0,
    val gastosCasa: Long = 0,
    val comprometido: Comprometido = Comprometido(),
    val livreReal: Long = 0,
    val pendentesTotal: Long = 0,
    val livreSePendentesCorretos: Long = 0,
    val falta: Long = 0,
    val saldos: Dupla = Dupla(),
    val saldosPessoais: Dupla = Dupla(),
    val dividasDoMes: Dupla = Dupla(),
    val contasPessoais: Dupla = Dupla(),
    val deficitParaProximo: Long = 0,
)
@Serializable data class PoteResposta(val competencia: String, val pote: Pote)

@Serializable data class Pessoa(val id: String, val nome: String, val tipo: String)

@Serializable data class ContaMes(
    val id: String,
    val billId: String,
    val nome: String,
    val tipo: String = "fixa",
    val variavel: Boolean = false,
    val dono: String = "casa",
    val diaVenc: Int = 1,
    val valor: Long = 0,
    val estimada: Boolean = false,
    val status: String = "aberta",
    val pagoEm: String? = null,
)
@Serializable data class ParcelaDoMes(
    val planoId: String,
    val descricao: String,
    val numero: Int,
    val total: Int,
    val rotulo: String,
    val valor: Long,
    val status: String = "aberta",
    val dono: String = "casa",
)
@Serializable data class ContasResposta(val competencia: String, val contas: List<ContaMes> = emptyList(), val parcelas: List<ParcelaDoMes> = emptyList(), val dividas: List<DividaDoMes> = emptyList())

@Serializable data class ContaCriada(val nome: String? = null, val valor: Long = 0, val estimada: Boolean = false, val status: String = "aberta")
@Serializable data class ResumoParcela(val planoId: String, val descricao: String, val numero: Int, val total: Int, val restantes: Int = 0, val valor: Long, val ultima: Boolean = false, val rotulo: String)
@Serializable data class GerarResposta(
    val destino: String,
    val jaExistia: Boolean = false,
    val contasCriadas: List<ContaCriada> = emptyList(),
    val parcelasCriadas: Int = 0,
    val parcelasDoMes: List<ResumoParcela> = emptyList(),
)

@Serializable data class ProximaParcela(val numero: Int, val competencia: String)
@Serializable data class ItemCronograma(val numero: Int, val rotulo: String, val competencia: String, val valor: Long, val status: String)
@Serializable data class Parcelado(
    val id: String,
    val descricao: String,
    val nParcelas: Int,
    val dono: String = "casa",
    val valorParcela: Long = 0,
    val avista: Long = 0,
    val totalPago: Long = 0,
    val juros: Long = 0,
    val percentual: Double = 0.0,
    val temJuros: Boolean = false,
    val pagas: Int = 0,
    val faltaPagar: Long = 0,
    val proxima: ProximaParcela? = null,
    val terminaEm: String? = null,
    val cronograma: List<ItemCronograma> = emptyList(),
)
@Serializable data class ResumoParcelados(val porMes: Long = 0, val faltaPagar: Long = 0, val jurosTotal: Long = 0)
@Serializable data class ParceladosResposta(val planos: List<Parcelado> = emptyList(), val resumo: ResumoParcelados = ResumoParcelados())

@Serializable data class ErroApi(val erro: String? = null, val detalhes: List<String>? = null)

@Serializable data class SaudeResposta(val ok: Boolean = false, val versao: String? = null)

@Serializable data class Categoria(
    val id: String, val nome: String, val limiteMensal: Long? = null, val gasto: Long = 0,
    val nivel: String = "ok", val alerta80: Boolean = true, val alerta100: Boolean = true,
)
@Serializable data class CartaoMes(
    val id: String, val nome: String, val titular: String = "eu", val quem: String? = null, val limite: Long? = null,
    val fatura: Long = 0, val usado: Long = 0, val disponivel: Long? = null, val usoPct: Int? = null, val participacaoPct: Int = 0,
)
@Serializable data class CartoesDoMes(val cartoes: List<CartaoMes> = emptyList(), val totalFaturas: Long = 0, val semCartaoDefinido: Long = 0)
@Serializable data class Transacao(
    val id: String, val valor: Long, val estabelecimento: String, val categoriaId: String? = null,
    val dono: String = "casa", val data: String = "", val vencimento: String? = null,
    val competencia: String = "", val origem: String = "manual", val status: String = "confirmada",
)
@Serializable data class EntradaDoMes(val id: String, val pessoa: String, val tipo: String, val valor: Long, val competencia: String = "", val recebidoEm: String = "")
@Serializable data class Divida(
    val id: String, val pessoaId: String, val pessoa: String, val forma: String, val total: Long, val saldo: Long,
    val descricao: String? = null, val parcelas: Int? = null,
    val dono: String = "eu", val origem: String? = null, val vence: String? = null,
)
@Serializable data class DividaDoMes(
    val id: String, val pessoa: String, val dono: String = "eu", val descricao: String? = null,
    val origem: String? = null, val vence: String? = null, val total: Long, val saldo: Long,
)
@Serializable data class Vale(val id: String, val nome: String, val saldo: Long = 0)
@Serializable data class MovimentoVale(val id: String, val tipo: String, val valor: Long, val onde: String? = null, val data: String = "")
@Serializable data class Meta(
    val id: String, val nome: String, val alvo: Long, val guardado: Long = 0, val falta: Long = 0,
    /** Cofrinho com prazo (AAAA-MM): o servidor calcula quanto guardar por mês. */
    val prazo: String? = null, val mesesRestantes: Int = 0, val mensal: Long = 0, val faltaNoMes: Long = 0, val atrasada: Boolean = false,
)
@Serializable data class Ocorrencia(val id: String, val agendaId: String = "", val refId: String? = null, val rotulo: String, val alvo: String = "income", val diaDoMes: Int = 1, val informadoEm: String? = null)
@Serializable data class Captura(
    val id: String, val app: String? = null, val texto: String = "", val valor: Long? = null,
    val estabelecimento: String? = null, val recebidoEm: String = "", val status: String = "",
)
@Serializable data class Configuracoes(val divisao: String = "meio", val tema: String = "sistema", val horaPadrao: String = "08:00")

@Serializable data class PreviaEntrada(val chave: String, val descricao: String, val valor: Long)
@Serializable data class PreviaFixo(val chave: String, val descricao: String, val valor: Long? = null, val status: String = "")
@Serializable data class PreviaMesDto(
    val competencia: String, val aba: String = "", val previsao: Boolean = false,
    val avisos: List<String> = emptyList(), val entradas: List<PreviaEntrada> = emptyList(), val fixos: List<PreviaFixo> = emptyList(),
)
@Serializable data class PreviaImportacao(val meses: List<PreviaMesDto> = emptyList())
@Serializable data class ResultadoImportacao(
    val contasCriadas: Int = 0, val linhasCriadas: Int = 0, val linhasJaExistiam: Int = 0,
    val entradasCriadas: Int = 0, val entradasJaExistiam: Int = 0, val avisos: List<String> = emptyList(),
)

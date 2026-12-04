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
)
@Serializable data class ContasResposta(val competencia: String, val contas: List<ContaMes> = emptyList(), val parcelas: List<ParcelaDoMes> = emptyList())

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

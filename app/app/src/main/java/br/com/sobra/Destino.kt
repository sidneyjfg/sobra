package br.com.sobra

/** Telas que abrem por cima das abas (cada uma volta com o botão voltar). */
sealed interface Destino {
    data class IrParaAba(val aba: Aba) : Destino
    data object LancarMenu : Destino
    data class Lancar(val aba: String = "gasto") : Destino
    data object NovaConta : Destino
    data object NovoParcelado : Destino
    data object NovaDivida : Destino
    data object Metas : Destino
    data object Vales : Destino
    data object Limites : Destino
    data object Cartoes : Destino
    data object Recebimentos : Destino
    data object Extrato : Destino
    data object Notificacoes : Destino
    data object RevisarCompras : Destino
    data object Parcelados : Destino
    data class ParceladoDetalhe(val id: String) : Destino
    data object Atualizacao : Destino
    data object Importar : Destino
    data object ComoChegou : Destino
}

enum class Aba { Inicio, Contas, Dividas, Perfil }

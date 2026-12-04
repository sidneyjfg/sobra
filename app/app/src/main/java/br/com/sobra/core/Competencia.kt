package br.com.sobra.core

import java.time.LocalDate
import java.time.YearMonth

/** Competência é o mês no formato "AAAA-MM". */
object Competencia {
    private val MESES = listOf("jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez")

    fun atual(): String = YearMonth.now().toString()
    fun hoje(): String = LocalDate.now().toString()
    fun proximo(c: String): String = YearMonth.parse(c).plusMonths(1).toString()
    fun anterior(c: String): String = YearMonth.parse(c).minusMonths(1).toString()

    /** "2026-12" -> "dez 2026" */
    fun rotulo(c: String): String {
        val ym = YearMonth.parse(c)
        return "${MESES[ym.monthValue - 1]} ${ym.year}"
    }

    private val MESES_LONGOS = listOf("Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro")

    /** "2026-12" -> "Dezembro 2026" */
    fun rotuloLongo(c: String): String {
        val ym = YearMonth.parse(c)
        return "${MESES_LONGOS[ym.monthValue - 1]} ${ym.year}"
    }

    /** "2026-12" -> "Dezembro" */
    fun nomeDoMes(c: String): String = MESES_LONGOS[YearMonth.parse(c).monthValue - 1]

    fun valida(c: String): Boolean = Regex("^[0-9]{4}-(0[1-9]|1[0-2])$").matches(c)
    fun dataValida(d: String): Boolean = try { LocalDate.parse(d); true } catch (e: Exception) { false }
}

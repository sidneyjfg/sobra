package br.com.sobra.core

import java.math.BigDecimal
import java.math.RoundingMode
import kotlin.math.abs

/** Dinheiro sempre em centavos (Long). Aqui só formata e lê o que a pessoa digita. */
object Money {
    fun format(centavos: Long): String {
        val negativo = centavos < 0
        val v = abs(centavos)
        val reais = (v / 100).toString().reversed().chunked(3).joinToString(".").reversed()
        val cents = (v % 100).toString().padStart(2, '0')
        return (if (negativo) "-" else "") + "R$ $reais,$cents"
    }

    /** Sem centavos, como o Pote do esboço: 796000 -> "R$ 7.960". */
    fun formatInteiro(centavos: Long): String {
        val negativo = centavos < 0
        val reais = (abs(centavos) / 100).toString().reversed().chunked(3).joinToString(".").reversed()
        return (if (negativo) "-" else "") + "R$ $reais"
    }

    /** "1.234,56" -> 123456; "50" -> 5000; "50,5" -> 5050; texto inválido ou negativo -> null. */
    fun parse(texto: String): Long? {
        var t = texto.trim().replace("R$", "").replace(" ", "")
        if (t.isEmpty() || t.startsWith("-")) return null
        t = if (t.contains(',')) t.replace(".", "").replace(',', '.') else t
        return try {
            BigDecimal(t).movePointRight(2).setScale(0, RoundingMode.HALF_UP).toLong()
        } catch (e: NumberFormatException) {
            null
        }
    }

    /** Percentual com 1 casa, em formato brasileiro: 30.8 -> "30,8%". */
    fun percentual(p: Double): String = String.format(java.util.Locale("pt", "BR"), "%.1f%%", p)
}

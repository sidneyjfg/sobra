package br.com.sobra.core.update

/** Versão no formato major.minor.patch. Aceita "v0.4.0" e "0.4.0". */
object Versao {
    fun parse(texto: String): List<Int>? {
        val partes = texto.trim().removePrefix("v").removePrefix("V").split('.')
        if (partes.size !in 1..3) return null
        val nums = partes.map { it.takeWhile { c -> c.isDigit() }.toIntOrNull() ?: return null }
        return nums + List(3 - nums.size) { 0 }
    }

    /** true se [remota] é maior que [atual]. Texto que não é versão nunca é "mais novo". */
    fun maisNova(atual: String, remota: String): Boolean {
        val a = parse(atual) ?: return false
        val r = parse(remota) ?: return false
        for (i in 0 until 3) {
            if (r[i] != a[i]) return r[i] > a[i]
        }
        return false
    }
}

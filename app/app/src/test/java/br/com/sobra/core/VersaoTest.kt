package br.com.sobra.core

import br.com.sobra.core.update.Versao
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VersaoTest {
    @Test fun comparaVersoes() {
        assertTrue(Versao.maisNova("0.1.0", "v0.1.1"))
        assertTrue(Versao.maisNova("0.9.0", "1.0.0"))
        assertFalse(Versao.maisNova("1.0.0", "1.0.0"))
        assertFalse(Versao.maisNova("1.2.0", "1.1.9"))
        assertFalse(Versao.maisNova("1.0.0", "lixo"))
    }
}

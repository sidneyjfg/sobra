package br.com.sobra.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MoneyTest {
    @Test fun formata() {
        assertEquals("R$ 1.234,56", Money.format(123456))
        assertEquals("R$ 0,05", Money.format(5))
        assertEquals("-R$ 10,00", Money.format(-1000))
    }
    @Test fun le() {
        assertEquals(123456L, Money.parse("1.234,56"))
        assertEquals(5000L, Money.parse("50"))
        assertEquals(5050L, Money.parse("50,5"))
        assertNull(Money.parse("abc"))
        assertNull(Money.parse("-5"))
        assertNull(Money.parse(""))
    }
}

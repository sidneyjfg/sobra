package br.com.sobra.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CompetenciaTest {
    @Test fun navega() {
        assertEquals("2027-01", Competencia.proximo("2026-12"))
        assertEquals("2025-12", Competencia.anterior("2026-01"))
        assertEquals("dez 2026", Competencia.rotulo("2026-12"))
    }
    @Test fun valida() {
        assertTrue(Competencia.valida("2026-12"))
        assertFalse(Competencia.valida("2026-13"))
        assertTrue(Competencia.dataValida("2026-02-28"))
        assertFalse(Competencia.dataValida("2026-02-30"))
    }
}

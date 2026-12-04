package br.com.sobra.core.auth

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Guarda os tokens cifrados (chave no Keystore do Android, AES-256).
 * Os tokens nunca vão para backup nem para o log.
 */
class TokenStore(private val context: Context) {
    private val prefs: SharedPreferences = abrir()

    @Volatile
    var access: String? = prefs.getString(ACCESS, null)
        private set

    @Volatile
    var refresh: String? = prefs.getString(REFRESH, null)
        private set

    private val _logado = MutableStateFlow(refresh != null)
    val logado: StateFlow<Boolean> = _logado.asStateFlow()

    fun salvar(accessToken: String, refreshToken: String) {
        access = accessToken
        refresh = refreshToken
        prefs.edit().putString(ACCESS, accessToken).putString(REFRESH, refreshToken).apply()
        _logado.value = true
    }

    fun limpar() {
        access = null
        refresh = null
        prefs.edit().clear().apply()
        _logado.value = false
    }

    private fun abrir(): SharedPreferences {
        fun criar(): SharedPreferences {
            val chave = MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build()
            return EncryptedSharedPreferences.create(
                context, ARQUIVO, chave,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
            )
        }
        return try {
            criar()
        } catch (e: Exception) {
            // Chave do Keystore perdida (ex.: restauração do aparelho): começa limpo e pede login de novo.
            context.deleteSharedPreferences(ARQUIVO)
            criar()
        }
    }

    private companion object {
        const val ARQUIVO = "sobra_tokens"
        const val ACCESS = "access"
        const val REFRESH = "refresh"
    }
}

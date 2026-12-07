package br.com.sobra.core.auth

import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential

/** Abre o "Entrar com o Google" do Android e devolve o idToken que a API confere. */
object GoogleLogin {
    /** Tenta entrar sem perguntar nada (conta já autorizada neste aparelho); se não der, abre a escolha de conta. */
    suspend fun obterIdToken(activityContext: Context, webClientId: String, silencioso: Boolean = false): String {
        val gerente = CredentialManager.create(activityContext)
        val pedidoSilencioso = GetCredentialRequest.Builder().addCredentialOption(
            GetGoogleIdOption.Builder().setServerClientId(webClientId).setFilterByAuthorizedAccounts(true).setAutoSelectEnabled(true).build(),
        ).build()
        val pedidoComTela = GetCredentialRequest.Builder().addCredentialOption(GetSignInWithGoogleOption.Builder(webClientId).build()).build()
        val cred = try {
            gerente.getCredential(activityContext, pedidoSilencioso).credential
        } catch (e: NoCredentialException) {
            if (silencioso) throw e
            gerente.getCredential(activityContext, pedidoComTela).credential
        }
        if (cred is CustomCredential && cred.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
            return GoogleIdTokenCredential.createFrom(cred.data).idToken
        }
        throw IllegalStateException("Resposta inesperada do Google")
    }
}

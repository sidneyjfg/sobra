package br.com.sobra.core.auth

import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential

/** Abre o "Entrar com o Google" do Android e devolve o idToken que a API confere. */
object GoogleLogin {
    suspend fun obterIdToken(activityContext: Context, webClientId: String): String {
        val opcao = GetSignInWithGoogleOption.Builder(webClientId).build()
        val pedido = GetCredentialRequest.Builder().addCredentialOption(opcao).build()
        val resposta = CredentialManager.create(activityContext).getCredential(activityContext, pedido)
        val cred = resposta.credential
        if (cred is CustomCredential && cred.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
            return GoogleIdTokenCredential.createFrom(cred.data).idToken
        }
        throw IllegalStateException("Resposta inesperada do Google")
    }
}

package br.com.sobra.feature.login

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import br.com.sobra.AppContainer
import br.com.sobra.BuildConfig
import br.com.sobra.core.auth.GoogleLogin
import br.com.sobra.core.mensagemDeErro
import kotlinx.coroutines.launch
import kotlin.coroutines.cancellation.CancellationException

@Composable
fun LoginTela(container: AppContainer) {
    val contexto = LocalContext.current
    val escopo = rememberCoroutineScope()
    var entrando by remember { mutableStateOf(false) }
    var erro by remember { mutableStateOf<String?>(null) }

    Column(
        Modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("Sobra", style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold)
        Text("O que sobra, de verdade.", modifier = Modifier.padding(top = 4.dp, bottom = 32.dp))
        if (entrando) {
            CircularProgressIndicator()
        } else {
            Button(onClick = {
                entrando = true
                erro = null
                escopo.launch {
                    try {
                        val idToken = GoogleLogin.obterIdToken(contexto, BuildConfig.GOOGLE_WEB_CLIENT_ID)
                        container.api.entrarComGoogle(idToken)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        erro = if (e is androidx.credentials.exceptions.GetCredentialException) "Login cancelado ou indisponível" else mensagemDeErro(e)
                    } finally {
                        entrando = false
                    }
                }
            }) { Text("Entrar com o Google") }
        }
        erro?.let { Text(it, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 16.dp)) }
    }
}

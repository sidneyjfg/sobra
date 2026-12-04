package br.com.sobra.feature.login

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.sobra.AppContainer
import br.com.sobra.BuildConfig
import br.com.sobra.core.auth.GoogleLogin
import br.com.sobra.core.mensagemDeErro
import br.com.sobra.core.ui.cores
import kotlinx.coroutines.launch
import kotlin.coroutines.cancellation.CancellationException

@Composable
fun LoginTela(c: AppContainer) {
    val contexto = LocalContext.current
    val escopo = rememberCoroutineScope()
    var entrando by remember { mutableStateOf(false) }
    var erro by remember { mutableStateOf<String?>(null) }

    Column(Modifier.fillMaxSize().background(cores.bg).padding(start = 24.dp, end = 24.dp, top = 72.dp, bottom = 32.dp), verticalArrangement = Arrangement.spacedBy(28.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(Modifier.size(56.dp).clip(RoundedCornerShape(16.dp)).background(cores.primary), contentAlignment = Alignment.Center) {
                Text("S", color = cores.onPrimary, fontSize = 28.sp, fontWeight = FontWeight.Bold)
            }
            Text("Bem-vindo de volta", color = cores.ink, fontSize = 32.sp, fontWeight = FontWeight.Bold)
            Text("Entre pra ver o mês de vocês.", color = cores.muted, fontSize = 16.sp)
        }
        if (entrando) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = cores.primary) }
        } else {
            Button(
                onClick = {
                    entrando = true; erro = null
                    escopo.launch {
                        try {
                            val idToken = GoogleLogin.obterIdToken(contexto, BuildConfig.GOOGLE_WEB_CLIENT_ID)
                            c.api.entrarComGoogle(idToken)
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            erro = if (e is androidx.credentials.exceptions.GetCredentialException) "Login cancelado ou indisponível" else mensagemDeErro(e)
                        } finally {
                            entrando = false
                        }
                    }
                },
                shape = RoundedCornerShape(14.dp), border = BorderStroke(1.dp, cores.line),
                colors = ButtonDefaults.buttonColors(containerColor = cores.surface, contentColor = cores.ink),
                modifier = Modifier.fillMaxWidth().height(54.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.size(24.dp).clip(CircleShape).background(cores.bg), contentAlignment = Alignment.Center) { Text("G", fontSize = 14.sp, fontWeight = FontWeight.Bold) }
                    Text("Continuar com Google", fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        erro?.let { Text(it, color = cores.alert) }
        Text("Só o e-mail autorizado do casal entra. Sem senha para vazar.", color = cores.muted, fontSize = 14.sp)
    }
}

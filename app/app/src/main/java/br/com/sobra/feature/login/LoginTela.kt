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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.verticalScroll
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
    var email by remember { mutableStateOf("") }
    var senha by remember { mutableStateOf("") }

    fun entrar(silencioso: Boolean) {
        entrando = true; erro = null
        escopo.launch {
            try {
                val idToken = GoogleLogin.obterIdToken(contexto, BuildConfig.GOOGLE_WEB_CLIENT_ID, silencioso)
                c.api.entrarComGoogle(idToken)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                erro = if (silencioso) null else if (e is androidx.credentials.exceptions.GetCredentialException) "Login cancelado ou indisponível" else mensagemDeErro(e)
            } finally {
                entrando = false
            }
        }
    }

    Column(Modifier.fillMaxSize().background(cores.bg).imePadding().verticalScroll(androidx.compose.foundation.rememberScrollState()).padding(start = 24.dp, end = 24.dp, top = 72.dp, bottom = 32.dp), verticalArrangement = Arrangement.spacedBy(28.dp)) {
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
                onClick = { entrar(false) },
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
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.weight(1f).height(1.dp).background(cores.line))
            Text("ou", color = cores.muted, fontSize = 14.sp)
            Box(Modifier.weight(1f).height(1.dp).background(cores.line))
        }
        br.com.sobra.core.ui.CampoTexto(email, { email = it }, "E-mail")
        br.com.sobra.core.ui.CampoTexto(senha, { senha = it }, "Senha", senha = true)
        Button(
            onClick = {
                if (email.trim().equals("demo@sobra.app", ignoreCase = true) && senha == "demo1234") c.tokens.salvar(br.com.sobra.core.net.DemoServidor.TOKEN, br.com.sobra.core.net.DemoServidor.TOKEN)
                else erro = "Este app não tem senha. Entre com o Google."
            },
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(containerColor = cores.primary, contentColor = cores.onPrimary),
            modifier = Modifier.fillMaxWidth().height(56.dp),
        ) { Text("Entrar", fontSize = 17.sp, fontWeight = FontWeight.Bold) }
        erro?.let { Text(it, color = cores.alert) }
        Text("Só o e-mail autorizado do casal entra. Sem senha para vazar.", color = cores.muted, fontSize = 14.sp)
    }
}

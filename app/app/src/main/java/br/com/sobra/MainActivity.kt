package br.com.sobra

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import br.com.sobra.core.ui.SobraTheme
import br.com.sobra.core.update.EstadoAtualizacao
import br.com.sobra.feature.contas.ContasTela
import br.com.sobra.feature.lancar.LancarTela
import br.com.sobra.feature.login.LoginTela
import br.com.sobra.feature.parcelados.ParceladoDetalheTela
import br.com.sobra.feature.parcelados.ParceladosTela
import br.com.sobra.feature.perfil.PerfilTela
import br.com.sobra.feature.pote.PoteTela

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Bloqueia print e a miniatura em "apps recentes": o app mostra dinheiro.
        window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
        val container = (application as SobraApp).container
        setContent {
            SobraTheme {
                Surface { Raiz(container) }
            }
        }
    }
}

private enum class Aba(val rotulo: String, val icone: ImageVector) {
    Inicio("Início", Icons.Default.Home),
    Contas("Contas", Icons.Default.Menu),
    Parcelados("Parcelados", Icons.Default.ShoppingCart),
    Lancar("Lançar", Icons.Default.Add),
    Perfil("Perfil", Icons.Default.Person),
}

@Composable
private fun Raiz(container: AppContainer) {
    val logado by container.tokens.logado.collectAsStateWithLifecycle()
    if (!logado) {
        LoginTela(container)
        return
    }
    LaunchedEffect(Unit) { container.atualizador.verificar() }
    Principal(container)
}

@Composable
private fun Principal(container: AppContainer) {
    var aba by rememberSaveable { mutableStateOf(Aba.Inicio) }
    var parceladoAberto by rememberSaveable { mutableStateOf<String?>(null) }
    val estado by container.atualizador.estado.collectAsStateWithLifecycle()
    val temNova = estado is EstadoAtualizacao.Disponivel || estado is EstadoAtualizacao.Pronta

    Scaffold(
        bottomBar = {
            NavigationBar {
                Aba.entries.forEach { a ->
                    NavigationBarItem(
                        selected = aba == a,
                        onClick = { aba = a; parceladoAberto = null },
                        icon = {
                            if (a == Aba.Perfil && temNova) {
                                BadgedBox(badge = { Badge() }) { Icon(a.icone, contentDescription = a.rotulo) }
                            } else {
                                Icon(a.icone, contentDescription = a.rotulo)
                            }
                        },
                        label = { Text(a.rotulo) },
                    )
                }
            }
        },
    ) { margem ->
        Box(Modifier.padding(margem)) {
            when (aba) {
                Aba.Inicio -> PoteTela(container)
                Aba.Contas -> ContasTela(container)
                Aba.Parcelados -> {
                    val id = parceladoAberto
                    if (id == null) ParceladosTela(container) { parceladoAberto = it }
                    else ParceladoDetalheTela(container, id) { parceladoAberto = null }
                }
                Aba.Lancar -> LancarTela(container)
                Aba.Perfil -> PerfilTela(container)
            }
        }
    }
}

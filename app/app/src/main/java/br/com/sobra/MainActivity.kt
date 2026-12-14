package br.com.sobra

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.border
import androidx.compose.ui.draw.shadow
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import br.com.sobra.core.ui.Icones
import br.com.sobra.core.ui.SobraTheme
import br.com.sobra.core.ui.cores
import br.com.sobra.core.update.EstadoAtualizacao
import br.com.sobra.feature.abertura.AberturaTela
import br.com.sobra.feature.atualizacao.AtualizacaoTela
import br.com.sobra.feature.contas.ContasTela
import br.com.sobra.feature.dividas.DividasTela
import br.com.sobra.feature.dividas.NovaDividaTela
import br.com.sobra.feature.extras.ExtratoTela
import br.com.sobra.feature.extras.LimitesTela
import br.com.sobra.feature.extras.CartoesTela
import br.com.sobra.feature.extras.MetasTela
import br.com.sobra.feature.extras.NotificacoesTela
import br.com.sobra.feature.extras.NovoParceladoTela
import br.com.sobra.feature.extras.ParceladoDetalheTela
import br.com.sobra.feature.extras.ParceladosTela
import br.com.sobra.feature.extras.RecebimentosTela
import br.com.sobra.feature.extras.RevisarComprasTela
import br.com.sobra.feature.extras.ValesTela
import br.com.sobra.feature.inicio.InicioTela
import br.com.sobra.feature.lancar.LancarMenu
import br.com.sobra.feature.lancar.LancarTela
import br.com.sobra.feature.lancar.NovaContaTela
import br.com.sobra.feature.login.LoginTela
import br.com.sobra.feature.perfil.PerfilTela
import kotlinx.coroutines.delay

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val container = (application as SobraApp).container
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window, false)
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        if (android.os.Build.VERSION.SDK_INT >= 29) { window.isNavigationBarContrastEnforced = false; window.isStatusBarContrastEnforced = false }
        setContent {
            val escolha by container.escuro.collectAsStateWithLifecycle()
            val escuro = escolha ?: isSystemInDarkTheme()
            androidx.compose.runtime.SideEffect {
                val ctl = androidx.core.view.WindowCompat.getInsetsController(window, window.decorView)
                ctl.isAppearanceLightStatusBars = !escuro
                ctl.isAppearanceLightNavigationBars = !escuro
            }
            SobraTheme(escuro = escuro) { Raiz(container) }
        }
    }
}

private enum class Fase { Abertura, Verificando, App }

@Composable
private fun Raiz(c: AppContainer) {
    var fase by rememberSaveable { mutableStateOf(Fase.Abertura) }
    val logado by c.tokens.logado.collectAsStateWithLifecycle()

    Box(Modifier.fillMaxSize().background(cores.bg)) {
        when {
            fase == Fase.Abertura -> AberturaTela { fase = Fase.Verificando }
            !logado -> LoginTela(c)
            fase == Fase.Verificando -> Verificacao(c) { fase = Fase.App }
            else -> Principal(c)
        }
    }
}

/** Depois do login: procura versão nova. Em dia (ou sem rede), entra; com versão nova, mostra a tela de atualização. */
@Composable
private fun Verificacao(c: AppContainer, aoEntrar: () -> Unit) {
    val estado by c.atualizador.estado.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { c.atualizador.verificar() }
    LaunchedEffect(estado) {
        if (estado is EstadoAtualizacao.EmDia) { delay(600); aoEntrar() }
    }
    LaunchedEffect(Unit) { delay(8000); if (c.atualizador.estado.value !is EstadoAtualizacao.Disponivel) aoEntrar() }
    AtualizacaoTela(c.atualizador, aoEntrar)
}

@Composable
private fun Principal(c: AppContainer) {
    var aba by rememberSaveable { mutableStateOf(Aba.Inicio) }
    val pilha = remember { mutableStateListOf<Destino>() }
    var menu by remember { mutableStateOf(false) }
    val mes by c.mes.collectAsStateWithLifecycle()
    val recarga by c.recarga.collectAsStateWithLifecycle()
    val estado by c.atualizador.estado.collectAsStateWithLifecycle()
    val temNova = estado is EstadoAtualizacao.Disponivel || estado is EstadoAtualizacao.Pronta
    val topo = pilha.lastOrNull()

    BackHandler(enabled = pilha.isNotEmpty() || menu) { if (menu) menu = false else pilha.removeAt(pilha.lastIndex) }

    fun ir(d: Destino) {
        menu = false
        when (d) {
            is Destino.IrParaAba -> { pilha.clear(); aba = d.aba }
            is Destino.LancarMenu -> menu = true
            else -> pilha.add(d)
        }
    }
    fun voltar() { if (pilha.isNotEmpty()) pilha.removeAt(pilha.lastIndex) }
    val mudarMes: (String) -> Unit = { c.mes.value = it }

    Column(Modifier.fillMaxSize().background(cores.bg).statusBarsPadding().imePadding()) {
        Box(Modifier.weight(1f)) {
            when (topo) {
                null -> when (aba) {
                    Aba.Inicio -> InicioTela(c, mes, recarga, ::ir, mudarMes)
                    Aba.Contas -> ContasTela(c, mes, mudarMes, recarga, ::ir)
                    Aba.Dividas -> DividasTela(c, mes, mudarMes, recarga, ::ir)
                    Aba.Perfil -> PerfilTela(c, recarga, ::ir)
                }
                is Destino.Lancar -> LancarTela(c, topo.aba, mes, ::voltar)
                is Destino.NovaConta -> NovaContaTela(c, mes, ::voltar)
                is Destino.NovoParcelado -> NovoParceladoTela(c, ::voltar)
                is Destino.NovaDivida -> NovaDividaTela(c, ::voltar)
                is Destino.Metas -> MetasTela(c, recarga, ::voltar)
                is Destino.Vales -> ValesTela(c, recarga, ::voltar)
                is Destino.Limites -> LimitesTela(c, mes, recarga, ::voltar)
                is Destino.Cartoes -> CartoesTela(c, mes, recarga, ::voltar)
                is Destino.Recebimentos -> RecebimentosTela(c, mes, mudarMes, recarga, ::voltar)
                is Destino.Extrato -> ExtratoTela(c, mes, mudarMes, recarga, ::voltar)
                is Destino.Notificacoes -> NotificacoesTela(c, recarga, ::voltar)
                is Destino.RevisarCompras -> RevisarComprasTela(c, mes, recarga, ::voltar)
                is Destino.Parcelados -> ParceladosTela(c, recarga, ::voltar, { pilha.add(Destino.ParceladoDetalhe(it)) }, { pilha.add(Destino.NovoParcelado) })
                is Destino.ParceladoDetalhe -> ParceladoDetalheTela(c, topo.id, recarga, ::voltar)
                is Destino.ComoChegou -> br.com.sobra.feature.inicio.ComoChegouTela(c, mes, recarga, ::voltar)
                is Destino.Importar -> br.com.sobra.feature.extras.ImportarTela(c, mes, ::voltar)
                is Destino.Atualizacao -> AtualizacaoTela(c.atualizador, ::voltar)
                else -> {}
            }
        }
        if (topo == null) BarraInferior(aba, temNova, { pilha.clear(); aba = it }, { menu = true })
    }
    if (menu) LancarMenu(aoFechar = { menu = false }, ir = ::ir)
}

@Composable
private fun BarraInferior(atual: Aba, temNova: Boolean, aoEscolher: (Aba) -> Unit, aoMais: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().background(cores.surface).navigationBarsPadding().height(72.dp).padding(horizontal = 6.dp),
        horizontalArrangement = Arrangement.SpaceAround, verticalAlignment = Alignment.CenterVertically,
    ) {
        ItemBarra("Início", Icones.Casa, atual == Aba.Inicio) { aoEscolher(Aba.Inicio) }
        ItemBarra("Contas", Icones.Calendario, atual == Aba.Contas) { aoEscolher(Aba.Contas) }
        Box(
            Modifier.offset(y = (-14).dp)
                .shadow(14.dp, CircleShape, ambientColor = cores.primary.copy(alpha = 0.35f), spotColor = cores.primary.copy(alpha = 0.55f))
                .border(4.dp, cores.bg, CircleShape).size(64.dp).clip(CircleShape).background(cores.primary).clickable(onClick = aoMais),
            contentAlignment = Alignment.Center,
        ) { Icon(Icones.Mais, contentDescription = "Lançar", tint = cores.onPrimary, modifier = Modifier.size(28.dp)) }
        ItemBarra("Dívidas", Icones.Troca, atual == Aba.Dividas) { aoEscolher(Aba.Dividas) }
        ItemBarra("Perfil", Icones.Pessoa, atual == Aba.Perfil, badge = temNova) { aoEscolher(Aba.Perfil) }
    }
}

@Composable
private fun ItemBarra(rotulo: String, icone: ImageVector, ligado: Boolean, badge: Boolean = false, aoTocar: () -> Unit) {
    val cor = if (ligado) cores.primary else cores.muted
    Column(Modifier.size(width = 64.dp, height = 56.dp).clickable(onClick = aoTocar), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        if (badge) BadgedBox(badge = { Badge() }) { Icon(icone, contentDescription = rotulo, tint = cor, modifier = Modifier.size(24.dp)) }
        else Icon(icone, contentDescription = rotulo, tint = cor, modifier = Modifier.size(24.dp))
        Text(rotulo, color = cor, fontSize = 12.sp, fontWeight = if (ligado) FontWeight.Bold else FontWeight.Medium)
    }
}

package br.com.sobra.core.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.sobra.core.Carga
import br.com.sobra.core.Competencia
import br.com.sobra.core.Money

@Composable
fun <T> CargaView(carga: Carga<T>, aoTentarDeNovo: () -> Unit, conteudo: @Composable (T) -> Unit) {
    when (carga) {
        is Carga.Carregando -> Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = cores.primary)
        }
        is Carga.Erro -> Column(
            Modifier.fillMaxWidth().padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(carga.mensagem, textAlign = TextAlign.Center, color = cores.alert)
            BotaoSecundario("Tentar de novo", aoTentarDeNovo, Modifier.padding(top = 12.dp))
        }
        is Carga.Ok -> conteudo(carga.dados)
    }
}

/** Cabeçalho de tela: título grande, com botão de voltar quando [aoVoltar] existe. */
@Composable
fun Topo(titulo: String, aoVoltar: (() -> Unit)? = null, acao: @Composable () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
        if (aoVoltar != null) {
            Box(Modifier.size(44.dp).clickable(onClick = aoVoltar), contentAlignment = Alignment.Center) {
                Icon(Icones.Esquerda, contentDescription = "Voltar", tint = cores.ink)
            }
        }
        Text(titulo, color = cores.ink, fontSize = 26.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
        acao()
    }
}

@Composable
fun SeletorMes(mes: String, aoMudar: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().height(44.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
        Box(Modifier.size(44.dp).clickable { aoMudar(Competencia.anterior(mes)) }, contentAlignment = Alignment.Center) {
            Icon(Icones.Esquerda, contentDescription = "Mês anterior", tint = cores.muted, modifier = Modifier.size(20.dp))
        }
        Text(Competencia.rotuloLongo(mes), color = cores.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Box(Modifier.size(44.dp).clickable { aoMudar(Competencia.proximo(mes)) }, contentAlignment = Alignment.Center) {
            Icon(Icones.Direita, contentDescription = "Próximo mês", tint = cores.muted, modifier = Modifier.size(20.dp))
        }
    }
}

@Composable
fun Cartao(modifier: Modifier = Modifier, destaque: Boolean = false, conteudo: @Composable () -> Unit) {
    Column(
        modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(if (destaque) cores.soft else cores.surface).padding(16.dp),
    ) { conteudo() }
}

/** Grupo de linhas dentro de um cartão arredondado (lista do esboço). */
@Composable
fun Grupo(modifier: Modifier = Modifier, conteudo: @Composable () -> Unit) {
    Column(modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(cores.surface)) { conteudo() }
}

@Composable
fun Linha(
    titulo: String,
    subtitulo: String? = null,
    icone: ImageVector? = null,
    tag: String? = null,
    tagAlerta: Boolean = false,
    valor: String? = null,
    valorCor: Color = Color.Unspecified,
    dono: String? = null,
    aoTocar: (() -> Unit)? = null,
) {
    val m = Modifier.fillMaxWidth().heightIn(min = 56.dp).let { if (aoTocar != null) it.clickable(onClick = aoTocar) else it }
    Column {
        val corD = dono?.let { corDoDono(it) }
        Row(m.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (corD != null) Box(Modifier.width(4.dp).height(36.dp).clip(RoundedCornerShape(2.dp)).background(corD))
            if (icone != null) {
                Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(corD?.copy(alpha = 0.16f) ?: cores.soft), contentAlignment = Alignment.Center) {
                    Icon(icone, contentDescription = null, tint = corD ?: cores.primary, modifier = Modifier.size(20.dp))
                }
            }
            Column(Modifier.weight(1f)) {
                Text(titulo, color = cores.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                if (!subtitulo.isNullOrBlank() || dono != null) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (dono != null) EtiquetaDono(dono)
                    if (!subtitulo.isNullOrBlank()) Text(subtitulo, color = cores.muted, fontSize = 13.sp, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                }
            }
            if (tag != null) Etiqueta(tag, tagAlerta)
            if (valor != null) Text(valor, color = if (valorCor == Color.Unspecified) cores.ink else valorCor, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(cores.line))
    }
}

/** Cor de cada dono: casa = verde, eu = azul, ela = rosa. */
@Composable
fun corDoDono(dono: String): Color {
    val escuro = cores.bg.luminance() < 0.5f
    return when (dono) {
        "eu" -> if (escuro) Color(0xFF7DB8FF) else Color(0xFF1D4ED8)
        "ela" -> if (escuro) Color(0xFFF9A8D4) else Color(0xFFBE185D)
        else -> cores.primary
    }
}

@Composable
fun EtiquetaDono(dono: String) {
    val cor = corDoDono(dono)
    Text(
        when (dono) { "eu" -> "Meu"; "ela" -> "Dela"; else -> "Casa" }, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, color = cor,
        modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(cor.copy(alpha = 0.16f)).padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

@Composable
fun Etiqueta(texto: String, alerta: Boolean = false) {
    Text(
        texto, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1,
        color = if (alerta) cores.warnInk else cores.primary,
        modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(if (alerta) cores.warn else cores.soft).padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

@Composable
fun LinhaValor(rotulo: String, centavos: Long, cor: Color = Color.Unspecified, negrito: Boolean = false) {
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
        // O nome ocupa o espaço que sobra e quebra em linhas; o valor nunca quebra.
        Text(rotulo, color = cores.ink, fontSize = 14.sp, modifier = Modifier.weight(1f))
        Text(Money.format(centavos), color = if (cor == Color.Unspecified) cores.ink else cor, fontWeight = if (negrito) FontWeight.Bold else FontWeight.Normal, softWrap = false, maxLines = 1)
    }
}

@Composable
fun Chips(opcoes: List<String>, escolhida: String, aoEscolher: (String) -> Unit, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        opcoes.forEach { o -> Chip(o, o == escolhida) { aoEscolher(o) } }
    }
}

@Composable
fun Chip(texto: String, ligado: Boolean = false, aoTocar: (() -> Unit)? = null) {
    val base = Modifier.height(40.dp).clip(RoundedCornerShape(20.dp))
        .background(if (ligado) cores.primary else cores.surface)
        .let { if (aoTocar != null) it.clickable(onClick = aoTocar) else it }
    Box(base.padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
        Text(texto, color = if (ligado) cores.onPrimary else cores.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

/** Controle segmentado (Casa | Eu | Ela). */
@Composable
fun Segmentado(opcoes: List<Pair<String, String>>, escolhida: String, aoEscolher: (String) -> Unit, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(cores.line).padding(3.dp), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        opcoes.forEach { (valor, rotulo) ->
            val on = valor == escolhida
            Box(
                Modifier.weight(1f).height(40.dp).clip(RoundedCornerShape(10.dp))
                    .background(if (on) cores.surface else Color.Transparent).clickable { aoEscolher(valor) },
                contentAlignment = Alignment.Center,
            ) { Text(rotulo, color = if (on) cores.ink else cores.muted, fontSize = 14.sp, fontWeight = FontWeight.SemiBold) }
        }
    }
}

@Composable
fun Rotulo(texto: String, modifier: Modifier = Modifier) {
    Text(texto, color = cores.muted, fontSize = 13.sp, fontWeight = FontWeight.Medium, modifier = modifier)
}

@Composable
fun BotaoPrimario(texto: String, aoTocar: () -> Unit, modifier: Modifier = Modifier, habilitado: Boolean = true) {
    Button(
        onClick = aoTocar, enabled = habilitado, shape = RoundedCornerShape(14.dp),
        colors = ButtonDefaults.buttonColors(containerColor = cores.primary, contentColor = cores.onPrimary, disabledContainerColor = cores.line, disabledContentColor = cores.muted),
        modifier = modifier.fillMaxWidth().height(52.dp),
    ) { Text(texto, fontSize = 16.sp, fontWeight = FontWeight.Bold) }
}

@Composable
fun BotaoSecundario(texto: String, aoTocar: () -> Unit, modifier: Modifier = Modifier, perigo: Boolean = false) {
    Button(
        onClick = aoTocar, shape = RoundedCornerShape(14.dp), border = BorderStroke(1.dp, cores.line),
        colors = ButtonDefaults.buttonColors(containerColor = cores.surface, contentColor = if (perigo) cores.alert else cores.ink),
        modifier = modifier.fillMaxWidth().height(48.dp),
    ) { Text(texto, fontSize = 15.sp, fontWeight = FontWeight.SemiBold) }
}

@Composable
fun Interruptor(ligado: Boolean, aoMudar: (Boolean) -> Unit) {
    Switch(
        checked = ligado, onCheckedChange = aoMudar,
        colors = SwitchDefaults.colors(checkedTrackColor = cores.primary, checkedThumbColor = Color.White, uncheckedTrackColor = cores.line, uncheckedThumbColor = Color.White, uncheckedBorderColor = cores.line),
    )
}

@Composable
fun Aviso(texto: String, modifier: Modifier = Modifier) {
    Text(
        texto, color = cores.warnInk, fontSize = 14.sp, fontWeight = FontWeight.SemiBold,
        modifier = modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(cores.warn).padding(16.dp),
    )
}

@Composable
fun Vazio(titulo: String, texto: String, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(vertical = 48.dp, horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.size(96.dp).clip(CircleShape).background(cores.soft))
        Text(titulo, color = cores.ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        Text(texto, color = cores.muted, fontSize = 13.sp, textAlign = TextAlign.Center)
    }
}

@Composable
fun CampoDinheiro(valor: String, aoMudar: (String) -> Unit, rotulo: String, modifier: Modifier = Modifier, grande: Boolean = false) {
    OutlinedTextField(
        value = valor, onValueChange = aoMudar, label = { Text(rotulo) }, singleLine = true,
        prefix = { Text("R$ ") },
        textStyle = androidx.compose.ui.text.TextStyle(fontSize = if (grande) 28.sp else 16.sp, fontWeight = if (grande) FontWeight.Bold else FontWeight.Normal),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
        shape = RoundedCornerShape(14.dp), colors = camposCores(),
        modifier = modifier.fillMaxWidth(),
    )
}

@Composable
fun CampoTexto(valor: String, aoMudar: (String) -> Unit, rotulo: String, modifier: Modifier = Modifier, numero: Boolean = false, senha: Boolean = false) {
    OutlinedTextField(
        value = valor, onValueChange = aoMudar, label = { Text(rotulo) }, singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = if (numero) KeyboardType.Number else if (senha) KeyboardType.Password else KeyboardType.Text),
        visualTransformation = if (senha) androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
        shape = RoundedCornerShape(14.dp), colors = camposCores(),
        modifier = modifier.fillMaxWidth(),
    )
}

@Composable
private fun camposCores() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = cores.primary, unfocusedBorderColor = cores.line,
    focusedContainerColor = cores.surface, unfocusedContainerColor = cores.surface,
    focusedTextColor = cores.ink, unfocusedTextColor = cores.ink,
    focusedLabelColor = cores.primary, unfocusedLabelColor = cores.muted, cursorColor = cores.primary,
)

@Composable
fun Espaco(h: Int = 12) { Spacer(Modifier.height(h.dp)) }

@Composable
fun Tela(modifier: Modifier = Modifier, conteudo: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    val foco = androidx.compose.ui.platform.LocalFocusManager.current
    val teclado = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    Column(
        modifier.fillMaxSize().background(cores.bg)
            .pointerInput(Unit) { detectTapGestures(onTap = { foco.clearFocus(); teclado?.hide() }) }
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) { conteudo() }
}

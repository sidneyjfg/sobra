package br.com.sobra.core.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import br.com.sobra.core.Carga
import br.com.sobra.core.Competencia
import br.com.sobra.core.Money

@Composable
fun <T> CargaView(carga: Carga<T>, aoTentarDeNovo: () -> Unit, conteudo: @Composable (T) -> Unit) {
    when (carga) {
        is Carga.Carregando -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        is Carga.Erro -> Column(
            Modifier.fillMaxSize().padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(carga.mensagem, textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.error)
            Button(onClick = aoTentarDeNovo, modifier = Modifier.padding(top = 12.dp)) { Text("Tentar de novo") }
        }
        is Carga.Ok -> conteudo(carga.dados)
    }
}

@Composable
fun SeletorMes(mes: String, aoMudar: (String) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
        IconButton(onClick = { aoMudar(Competencia.anterior(mes)) }) { Icon(Icons.Default.KeyboardArrowLeft, contentDescription = "Mês anterior") }
        Text(Competencia.rotulo(mes), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        IconButton(onClick = { aoMudar(Competencia.proximo(mes)) }) { Icon(Icons.Default.KeyboardArrowRight, contentDescription = "Próximo mês") }
    }
}

@Composable
fun Cartao(modifier: Modifier = Modifier, destaque: Boolean = false, conteudo: @Composable () -> Unit) {
    Card(
        modifier = modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = if (destaque) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
        ),
    ) { Column(Modifier.padding(16.dp)) { conteudo() } }
}

@Composable
fun LinhaValor(rotulo: String, centavos: Long, cor: Color = Color.Unspecified, negrito: Boolean = false) {
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(rotulo, style = MaterialTheme.typography.bodyMedium)
        Text(Money.format(centavos), color = cor, fontWeight = if (negrito) FontWeight.Bold else FontWeight.Normal)
    }
}

@Composable
fun CampoDinheiro(valor: String, aoMudar: (String) -> Unit, rotulo: String, modifier: Modifier = Modifier) {
    OutlinedTextField(
        value = valor, onValueChange = aoMudar, label = { Text(rotulo) }, singleLine = true,
        prefix = { Text("R$ ") },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
        modifier = modifier.fillMaxWidth(),
    )
}

@Composable
fun CampoTexto(valor: String, aoMudar: (String) -> Unit, rotulo: String, modifier: Modifier = Modifier, numero: Boolean = false) {
    OutlinedTextField(
        value = valor, onValueChange = aoMudar, label = { Text(rotulo) }, singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = if (numero) KeyboardType.Number else KeyboardType.Text),
        modifier = modifier.fillMaxWidth(),
    )
}

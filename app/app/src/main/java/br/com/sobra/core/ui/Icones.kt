package br.com.sobra.core.ui

import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** Ícones do esboço (traço fino, 24x24), desenhados a partir dos mesmos caminhos do design. */
private fun icone(nome: String, vararg caminhos: String): ImageVector {
    val b = ImageVector.Builder(nome, 24.dp, 24.dp, 24f, 24f)
    caminhos.forEach {
        b.addPath(
            pathData = addPathNodes(it), stroke = SolidColor(Color.Black), strokeLineWidth = 1.8f,
            strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
        )
    }
    return b.build()
}

object Icones {
    val Casa = icone("casa", "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z")
    val Calendario = icone("calendario", "M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "M4 10h16M9 3v4M15 3v4")
    val Troca = icone("troca", "M7 7h12l-3-3M17 17H5l3 3")
    val Pessoa = icone("pessoa", "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z", "M4 20c0-4 4-6 8-6s8 2 8 6")
    val Mais = icone("mais", "M12 5v14M5 12h14")
    val Sino = icone("sino", "M6 16V11a6 6 0 0 1 12 0v5l2 2H4z", "M10 21h4")
    val Baixo = icone("baixo", "M6 9l6 6 6-6")
    val Direita = icone("direita", "M9 6l6 6-6 6")
    val Esquerda = icone("esquerda", "M15 6l-6 6 6 6")
    val Raio = icone("raio", "M13 3L5 14h6l-1 7 8-11h-6z")
    val Wifi = icone("wifi", "M4 9a12 12 0 0 1 16 0M7 12.5a8 8 0 0 1 10 0M10 16a4 4 0 0 1 4 0")
    val Cartao = icone("cartao", "M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z", "M3 10h18")
    val Presente = icone("presente", "M5 9h14v11H5z", "M12 9v11M3 6h18v3H3zM12 6c-2-3-6-2-5 0M12 6c2-3 6-2 5 0")
    val Alvo = icone("alvo", "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0z", "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z")
    val Moeda = icone("moeda", "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0z", "M12 8v8M9.5 10.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4")
    val Carrinho = icone("carrinho", "M4 5h2l2 10h9l2-7H7", "M10 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0z", "M18 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0z")
    val Lista = icone("lista", "M5 7h14M5 12h14M5 17h14")
    val Check = icone("check", "M5 12l5 5 9-10")
    val Atualizar = icone("atualizar", "M20 12a8 8 0 1 1-2.3-5.7", "M20 4v5h-5")
    val Sair = icone("sair", "M10 4H5v16h5", "M15 8l4 4-4 4M19 12H9")
    val Lixo = icone("lixo", "M5 7h14", "M9 7V4h6v3M7 7l1 13h8l1-13", "M10 11v5M14 11v5")
    val Lua = icone("lua", "M20 14a8 8 0 1 1-10-10 6.5 6.5 0 0 0 10 10z")
    val Planilha = icone("planilha", "M6 3h9l4 4v14H6z", "M9 12h7M9 16h7")
    val Pacote = icone("pacote", "M4 8l8-4 8 4v8l-8 4-8-4z", "M4 8l8 4 8-4M12 12v8")
}

package br.com.sobra.core.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import br.com.sobra.BuildConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

class Release(val versao: String, val notas: String, val apkUrl: String, val shaUrl: String?)

sealed interface EstadoAtualizacao {
    data object Ocioso : EstadoAtualizacao
    data object Verificando : EstadoAtualizacao
    data object EmDia : EstadoAtualizacao
    data class Disponivel(val release: Release) : EstadoAtualizacao
    data class SemPermissao(val release: Release) : EstadoAtualizacao
    data class Baixando(val release: Release, val progresso: Float) : EstadoAtualizacao
    data class Pronta(val release: Release, val arquivo: File) : EstadoAtualizacao
    data class Erro(val mensagem: String) : EstadoAtualizacao
}

/**
 * Procura uma versão nova na última release do GitHub, baixa o APK, confere o SHA-256
 * (quando a release traz) e abre o instalador do Android. O Android só aceita a atualização
 * se o APK for assinado com a mesma chave do app instalado.
 */
class AtualizadorDoApp(private val context: Context) {
    private val escopo = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val json = Json { ignoreUnknownKeys = true }
    private val http = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).build()

    private val _estado = MutableStateFlow<EstadoAtualizacao>(EstadoAtualizacao.Ocioso)
    val estado: StateFlow<EstadoAtualizacao> = _estado.asStateFlow()

    private val prefixoConfiavel = "https://github.com/${BuildConfig.GITHUB_REPO}/releases/download/"

    fun verificar() {
        val atual = _estado.value
        if (atual is EstadoAtualizacao.Verificando || atual is EstadoAtualizacao.Baixando) return
        _estado.value = EstadoAtualizacao.Verificando
        escopo.launch {
            _estado.value = try {
                val r = withContext(Dispatchers.IO) { ultimaRelease() }
                if (r != null && Versao.maisNova(BuildConfig.VERSION_NAME, r.versao)) EstadoAtualizacao.Disponivel(r) else EstadoAtualizacao.EmDia
            } catch (e: Exception) {
                EstadoAtualizacao.Erro("Não consegui verificar atualização")
            }
        }
    }

    fun atualizar() {
        val e = _estado.value
        val r = when (e) {
            is EstadoAtualizacao.Disponivel -> e.release
            is EstadoAtualizacao.SemPermissao -> e.release
            else -> return
        }
        if (!context.packageManager.canRequestPackageInstalls()) {
            _estado.value = EstadoAtualizacao.SemPermissao(r)
            return
        }
        _estado.value = EstadoAtualizacao.Baixando(r, 0f)
        escopo.launch {
            _estado.value = try {
                val arquivo = withContext(Dispatchers.IO) { baixar(r) }
                EstadoAtualizacao.Pronta(r, arquivo)
            } catch (e: Exception) {
                EstadoAtualizacao.Erro(e.message ?: "Falha ao baixar")
            }
        }
    }

    fun abrirPermissao() {
        val i = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(i)
    }

    fun instalar() {
        val e = _estado.value as? EstadoAtualizacao.Pronta ?: return
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", e.arquivo)
        val i = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(i)
    }

    // ---------- rede (sempre em thread de IO)
    private fun ultimaRelease(): Release? {
        val req = Request.Builder()
            .url("https://api.github.com/repos/${BuildConfig.GITHUB_REPO}/releases/latest")
            .header("Accept", "application/vnd.github+json")
            .build()
        http.newCall(req).execute().use { r ->
            if (!r.isSuccessful) return null
            val raiz = json.parseToJsonElement(r.body?.string() ?: return null).jsonObject
            val tag = raiz["tag_name"]?.jsonPrimitive?.content ?: return null
            val notas = raiz["body"]?.jsonPrimitive?.content.orEmpty()
            var apk: String? = null
            var sha: String? = null
            for (a in raiz["assets"]?.jsonArray.orEmpty()) {
                val o = a.jsonObject
                val nome = o["name"]?.jsonPrimitive?.content ?: continue
                val url = o["browser_download_url"]?.jsonPrimitive?.content ?: continue
                if (nome == "Sobra.apk") apk = url
                if (nome == "Sobra.apk.sha256") sha = url
            }
            if (apk == null || !apk.startsWith(prefixoConfiavel)) return null
            return Release(tag, notas, apk, sha?.takeIf { it.startsWith(prefixoConfiavel) })
        }
    }

    private fun baixar(r: Release): File {
        val pasta = File(context.cacheDir, "updates").apply { mkdirs() }
        val destino = File(pasta, "Sobra.apk")
        if (destino.exists()) destino.delete()
        val sha = MessageDigest.getInstance("SHA-256")
        val req = Request.Builder().url(r.apkUrl).build()
        http.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) throw IOException("Servidor respondeu ${resp.code}")
            val corpo = resp.body ?: throw IOException("Resposta vazia")
            val total = corpo.contentLength()
            var lido = 0L
            corpo.byteStream().use { entrada ->
                destino.outputStream().use { saida ->
                    val buf = ByteArray(16 * 1024)
                    while (true) {
                        val n = entrada.read(buf)
                        if (n < 0) break
                        saida.write(buf, 0, n)
                        sha.update(buf, 0, n)
                        lido += n
                        if (total > 0) _estado.value = EstadoAtualizacao.Baixando(r, lido.toFloat() / total)
                    }
                }
            }
        }
        if (destino.length() < 1024) { destino.delete(); throw IOException("Arquivo baixado é pequeno demais") }
        val esperado = r.shaUrl?.let { buscarSha(it) }
        if (esperado != null) {
            val obtido = sha.digest().joinToString("") { "%02x".format(it) }
            if (!obtido.equals(esperado, ignoreCase = true)) {
                destino.delete()
                throw IOException("O arquivo baixado não confere com o SHA-256 da release")
            }
        }
        return destino
    }

    private fun buscarSha(url: String): String? {
        http.newCall(Request.Builder().url(url).build()).execute().use { r ->
            if (!r.isSuccessful) return null
            return r.body?.string()?.trim()?.split(Regex("\\s+"))?.firstOrNull()
        }
    }
}

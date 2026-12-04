# Versão e atualização do app

O Sobra não está em loja. O APK é gerado no GitHub e o próprio app avisa quando há versão nova.

## O que você vê no celular

1. **Perfil → Versão do app** mostra a versão instalada (ex.: `0.3.0 (build 12)`).
2. Ao abrir o app (e ao tocar em "Verificar atualização"), ele consulta a última release.
3. Se a versão da release for maior, aparece **"Nova versão disponível"** com um botão **Atualizar**.
4. Ao tocar, o app baixa o `Sobra.apk` com barra de progresso e animação.
5. O Android abre o instalador, você confirma e o app reabre já atualizado.

Na primeira vez o Android pede a permissão **"Instalar apps desconhecidos"** para o Sobra. O Android sempre pede a confirmação da instalação: não existe instalação silenciosa fora de loja.

## Baixar direto pelo celular

Toda release publica o arquivo com o **mesmo nome**, `Sobra.apk`. Por isso este link sempre baixa a versão mais nova:

```
https://github.com/sidneyjfg/sobra/releases/latest/download/Sobra.apk
```

Abra no navegador do celular, baixe e instale. Serve para o primeiro uso.

## Como o app descobre a versão nova

O repositório é público, então não precisa de chave nem token dentro do app:

```
GET https://api.github.com/repos/sidneyjfg/sobra/releases/latest
```

Campos usados: `tag_name` (ex.: `v0.4.0`), `body` (notas da versão) e `assets[].browser_download_url` do arquivo `Sobra.apk`.

Regra: compara `tag_name` com a versão instalada (major.minor.patch). Se for maior, oferece atualizar. Rascunhos e pré-releases são ignorados pelo endpoint `latest`.

## Regras para a atualização funcionar

- **Mesma chave de assinatura** em toda versão. Se mudar, o Android recusa a atualização por cima. O arquivo `.jks` nunca vai para o Git (já está no `.gitignore`).
- **`versionCode` sempre maior** a cada release (o workflow usa o número da execução).
- **`versionName`** igual à tag, sem o `v` (tag `v0.4.0` → `0.4.0`).
- Nome do arquivo fixo: `Sobra.apk`.

## Segredos do GitHub (Settings → Secrets and variables → Actions)

| Nome | O que é |
| --- | --- |
| `KEYSTORE_BASE64` | o `.jks` convertido com `base64 -w0 sobra.jks` |
| `KEYSTORE_PASSWORD` | senha do keystore |
| `KEY_ALIAS` | apelido da chave |
| `KEY_PASSWORD` | senha da chave |

## Publicar uma versão

```
git tag v0.4.0
git push origin v0.4.0
```

O workflow `.github/workflows/release-apk.yml` compila, assina e cria a release com o `Sobra.apk` anexado. Ele só funciona quando existir o projeto Android em `app/` (ainda não existe).

## Tela de atualização no app (resumo técnico)

- `UpdateChecker`: consulta a release, compara versões e devolve `SemAtualizacao` ou `Disponivel(versao, notas, url)`.
- `UpdateDownloader`: baixa com `DownloadManager` ou OkHttp em `cacheDir`, emitindo o progresso para a barra.
- Instalação: `FileProvider` + intent `ACTION_VIEW` com o tipo `application/vnd.android.package-archive`. Se `canRequestPackageInstalls()` for falso, abre `ACTION_MANAGE_UNKNOWN_APP_SOURCES` antes.
- Estados da tela: *Disponível → Permissão → Baixando/Instalando → Pronta* e *Em dia*.

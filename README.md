<div align="center">

# na minha tela

**Story e post com a capa do livro, jogo, série ou HQ do momento.**

Grátis e sem cadastro. A imagem é montada no seu aparelho e a capa que você envia nunca sai dele.

[naminhatela.com.br](https://naminhatela.com.br/)

![Na Minha Tela](docs/capa.png)

</div>

## O que dá pra fazer

Busque a obra (livro, filme, série, anime, jogo ou música) ou envie a sua capa (escolhendo o arquivo, arrastando ou colando com Ctrl+V), ajuste e baixe.

**Três modos**

| Modo | O que mostra |
|---|---|
| Capa | Uma capa com status, título, autor, progresso e nota |
| Estante | Até 9 capas numa grade |
| Citação | Uma frase, com quem disse e a obra |

**Ajustes**

- Status: tô lendo, jogando, assistindo, ouvindo, assisti, terminei ou sem status
- Progresso por páginas, capítulos, episódios, horas ou porcentagem
- Nota de 0 a 5, com meia estrela
- Story 9:16 (1080×1920) ou feed 4:5 (1080×1350)
- Temas prontos, cor da capa ou uma cor sua
- Alinhamento à esquerda ou ao centro
- Fundo com a capa desfocada ou com a cor do tema, película, granulado, sombra, borda, inclinação e tamanho da capa
- Rodapé com "feito com naminhatela.com.br" e, se quiser, o seu @

**Saída**: baixar PNG, copiar a imagem ou compartilhar direto pelo celular.

## Como funciona por dentro

Toda a imagem é desenhada com **Canvas 2D** no navegador. A capa que você envia nunca sai do aparelho: não tem upload, banco de dados nem cadastro.

A busca da obra é opcional. Ela passa por um Worker da Cloudflare, que recebe só o tipo e o texto buscado, guarda as chaves das APIs e devolve os resultados e as capas.

| Camada | Escolha |
|---|---|
| Front-end | HTML, CSS e JavaScript puros, com módulos ES |
| Imagem | Canvas 2D |
| Build | Script em Node, sem dependências, que gera um site estático |
| Busca | Open Library, TMDB, Kitsu, IGDB e Deezer |
| Hospedagem | Cloudflare Workers |
| Fontes | Bricolage Grotesque e IBM Plex Mono |

O projeto não tem nenhuma dependência no `package.json`. Isso é proposital: não tem nada para atualizar e o build roda em qualquer Node recente.

## Rodando localmente

```bash
git clone https://github.com/thiagoraphael/na-minha-tela.git
cd na-minha-tela
npm run build   # gera o site em dist/
npm run dev     # site e /api em http://localhost:8787
npm test        # testes do Worker, sem rede
```

O build precisa de Node 18 ou mais recente. O `dev` e o `deploy` usam o `wrangler`, baixado pelo `npx` na primeira vez, que pede uma versão atual do Node. Os dois passam por `tools/cf.mjs`, que gera o site na pasta temporária do sistema para a sincronização do Google Drive não travar o build.

### Chaves da busca (opcionais)

Livros, animes e música funcionam sem chave. Os outros tipos só aparecem quando a chave existe:

| Tipo | Segredo | Onde conseguir |
|---|---|---|
| Filmes e séries | `TMDB_TOKEN` (token de leitura v4) | themoviedb.org → Configurações → API |
| Jogos | `TWITCH_CLIENT_ID` e `TWITCH_CLIENT_SECRET` (IGDB) | dev.twitch.tv/console/apps |

Para desenvolver, copie `.dev.vars.example` para `.dev.vars` e preencha. Em produção, use `npx wrangler secret put TMDB_TOKEN` (e o mesmo para os outros).

## Publicar

```bash
npx wrangler login   # só na primeira vez
npm run deploy       # build + publica na Cloudflare
```

O domínio e os dados do Pix ficam em `content/site.json`. A especificação completa está em [`docs/specs.md`](docs/specs.md).

## Estrutura

```
src/
  app/        lógica da ferramenta e desenho no canvas
  shared/     utilidades e componentes de interface
  pix/        BR Code e QR do Pix
  styles/     tokens e estilos do site
public/       favicon, imagem de compartilhamento e outros arquivos estáticos
worker/       busca da obra (rotas /api) na Cloudflare
test/         testes do Worker
tools/        dev e deploy
build.mjs     build estático
wrangler.jsonc  configuração da Cloudflare
```

## Identidade

| Cor | Hex |
|---|---|
| Noite | `#0E0F1A` |
| Tela | `#171A2B` |
| Papel | `#F3F1EA` |
| Sinal | `#FFD23F` |
| Coral | `#FF5C39` |
| Azul | `#3B4BFF` |

## Contribuindo

Achou um bug ou tem uma ideia? Abre uma [issue](https://github.com/thiagoraphael/na-minha-tela/issues). Pull requests são bem-vindos. Para mudanças maiores, abra uma issue antes pra gente conversar.

## Apoie

O site é de graça e sem anúncio. Se ele te ajudou, dá pra mandar um cafezinho pelo Pix, direto na [página do site](https://naminhatela.com.br/).

## Licença

[MIT](LICENSE) © Thiago Raphael

---

Feito por [Thiago Raphael](https://thiagoraphael.com.br) · [@thiagoraphael.dev](https://www.instagram.com/thiagoraphael.dev/)

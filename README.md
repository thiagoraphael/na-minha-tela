# Na Minha Tela

Gera imagens para stories a partir da capa de um livro, jogo, série ou HQ. A imagem é montada no navegador e nunca sai do aparelho. A busca da obra (opcional) passa por um Worker da Cloudflare.

Especificação: [`docs/specs.md`](docs/specs.md).

## Rodar

```
node build.mjs          # gera dist/
npm run dev             # build fora do Drive + wrangler dev (site e /api em http://localhost:8787)
npm test                # testes do Worker, sem rede
npm run deploy          # build + publica na Cloudflare
```

O site não tem dependências e precisa só de Node 18 ou mais novo. O `wrangler` é baixado pelo `npx` na primeira vez. Antes do primeiro deploy, rode `npx wrangler login`.

`npm run dev` e `npm run deploy` passam por `tools/cf.mjs`, que gera o site na pasta temporária do sistema (fora do Google Drive) e entrega ao wrangler uma cópia do `wrangler.jsonc` apontando pra lá. Assim a sincronização do Drive não trava o build. Pare o servidor com Ctrl+C.

## Hospedagem (Cloudflare Workers)

`wrangler.jsonc` serve o `dist/` como site estático e manda só `/api/*` para o Worker (`worker/`). O cache dos arquivos com hash fica em `public/_headers`. O `/index.html` redireciona para `/` sozinho.

Para publicar a cada push, ligue o repositório em **Workers & Pages → Create → Import a repository**, com build `node build.mjs` e deploy `npx wrangler deploy`.

### Chaves da busca (opcionais)

Livros (Open Library), animes (AniList) e música (Deezer) funcionam sem chave. Os outros tipos só aparecem no app quando a chave existe:

| Tipo | Segredo | Onde conseguir |
|---|---|---|
| Filmes e séries | `TMDB_TOKEN` (token de leitura v4) | themoviedb.org → Configurações → API |
| Jogos | `TWITCH_CLIENT_ID` e `TWITCH_CLIENT_SECRET` (IGDB) | dev.twitch.tv/console/apps |

Em produção: `npx wrangler secret put TMDB_TOKEN` (e o mesmo para os outros). Em dev: copie `.dev.vars.example` para `.dev.vars`.

Dentro do Google Drive, a sincronização às vezes trava arquivos de `dist/` e o build não consegue apagar a pasta. Nesse caso, gere a saída em outro lugar com `OUT_DIR`, por exemplo `OUT_DIR=C:/temp/nmt-dist node build.mjs`. O `npm run dev` não usa o `dist/`, então não sofre com isso. Na Cloudflare também não acontece, porque o build roda lá.

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `build.mjs` | Build estático: renderiza `src/index.mjs`, junta CSS/JS com hash e grava em `dist/` |
| `src/index.mjs` | Página única |
| `src/app/` | App: `view.mjs` (marcação), `app.js` (lógica e canvas), `busca.js` (busca opcional da obra) e `cafe.js` (Copiar Pix e folha do celular) |
| `worker/` | Worker da Cloudflare: `index.js` (rotas `/api/tipos`, `/api/busca`, `/api/detalhe` e `/api/capa`) e `fontes.js` (Open Library, TMDB, AniList, IGDB e Deezer) |
| `test/` | Testes do Worker com `fetch` simulado |
| `wrangler.jsonc` | Configuração da Cloudflare |
| `src/pix/` | `brcode.mjs` (payload EMV + CRC16) e `qr.mjs` (encoder QR → SVG), usados no build |
| `src/shared/` | Base portada de `meu-site/src/apps/_shared` |
| `src/styles/` | `tokens.css` (identidade) e `site.css` |
| `content/site.json` | Domínio e dados do Pix |
| `public/` | Copiado direto para `dist/` |

## Configuração

Em `content/site.json`:

- `dominio`: aparece no rodapé das imagens, em "feito com naminhatela.com.br". Vazio, sai "feito com na minha tela".
- `pix.chave`, `pix.nome` e `pix.cidade`: com os três preenchidos, o build gera o Pix copia e cola e o QR, e a página ganha a faixa do café e a folha do celular. Faltando algum, os dois ficam fora da página. O nome precisa ter até 25 caracteres e a cidade até 15, sem contar acentos. Os dois têm que bater com a conta da chave.

O build avisa no terminal o que está faltando.

## Estado

- [x] Modos Capa, Estante (até 9 capas) e Citação
- [x] Formatos Story (1080×1920) e Feed (1080×1350)
- [x] Entrada por arquivo, arrastar e soltar, e Ctrl+V
- [x] Busca opcional da obra (livro, filme, série, anime, jogo e música) nos três modos, com a capa própria continuando disponível
- [x] Hospedagem na Cloudflare (Workers com assets estáticos)
- [x] Temas Noite, Escuro, Rosa, Roxo, Lima, Cor da capa e Minha cor
- [x] Alinhamento à esquerda ou ao centro
- [x] Capa desfocada, película, granulado, sombra, inclinação e tamanho da capa
- [x] Rodapé com "feito com naminhatela.com.br" (sempre) e @ (opcional)
- [x] Baixar, copiar e compartilhar
- [x] Café: faixa com QR e Pix copia e cola, e folha no celular depois do download (precisa dos dados do Pix)

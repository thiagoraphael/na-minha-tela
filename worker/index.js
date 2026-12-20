// Worker do Na Minha Tela (Cloudflare). O site é o dist/ servido como assets estáticos;
// este código só responde em /api/* (wrangler.jsonc → assets.run_worker_first).
//   GET /api/tipos            → tipos de busca ligados (dependem das chaves configuradas)
//   GET /api/busca?tipo&q     → resultados normalizados { titulo, autor, ano, capa, total }
//   GET /api/capa?u=<url>     → repassa a capa de uma fonte conhecida, no mesmo domínio do site
// O repasse existe por dois motivos: as chaves das APIs ficam aqui, fora do navegador, e a capa
// chega sem bloqueio de CORS, então o canvas continua exportando a imagem.
//   GET /api/detalhe?tipo&ref → o que a busca não traz (diretor, criadores, episódios), só pra filme e série
import { FONTES, DETALHES, tiposLigados, CAPA_HOSTS, UA } from './fontes.js';

const json = (data, status = 200, cache = 0) => new Response(JSON.stringify(data), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': cache ? `public, max-age=${cache}` : 'no-store',
  },
});

// Cache da borda da Cloudflare (1 hora). Não existe em *.workers.dev nem fora da Cloudflare (teste em Node).
// A chave leva VERSAO_BUSCA: ao mudar o jeito de montar os resultados, troque a versão e o cache antigo
// é ignorado na hora. O navegador não guarda a busca (o app já lembra o que veio enquanto a página está aberta),
// senão uma correção só chegaria pra quem buscou antes depois de uma hora.
const VERSAO_BUSCA = '2026-12-20e';
const semCacheNoNavegador = (res) => {
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'no-store');
  return out;
};
async function cached(request, ctx, make) {
  const cache = globalThis.caches?.default;
  if (!cache) return semCacheNoNavegador(await make());
  const chave = new URL(request.url);
  chave.searchParams.set('_v', VERSAO_BUSCA);
  const hit = await cache.match(chave.href);
  if (hit) return semCacheNoNavegador(hit);
  const res = await make();
  if (res.ok && ctx?.waitUntil) ctx.waitUntil(cache.put(chave.href, res.clone()));
  return semCacheNoNavegador(res);
}

async function busca(url, env) {
  const tipo = url.searchParams.get('tipo') || '';
  const q = (url.searchParams.get('q') || '').trim().replace(/\s+/g, ' ');
  if (!FONTES[tipo]) return json({ erro: 'Tipo de busca desconhecido.' }, 400);
  if (!q || q.length > 100) return json({ erro: 'Digite de 1 a 100 caracteres.' }, 400);
  if (!tiposLigados(env).includes(tipo)) return json({ erro: 'Essa busca ainda não está ligada.' }, 501);
  try {
    const itens = await FONTES[tipo](q, env);
    // A capa passa pelo repasse; o navegador nunca fala direto com as fontes.
    const via = (u) => (u ? `/api/capa?u=${encodeURIComponent(u)}` : null);
    // NFC: a Open Library às vezes manda o acento separado da letra ("Memórias"), e a fonte desenha um buraco.
    const nfc = (t) => (t || '').normalize('NFC');
    const resultados = itens.slice(0, 12).map((it) => ({ ...it, titulo: nfc(it.titulo), autor: nfc(it.autor), capa: via(it.capa), mini: via(it.mini || it.capa) }));
    return json({ resultados }, 200, 3600);
  } catch (e) {
    console.error(`busca ${tipo}:`, e);
    return json({ erro: 'A fonte não respondeu. Tente de novo daqui a pouco.' }, 502);
  }
}

async function detalhe(url, env) {
  const tipo = url.searchParams.get('tipo') || '';
  const ref = url.searchParams.get('ref') || '';
  if (!DETALHES[tipo]) return json({ erro: 'Esse tipo não tem detalhes.' }, 400);
  if (!/^\d{1,12}$/.test(ref)) return json({ erro: 'Referência inválida.' }, 400);
  if (!tiposLigados(env).includes(tipo)) return json({ erro: 'Essa busca ainda não está ligada.' }, 501);
  try {
    const d = await DETALHES[tipo](ref, env);
    return json({ ...d, autor: (d.autor || '').normalize('NFC') }, 200, 86400);
  } catch (e) {
    console.error(`detalhe ${tipo}:`, e);
    return json({ erro: 'A fonte não respondeu.' }, 502);
  }
}

// ".archive.org" vale para archive.org e qualquer subdomínio; sem ponto, só o host exato.
const hostOk = (u) => u.protocol === 'https:' && CAPA_HOSTS.some((h) => (h.startsWith('.') ? u.hostname === h.slice(1) || u.hostname.endsWith(h) : u.hostname === h));
const MAX_CAPA = 10 * 1024 * 1024;

async function capa(url) {
  let alvo;
  try { alvo = new URL(url.searchParams.get('u') || ''); } catch { return json({ erro: 'Endereço inválido.' }, 400); }
  // Segue os redirecionamentos na mão pra conferir cada destino (a Open Library redireciona pro archive.org).
  for (let i = 0; i < 5; i++) {
    if (!hostOk(alvo)) return json({ erro: 'Fonte de capa não permitida.' }, 403);
    const res = await fetch(alvo, { redirect: 'manual', headers: { 'user-agent': UA }, cf: { cacheTtl: 604800, cacheEverything: true } });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) break;
      alvo = new URL(loc, alvo);
      continue;
    }
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !type.startsWith('image/')) return json({ erro: 'Capa não encontrada.' }, 404);
    if (Number(res.headers.get('content-length') || 0) > MAX_CAPA) return json({ erro: 'Capa grande demais.' }, 413);
    return new Response(res.body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=604800', 'x-content-type-options': 'nosniff' } });
  }
  return json({ erro: 'Redirecionamentos demais.' }, 508);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (request.method !== 'GET') return json({ erro: 'Só GET.' }, 405);
    if (url.pathname === '/api/tipos') return json({ tipos: tiposLigados(env) }, 200, 300);
    if (url.pathname === '/api/busca') return cached(request, ctx, () => busca(url, env));
    if (url.pathname === '/api/detalhe') return cached(request, ctx, () => detalhe(url, env));
    if (url.pathname === '/api/capa') return capa(url);
    return json({ erro: 'Não encontrado.' }, 404);
  },
};

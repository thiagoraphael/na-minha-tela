// Testes do Worker com fetch simulado (sem rede): npm test
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const call = (path, env = {}) => worker.fetch(new Request(`https://naminhatela.test${path}`), env, {});
const jsonRes = (data) => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });

test('tipos: livro, anime e música sempre; filme, série e jogo só com as chaves', async () => {
  assert.deepEqual((await (await call('/api/tipos')).json()).tipos, ['livro', 'anime', 'musica']);
  const env = { TMDB_TOKEN: 't', TWITCH_CLIENT_ID: 'i', TWITCH_CLIENT_SECRET: 's' };
  assert.deepEqual((await (await call('/api/tipos', env)).json()).tipos, ['livro', 'filme', 'serie', 'anime', 'jogo', 'musica']);
});

test('busca valida tipo, texto e chave', async () => {
  assert.equal((await call('/api/busca?tipo=xyz&q=duna')).status, 400);
  assert.equal((await call('/api/busca?tipo=livro&q=%20')).status, 400);
  assert.equal((await call(`/api/busca?tipo=livro&q=${'a'.repeat(101)}`)).status, 400);
  assert.equal((await call('/api/busca?tipo=filme&q=duna')).status, 501);
});

test('livro: normaliza a Open Library, descarta sem capa e passa a capa pelo repasse', async () => {
  globalThis.fetch = async () => jsonRes({ docs: [
    { title: 'Duna', author_name: ['Frank Herbert'], first_publish_year: 1965, cover_i: 42, number_of_pages_median: 680 },
    { title: 'Sem capa', author_name: ['X'] },
  ] });
  const res = await call('/api/busca?tipo=livro&q=duna');
  assert.equal(res.status, 200);
  const { resultados } = await res.json();
  assert.equal(resultados.length, 1);
  assert.deepEqual(resultados[0], {
    titulo: 'Duna', autor: 'Frank Herbert', ano: '1965', total: 680,
    capa: `/api/capa?u=${encodeURIComponent('https://covers.openlibrary.org/b/id/42-L.jpg')}`,
    mini: `/api/capa?u=${encodeURIComponent('https://covers.openlibrary.org/b/id/42-M.jpg')}`,
  });
});

test('filme: usa o token do TMDB e monta o pôster', async () => {
  let auth;
  globalThis.fetch = async (url, init) => { auth = init.headers.authorization; return jsonRes({ results: [{ title: 'Duna', release_date: '2021-10-21', poster_path: '/p.jpg' }] }); };
  const { resultados } = await (await call('/api/busca?tipo=filme&q=duna', { TMDB_TOKEN: 'abc' })).json();
  assert.equal(auth, 'Bearer abc');
  assert.equal(resultados[0].ano, '2021');
  assert.match(resultados[0].capa, /image\.tmdb\.org%2Ft%2Fp%2Fw780%2Fp\.jpg$/);
});

test('fonte fora do ar vira 502 com mensagem', async () => {
  globalThis.fetch = async () => new Response('', { status: 503 });
  const res = await call('/api/busca?tipo=musica&q=abc');
  assert.equal(res.status, 502);
  assert.ok((await res.json()).erro);
});

test('capa: só https de hosts conhecidos, inclusive depois de redirecionar', async () => {
  assert.equal((await call(`/api/capa?u=${encodeURIComponent('https://evil.example/a.jpg')}`)).status, 403);
  assert.equal((await call(`/api/capa?u=${encodeURIComponent('http://image.tmdb.org/a.jpg')}`)).status, 403);
  // Redirecionamento pra fora da lista é barrado.
  globalThis.fetch = async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/a.jpg' } });
  assert.equal((await call(`/api/capa?u=${encodeURIComponent('https://covers.openlibrary.org/b/id/1-L.jpg')}`)).status, 403);
  // Redirecionamento pro archive.org é seguido.
  globalThis.fetch = async (url) => (String(url).includes('openlibrary')
    ? new Response(null, { status: 302, headers: { location: 'https://archive.org/download/x/1-L.jpg' } })
    : new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } }));
  const ok = await call(`/api/capa?u=${encodeURIComponent('https://covers.openlibrary.org/b/id/1-L.jpg')}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'image/jpeg');
  // Resposta que não é imagem não passa.
  globalThis.fetch = async () => new Response('<html>', { headers: { 'content-type': 'text/html' } });
  assert.equal((await call(`/api/capa?u=${encodeURIComponent('https://image.tmdb.org/a.jpg')}`)).status, 404);
});

test('fora de /api, entrega o site estático', async () => {
  const res = await call('/', { ASSETS: { fetch: () => new Response('site') } });
  assert.equal(await res.text(), 'site');
});

test('música: normaliza o Deezer e usa a capa grande', async () => {
  globalThis.fetch = async () => jsonRes({ data: [
    { title: 'Clube da Esquina', artist: { name: 'Milton Nascimento' }, cover_xl: 'https://cdn-images.dzcdn.net/images/cover/x/1000x1000.jpg' },
    { title: 'Sem capa', artist: { name: 'X' } },
  ] });
  const { resultados } = await (await call('/api/busca?tipo=musica&q=clube')).json();
  assert.equal(resultados.length, 1);
  assert.equal(resultados[0].autor, 'Milton Nascimento');
  assert.match(resultados[0].capa, /dzcdn\.net/);
});

test('música: erro do Deezer dentro de um 200 vira 502', async () => {
  globalThis.fetch = async () => jsonRes({ error: { type: 'Exception', message: 'Quota limit exceeded' } });
  assert.equal((await call('/api/busca?tipo=musica&q=clube')).status, 502);
});

test('título e autor saem com os acentos juntos (NFC)', async () => {
  globalThis.fetch = async () => jsonRes({ docs: [{ title: 'Memo\u0301rias po\u0301stumas', author_name: ['Jose\u0301'], cover_i: 1 }] });
  const { resultados } = await (await call('/api/busca?tipo=livro&q=memorias')).json();
  assert.equal(resultados[0].titulo, 'Memórias póstumas');
  assert.equal(resultados[0].autor, 'José');
});

test('autor em cirílico vira nome latino no padrão brasileiro', async () => {
  const { transliterar } = await import('../worker/fontes.js');
  assert.equal(transliterar('Фёдор Достоевский'), 'Fiodor Dostoievski');
  assert.equal(transliterar('Лев Толстой'), 'Lev Tolstoi');
  assert.equal(transliterar('Антон Чехов'), 'Anton Tchekhov');
  assert.equal(transliterar('Максим Горький'), 'Maksim Gorki');
});

test('livro: usa a variante com acento do português, recusa outra e joga título em cirílico pro fim', async () => {
  globalThis.fetch = async () => jsonRes({ docs: [
    { title: 'Преступление и наказание', author_name: ['Фёдор Достоевский'], author_alternative_name: ['Fiódor Dostoïevski', 'Fiódor Dostoiévski'], cover_i: 1 },
    { title: 'Crime e castigo', author_name: ['Фёдор Достоевский'], author_alternative_name: ['Fyidor Dostotvsky', 'Fiódor Dostoïevski'], cover_i: 2 },
    { title: 'Ana Kariênina', author_name: ['Лев Толстой'], cover_i: 3 },
  ] });
  const { resultados } = await (await call('/api/busca?tipo=livro&q=dostoievski')).json();
  assert.deepEqual(resultados.map((r) => r.titulo), ['Crime e castigo', 'Ana Kariênina', 'Преступление и наказание']);
  assert.equal(resultados[0].autor, 'Fiodor Dostoievski'); // só variantes ruins: fica a transliteração
  assert.equal(resultados[1].autor, 'Lev Tolstoi');
  assert.equal(resultados[2].autor, 'Fiódor Dostoiévski'); // variante em português, com acento
});

test('busca: o navegador não guarda; a borda guarda com a versão na chave', async () => {
  globalThis.fetch = async () => jsonRes({ docs: [{ title: 'Duna', author_name: ['Frank Herbert'], cover_i: 1 }] });
  const guardados = [];
  globalThis.caches = { default: { match: async () => undefined, put: async (k, r) => { guardados.push([k, r.headers.get('cache-control')]); } } };
  try {
    const esperas = [];
    const res = await worker.fetch(new Request('https://naminhatela.test/api/busca?tipo=livro&q=duna'), {}, { waitUntil: (p) => esperas.push(p) });
    await Promise.all(esperas);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(guardados.length, 1);
    assert.match(guardados[0][0], /[?&]_v=/);
    assert.match(guardados[0][1], /max-age=3600/);
  } finally { delete globalThis.caches; }
});

test('anime: Kitsu com título em inglês, estúdio sem repetir, episódios e ordem por popularidade', async () => {
  let pedido;
  globalThis.fetch = async (url) => { pedido = new URL(String(url)); return jsonRes({
    data: [
      { id: '9', attributes: { titles: {}, canonicalTitle: 'Onigiri', posterImage: { original: 'https://media.kitsu.app/o.jpg' }, popularityRank: 3406, subtype: 'TV', episodeCount: 13 }, relationships: {} },
      { id: '1', attributes: { titles: { en: 'Demon Slayer: Kimetsu no Yaiba' }, canonicalTitle: 'Kimetsu no Yaiba', posterImage: { original: 'https://media.kitsu.app/a.jpg', small: 'https://media.kitsu.app/a-s.jpg' }, startDate: '2019-04-06', subtype: 'TV', episodeCount: 26, popularityRank: 10 },
        relationships: { animeProductions: { data: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }] } } },
      { id: '2', attributes: { titles: { en: 'Mugen Train' }, posterImage: { large: 'https://media.kitsu.app/b.jpg' }, subtype: 'movie', episodeCount: 1, popularityRank: 23 }, relationships: {} },
      { id: '3', attributes: { titles: { en: 'Adulto' }, posterImage: { original: 'https://media.kitsu.app/c.jpg' }, nsfw: true, popularityRank: 1 }, relationships: {} },
    ],
    included: [
      { type: 'animeProductions', id: 'p1', attributes: { role: 'studio' }, relationships: { producer: { data: { id: 'u' } } } },
      { type: 'animeProductions', id: 'p2', attributes: { role: 'studio' }, relationships: { producer: { data: { id: 'u' } } } },
      { type: 'animeProductions', id: 'p3', attributes: { role: 'licensor' }, relationships: { producer: { data: { id: 'x' } } } },
      { type: 'producers', id: 'u', attributes: { name: 'ufotable' } },
      { type: 'producers', id: 'x', attributes: { name: 'Aniplex' } },
    ],
  }); };
  const { resultados } = await (await call('/api/busca?tipo=anime&q=demon')).json();
  assert.equal(pedido.hostname, 'kitsu.app');
  assert.equal(pedido.searchParams.get('filter[text]'), 'demon');
  assert.deepEqual(resultados.map((r) => [r.titulo, r.autor, r.ano, r.total]), [
    ['Demon Slayer: Kimetsu no Yaiba', 'ufotable', '2019', 26],
    ['Mugen Train', '', '', null],
    ['Onigiri', '', '', 13],
  ]);
  assert.match(resultados[0].capa, /a.jpg/);
  assert.match(resultados[0].mini, /a-s.jpg/);
});

test('anime: Kitsu fora do ar vira 502', async () => {
  globalThis.fetch = async () => new Response('', { status: 500 });
  assert.equal((await call('/api/busca?tipo=anime&q=x')).status, 502);
});

test('filme: resultado leva o id do TMDB, e o detalhe traz o diretor', async () => {
  const env = { TMDB_TOKEN: 'abc' };
  globalThis.fetch = async () => jsonRes({ results: [{ id: 438631, title: 'Duna', release_date: '2021-10-21', poster_path: '/p.jpg' }] });
  const { resultados } = await (await call('/api/busca?tipo=filme&q=duna', env)).json();
  assert.equal(resultados[0].ref, '438631');
  let pedido;
  globalThis.fetch = async (url) => { pedido = String(url); return jsonRes({ credits: { crew: [{ job: 'Producer', name: 'X' }, { job: 'Director', name: 'Denis Villeneuve' }] } }); };
  const d = await (await call('/api/detalhe?tipo=filme&ref=438631', env)).json();
  assert.match(pedido, /\/movie\/438631\?.*append_to_response=credits/);
  assert.equal(d.autor, 'Denis Villeneuve');
});

test('série: o detalhe traz criadores e número de episódios', async () => {
  globalThis.fetch = async () => jsonRes({ created_by: [{ name: 'Vince Gilligan' }], number_of_episodes: 62 });
  const d = await (await call('/api/detalhe?tipo=serie&ref=1396', { TMDB_TOKEN: 'abc' })).json();
  assert.deepEqual(d, { autor: 'Vince Gilligan', total: 62 });
});

test('detalhe valida tipo, referência e chave', async () => {
  assert.equal((await call('/api/detalhe?tipo=livro&ref=1', { TMDB_TOKEN: 'a' })).status, 400);
  assert.equal((await call('/api/detalhe?tipo=filme&ref=abc', { TMDB_TOKEN: 'a' })).status, 400);
  assert.equal((await call('/api/detalhe?tipo=filme&ref=1')).status, 501);
});

test('jogo: IGDB pede só jogos principais (sem edições repetidas) e lê o desenvolvedor', async () => {
  let corpo;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('id.twitch.tv')) return jsonRes({ access_token: 'tok', expires_in: 5000000 });
    corpo = init.body;
    return jsonRes([{ name: 'Hollow Knight', first_release_date: 1487894400, cover: { image_id: 'co93cr' }, involved_companies: [{ developer: true, company: { name: 'Team Cherry' } }, { developer: false, company: { name: 'Outra' } }] }]);
  };
  const { resultados } = await (await call('/api/busca?tipo=jogo&q=hollow', { TWITCH_CLIENT_ID: 'i', TWITCH_CLIENT_SECRET: 's' })).json();
  assert.match(corpo, /version_parent = null/);
  assert.deepEqual([resultados[0].titulo, resultados[0].autor, resultados[0].ano], ['Hollow Knight', 'Team Cherry', '2017']);
});

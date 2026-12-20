// Fontes da busca. Cada uma recebe o texto e devolve itens no mesmo formato:
//   { titulo, autor, ano, capa (URL original, grande), mini (versão pequena pra lista), total (páginas ou episódios,
//     quando a fonte sabe), ref (id na fonte, só quando DETALHES completa o item depois da escolha) }
// Livros (Open Library), animes (Kitsu) e música (Deezer) não pedem chave. Filmes e séries precisam de TMDB_TOKEN; jogos, de
// TWITCH_CLIENT_ID e TWITCH_CLIENT_SECRET (IGDB). Sem a chave, o tipo some do app.

// Identificação pedida pela Open Library.
export const UA = 'NaMinhaTela/0.1 (+https://naminhatela.com.br)';

// Hosts de onde o repasse aceita buscar capas. Começando com ponto: vale o domínio e qualquer subdomínio.
export const CAPA_HOSTS = ['covers.openlibrary.org', '.archive.org', 'image.tmdb.org', 'images.igdb.com', '.dzcdn.net', '.kitsu.app'];

export function tiposLigados(env = {}) {
  const t = ['livro'];
  if (env.TMDB_TOKEN) t.push('filme', 'serie');
  t.push('anime');
  if (env.TWITCH_CLIENT_ID && env.TWITCH_CLIENT_SECRET) t.push('jogo');
  t.push('musica');
  return t;
}

async function getJson(url, init = {}) {
  const res = await fetch(url, { ...init, headers: { 'user-agent': UA, accept: 'application/json', ...init.headers } });
  if (!res.ok) throw new Error(`${new URL(url).hostname} respondeu ${res.status}`);
  return res.json();
}
const ano = (data) => (/^\d{4}/.exec(data || '') || [])[0] || '';

// ---------- Livros: Open Library ----------
// Autores russos vêm em cirílico ("Фёдор Достоевский"). Translitera no jeito usado nas editoras brasileiras
// ("Fiodor Dostoievski") e, se alguma das variantes da Open Library bater com isso ignorando acentos,
// usa a variante, que pode trazer os acentos ("Fiódor Dostoiévski"). Outros alfabetos (grego, japonês...)
// usam a primeira variante em letras latinas, quando houver.
const CIRILICO = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'io', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'tch', ш: 'ch', щ: 'chtch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'iu', я: 'ia', і: 'i', ї: 'i', є: 'ie', ґ: 'g',
};
const temCirilico = (t) => /[\u0400-\u04FF]/.test(t);
export const latino = (t) => !/[^\u0020-\u024F\u1E00-\u1EFF\s.,'’()&-]/.test(t);
const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Variante só serve se os acentos dela existirem em português (fora "Dostoïevski", com trema do francês).
const acentoPt = (t) => !/[^\u0020-\u007E\u2019áàâãéêíóôõúüçÁÀÂÃÉÊÍÓÔÕÚÜÇ]/.test(t);
export function transliterar(nome) {
  return nome.split(/(\s+)/).map((palavra) => {
    let out = '';
    const letras = [...palavra];
    letras.forEach((c, i) => {
      const low = c.toLowerCase();
      let r = CIRILICO[low] ?? c;
      const antes = (letras[i - 1] || '').toLowerCase();
      // "е" no começo da palavra ou depois de vogal soa "ie" (Достоевский → Dostoievski).
      if (low === 'е' && (i === 0 || 'аеёиоуыэюяй'.includes(antes))) r = 'ie';
      // Terminações -ий, -ый e -ой (Достоевский, Толстой).
      if (low === 'й' && i === letras.length - 1 && 'иы'.includes(antes)) r = '';
      if (c !== low && r) r = r[0].toUpperCase() + r.slice(1);
      out += r;
    });
    return out;
  }).join('');
}
function autorLatino(nome, variantes) {
  if (latino(nome)) return nome;
  const latinas = variantes.filter(latino);
  if (temCirilico(nome)) {
    const t = transliterar(nome);
    return latinas.find((v) => acentoPt(v) && semAcento(v) === semAcento(t)) || t;
  }
  return latinas[0] || nome;
}
async function livro(q) {
  const u = new URL('https://openlibrary.org/search.json');
  u.search = new URLSearchParams({ q, limit: '15', fields: 'title,author_name,author_alternative_name,first_publish_year,cover_i,number_of_pages_median' });
  const { docs = [] } = await getJson(u);
  const itens = docs.filter((d) => d.cover_i).map((d) => ({
    titulo: d.title,
    autor: (d.author_name || []).slice(0, 2).map((a) => autorLatino(a, d.author_alternative_name || [])).join(', '),
    ano: d.first_publish_year ? String(d.first_publish_year) : '',
    capa: `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`,
    mini: `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`,
    total: d.number_of_pages_median || null,
  }));
  // Título em outro alfabeto ("Преступление и наказание") vai pro fim: quem busca em português quer a edição daqui.
  return [...itens.filter((it) => latino(it.titulo)), ...itens.filter((it) => !latino(it.titulo))];
}

// ---------- Filmes e séries: TMDB (token de leitura v4) ----------
async function tmdb(kind, q, env) {
  const u = new URL(`https://api.themoviedb.org/3/search/${kind}`);
  u.search = new URLSearchParams({ query: q, language: 'pt-BR', include_adult: 'false' });
  const { results = [] } = await getJson(u, { headers: { authorization: `Bearer ${env.TMDB_TOKEN}` } });
  return results.filter((r) => r.poster_path).map((r) => ({
    titulo: r.title || r.name,
    autor: '',
    ano: ano(r.release_date || r.first_air_date),
    capa: `https://image.tmdb.org/t/p/w780${r.poster_path}`,
    mini: `https://image.tmdb.org/t/p/w92${r.poster_path}`,
    total: null,
    ref: String(r.id),
  }));
}

// Detalhes que a busca do TMDB não traz: diretor (filme), criadores e episódios (série).
// Só roda quando a pessoa escolhe um resultado, pra não fazer 15 pedidos a cada busca.
async function tmdbDetalhe(kind, id, env) {
  const u = new URL(`https://api.themoviedb.org/3/${kind}/${id}`);
  u.search = new URLSearchParams({ language: 'pt-BR', ...(kind === 'movie' ? { append_to_response: 'credits' } : {}) });
  const d = await getJson(u, { headers: { authorization: `Bearer ${env.TMDB_TOKEN}` } });
  if (kind === 'movie') {
    const diretores = (d.credits?.crew || []).filter((c) => c.job === 'Director').map((c) => c.name);
    return { autor: diretores.slice(0, 2).join(', ') };
  }
  return { autor: (d.created_by || []).map((c) => c.name).slice(0, 2).join(', '), total: d.number_of_episodes || null };
}

// ---------- Jogos: IGDB (token da Twitch, renovado sozinho) ----------
let twitch = { token: '', ate: 0 };
async function twitchToken(env) {
  if (twitch.token && Date.now() < twitch.ate) return twitch.token;
  const u = new URL('https://id.twitch.tv/oauth2/token');
  u.search = new URLSearchParams({ client_id: env.TWITCH_CLIENT_ID, client_secret: env.TWITCH_CLIENT_SECRET, grant_type: 'client_credentials' });
  const r = await getJson(u, { method: 'POST' });
  twitch = { token: r.access_token, ate: Date.now() + (r.expires_in - 300) * 1000 };
  return twitch.token;
}
async function jogo(q, env) {
  const busca = q.replace(/["\\;]/g, ' ');
  const games = await getJson('https://api.igdb.com/v4/games', {
    method: 'POST',
    headers: { 'client-id': env.TWITCH_CLIENT_ID, authorization: `Bearer ${await twitchToken(env)}`, 'content-type': 'text/plain' },
    body: `search "${busca}"; fields name,first_release_date,cover.image_id,involved_companies.developer,involved_companies.company.name; where cover != null & version_parent = null; limit 15;`,
  });
  return games.map((g) => {
    const devs = (g.involved_companies || []).filter((c) => c.developer).map((c) => c.company?.name).filter(Boolean);
    return {
      titulo: g.name,
      autor: devs.slice(0, 2).join(', '),
      ano: g.first_release_date ? String(new Date(g.first_release_date * 1000).getUTCFullYear()) : '',
      capa: `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${g.cover.image_id}.jpg`,
      mini: `https://images.igdb.com/igdb/image/upload/t_cover_small/${g.cover.image_id}.jpg`,
      total: null,
    };
  });
}

// ---------- Animes: Kitsu (sem chave) ----------
// Era o AniList, mas ele bloqueia os servidores da Cloudflare (403 "manually blocked", visto em 20/12).
// Título em inglês quando existe (é como a maioria conhece aqui: "Demon Slayer"), senão o romaji.
// Reordena por popularidade: a ordem por semelhança do Kitsu põe coisas obscuras na frente.
async function anime(q) {
  const u = new URL('https://kitsu.app/api/edge/anime');
  u.search = new URLSearchParams({
    'filter[text]': q,
    'page[limit]': '15',
    'fields[anime]': 'titles,canonicalTitle,posterImage,episodeCount,startDate,subtype,popularityRank,nsfw,animeProductions',
    include: 'animeProductions.producer',
  });
  const r = await getJson(u, { headers: { accept: 'application/vnd.api+json' } });
  // Estúdio: anime → animeProductions (role "studio") → producer.
  const inc = new Map((r.included || []).map((x) => [`${x.type}:${x.id}`, x]));
  const estudios = (a) => (a.relationships?.animeProductions?.data || [])
    .map((ref) => inc.get(`animeProductions:${ref.id}`))
    .filter((ap) => ap?.attributes?.role === 'studio')
    .map((ap) => inc.get(`producers:${ap.relationships?.producer?.data?.id}`)?.attributes?.name)
    .filter(Boolean);
  return (r.data || [])
    .filter((a) => !a.attributes.nsfw && (a.attributes.posterImage?.original || a.attributes.posterImage?.large))
    .sort((a, b) => (a.attributes.popularityRank ?? 1e9) - (b.attributes.popularityRank ?? 1e9))
    .map((a) => {
      const t = a.attributes;
      return {
        titulo: t.titles?.en || t.canonicalTitle,
        autor: [...new Set(estudios(a))].slice(0, 2).join(', '),
        ano: ano(t.startDate),
        capa: t.posterImage.original || t.posterImage.large,
        mini: t.posterImage.small || t.posterImage.large,
        // Filme de anime vem como "1 episódio": sem total, a imagem não mostra isso.
        total: t.subtype === 'movie' ? null : t.episodeCount || null,
      };
    });
}

// ---------- Música: Deezer (sem chave) ----------
// Trocou o MusicBrainz, que vivia respondendo 503 por limite de pedidos. A busca do Deezer não traz o ano.
async function musica(q) {
  const u = new URL('https://api.deezer.com/search/album');
  u.search = new URLSearchParams({ q, limit: '15' });
  const d = await getJson(u);
  if (d.error) throw new Error(`Deezer: ${d.error.message || d.error.type}`);
  return (d.data || []).filter((a) => a.cover_xl || a.cover_big).map((a) => ({
    titulo: a.title,
    autor: a.artist?.name || '',
    ano: '',
    capa: a.cover_xl || a.cover_big,
    mini: a.cover_medium || a.cover_big,
    total: null,
  }));
}

export const FONTES = {
  livro,
  filme: (q, env) => tmdb('movie', q, env),
  serie: (q, env) => tmdb('tv', q, env),
  anime,
  jogo,
  musica,
};

// Completa um resultado escolhido (ref = id na fonte). Só os tipos listados aqui têm detalhes.
export const DETALHES = {
  filme: (ref, env) => tmdbDetalhe('movie', ref, env),
  serie: (ref, env) => tmdbDetalhe('tv', ref, env),
};

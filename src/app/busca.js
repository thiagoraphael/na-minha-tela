// ---------- Busca opcional da obra (spec 6.3) ----------
// Pergunta ao Worker quais tipos estão ligados (/api/tipos). Se não houver servidor (ex.: dist/ aberto
// num servidor estático qualquer), a busca continua escondida e o app funciona só com upload.
// Os resultados chegam de /api/busca e as capas de /api/capa, no mesmo domínio: o canvas não fica "sujo".
const busca = (() => {
  const TIPO_KEY = 'busca:tipo';
  let tipos = null;
  const carregar = () => (tipos ||= fetch('/api/tipos').then((r) => (r.ok ? r.json() : { tipos: [] })).then((d) => d.tipos || []).catch(() => []));

  // Filme e série chegam sem diretor, criadores e episódios: busca isso só no item escolhido.
  // Se falhar, segue com o que a busca já trouxe.
  async function completo(it, tipo) {
    if (!it.ref) return it;
    try {
      const r = await fetch(`/api/detalhe?tipo=${encodeURIComponent(tipo)}&ref=${encodeURIComponent(it.ref)}`);
      if (!r.ok) return it;
      const d = await r.json();
      return { ...it, autor: d.autor || it.autor, total: d.total || it.total };
    } catch { return it; }
  }

  // Capa de um resultado → imagem pronta pro canvas.
  async function capaImagem(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Essa capa não está disponível. Envie a sua ou escolha outro resultado.');
    return fileToImage(await res.blob());
  }

  function item(it, i) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'busca__item';
    b.dataset.i = i;
    const im = document.createElement('img');
    im.alt = '';
    im.loading = 'lazy';
    im.decoding = 'async';
    // Se a capa não carregar, o item sai da lista.
    im.onerror = () => li.remove();
    im.src = it.mini || it.capa;
    const txt = document.createElement('span');
    txt.className = 'busca__txt';
    const t = document.createElement('strong');
    t.textContent = it.titulo;
    const m = document.createElement('small');
    m.textContent = [it.autor, it.ano].filter(Boolean).join(' · ');
    txt.append(t, m);
    b.append(im, txt);
    li.append(b);
    return li;
  }

  /** Liga um bloco [data-busca]. onPick(item, tipo) recebe o resultado escolhido. */
  async function bind(zone, { status, onPick }) {
    const lista = await carregar();
    if (!lista.length) return;
    const sel = $('[data-busca-tipo]', zone);
    const q = $('[data-busca-q]', zone);
    const res = $('[data-busca-res]', zone);
    [...sel.options].forEach((o) => { if (!lista.includes(o.value)) o.remove(); });
    const salvo = store.get(TIPO_KEY, '');
    if (lista.includes(salvo)) sel.value = salvo;
    zone.hidden = false;

    // Resultados aparecem enquanto a pessoa digita: espera uma pausa curta, a partir de 3 letras,
    // cancela o pedido anterior e lembra o que já veio (apagar letras não busca de novo).
    const MIN = 3, PAUSA = 450;
    const memo = new Map();
    let atual = [];
    let pedido = 0;
    let ctrl = null;
    let timer = 0;
    const mostrar = (lista) => { atual = lista; res.replaceChildren(...lista.map(item)); };
    async function buscar({ ao_digitar = false } = {}) {
      clearTimeout(timer);
      const termo = q.value.trim().replace(/\s+/g, ' ');
      if (!termo) { if (!ao_digitar) q.focus(); mostrar([]); return; }
      if (ao_digitar && termo.length < MIN) return;
      const chave = `${sel.value}:${termo.toLowerCase()}`;
      const n = ++pedido;
      ctrl?.abort();
      if (memo.has(chave)) { mostrar(memo.get(chave)); if (!ao_digitar) contar(); return; }
      ctrl = new AbortController();
      zone.setAttribute('aria-busy', 'true');
      try {
        const r = await fetch(`/api/busca?tipo=${encodeURIComponent(sel.value)}&q=${encodeURIComponent(termo)}`, { signal: ctrl.signal });
        const d = await r.json().catch(() => ({}));
        if (n !== pedido) return; // chegou uma busca mais nova
        if (!r.ok) throw new Error(d.erro || 'A busca falhou.');
        memo.set(chave, d.resultados || []);
        mostrar(d.resultados || []);
        // Enquanto digita, só avisa quando não acha nada (o leitor de tela não fica repetindo a contagem).
        if (!ao_digitar || !atual.length) contar();
      } catch (e) {
        if (e.name !== 'AbortError' && n === pedido) say(status, e.message, 5000);
      } finally {
        if (n === pedido) zone.removeAttribute('aria-busy');
      }
    }
    const contar = () => say(status, atual.length ? `${atual.length} resultado${atual.length === 1 ? '' : 's'}.` : 'Nada encontrado. Tente outro nome ou envie a capa.', 4000);
    zone.querySelector('[data-busca-go]').addEventListener('click', () => buscar());
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => buscar({ ao_digitar: true }), PAUSA); });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } });
    sel.addEventListener('change', () => { store.set(TIPO_KEY, sel.value); if (q.value.trim()) buscar(); });
    res.addEventListener('click', async (e) => {
      const b = e.target.closest('.busca__item');
      if (!b) return;
      b.setAttribute('aria-busy', 'true');
      try { await onPick(await completo(atual[Number(b.dataset.i)], sel.value), sel.value); }
      catch (err) { say(status, err.message, 5000); }
      finally { b.removeAttribute('aria-busy'); }
    });
  }

  // Créditos das fontes no rodapé (o TMDB exige o aviso).
  async function creditos(el) {
    if (!el) return;
    const lista = await carregar();
    if (!lista.length) return;
    const nomes = [];
    if (lista.includes('livro')) nomes.push('Open Library');
    if (lista.includes('filme')) nomes.push('TMDB');
    if (lista.includes('anime')) nomes.push('AniList');
    if (lista.includes('jogo')) nomes.push('IGDB');
    if (lista.includes('musica')) nomes.push('Deezer');
    el.textContent = `Dados da busca: ${nomes.join(', ').replace(/, ([^,]*)$/, ' e $1')}.${lista.includes('filme') ? ' Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB.' : ''}`;
    el.hidden = false;
  }

  return { bind, capaImagem, creditos };
})();

(function () {
  'use strict';
  // Stream Info. Twitch can be changed here. The others are shown, with a button to their own page.
  const LANGS = { en: 'English', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian', pt: 'Portuguese', nl: 'Dutch', sv: 'Swedish', no: 'Norwegian', da: 'Danish', fi: 'Finnish', pl: 'Polish', cs: 'Czech', sk: 'Slovak', hu: 'Hungarian', ro: 'Romanian', bg: 'Bulgarian', el: 'Greek', tr: 'Turkish', ru: 'Russian', uk: 'Ukrainian', ar: 'Arabic', hi: 'Hindi', th: 'Thai', vi: 'Vietnamese', id: 'Indonesian', ms: 'Malay', tl: 'Tagalog', ja: 'Japanese', ko: 'Korean', zh: 'Chinese', ca: 'Catalan', asl: 'American Sign Language', other: 'Other' };
  const LABELS = [['DebatedSocialIssuesAndPolitics', 'Politics and sensitive social issues'], ['DrugsIntoxication', 'Drugs, intoxication or excessive tobacco use'], ['Gambling', 'Gambling'], ['ProfanityVulgarity', 'Significant profanity or vulgarity'], ['SexualThemes', 'Sexual themes'], ['ViolentGraphic', 'Violent and graphic depictions']];

  // Only what changed is sent. Throws in plain words when something will not be accepted.
  function changes(was, now) {
    const body = {};
    const title = now.title.trim();
    if (title !== was.title) { if (!title) throw new Error('The title cannot be empty.'); if (title.length > 140) throw new Error('The title can be up to 140 characters.'); body.title = title; }
    const tags = now.tags.split(/[,\n]/).map((t) => t.trim().replace(/^#/, '')).filter(Boolean);
    if (tags.join().toLowerCase() !== (was.tags || []).join().toLowerCase()) {
      if (tags.length > 10) throw new Error('Twitch allows up to 10 tags.');
      const bad = tags.find((t) => t.length > 25 || /[\s\p{P}\p{S}]/u.test(t));
      if (bad) throw new Error('The tag ' + bad + ' will not work. Tags are up to 25 letters or numbers, with no spaces.');
      if (new Set(tags.map((t) => t.toLowerCase())).size !== tags.length) throw new Error('Two tags are the same.');
      body.tags = tags;
    }
    if (now.language !== was.broadcaster_language) body.broadcaster_language = now.language;
    const had = new Set(was.content_classification_labels || []), diff = LABELS.map(([id]) => ({ id, is_enabled: now.labels.includes(id) })).filter((l) => l.is_enabled !== had.has(l.id));
    if (diff.length) body.content_classification_labels = diff;
    if (now.branded !== !!was.is_branded_content) body.is_branded_content = now.branded;
    return body;
  }
  MCH.streamCore = { changes, LABELS };
  if (typeof document === 'undefined') return;

  const { el, settings } = MCH;
  const { accounts, ask, toast, form, label, boxes, logo, openPage, renderPanel, head } = MCH.app;
  const go = (url) => window.open(url, '_blank', 'noopener');
  const button = (t, fn, cls) => el('button', { type: 'button', class: cls || '', on: { click: fn } }, t);
  const EDIT = { youtube: ['YouTube Studio', 'https://studio.youtube.com/'], kick: ['Kick dashboard', 'https://dashboard.kick.com/stream'], tiktok: ['TikTok Live Center', 'https://livecenter.tiktok.com/producer'] };
  const WHY = { youtube: 'YouTube needs a Google sign-in to change this, so it is changed on YouTube.', kick: 'Kick does not let this dock change it, so it is changed on Kick.', tiktok: 'TikTok has no way for apps to change this, so it is changed in Live Center.' };
  let currentId = null, was = null, draft = null, problem = '', load = 0, saving = false, gameList = [], gameTimer = null;

  const all = () => boxes().filter((a) => !a.link);
  const current = () => all().find((a) => a.id === currentId) || all().find((a) => a.platform === 'twitch') || all()[0] || null;
  const live = (a) => accounts.find((x) => x.id === a.id);
  const login = (a) => encodeURIComponent(a.user ? a.user.login : a.name.toLowerCase());

  async function refresh() {
    const c = current(), a = c && live(c), id = ++load;
    was = draft = null;
    problem = '';
    gameList = [];
    if (!a || a.platform !== 'twitch' || !(a.user || a.demo) || a.stopped) { renderPanel(); return; }
    try {
      const i = await a.channelInfo();
      if (id !== load) return;
      was = Object.assign({ tags: [], content_classification_labels: [], broadcaster_language: 'en', is_branded_content: false, title: '', game_id: '', game_name: '' }, i);
      draft = { title: was.title, tags: was.tags.join(', '), language: was.broadcaster_language, labels: [...was.content_classification_labels], branded: !!was.is_branded_content, game: { id: was.game_id, name: was.game_name } };
    } catch (e) { if (id !== load) return; problem = 'Could not read it from Twitch: ' + e.message; }
    renderPanel();
  }
  async function saveInfo(a) {
    if (saving) return;
    let body;
    try { body = changes(was, draft); } catch (e) { toast(e.message); return; }
    saving = true;
    try {
      const name = draft.game.name.trim();
      if (name.toLowerCase() !== (was.game_name || '').toLowerCase()) {
        const g = !name ? { id: '0' } : draft.game.id && draft.game.picked === name ? { id: draft.game.id } : await a.findCategory(name);
        if (!g) throw new Error('Twitch has no category called ' + name + '. Pick one from the list.');
        body.game_id = g.id;
      }
      if (!Object.keys(body).length) toast('Nothing was changed.');
      else { await a.setChannelInfo(body); toast('Stream info saved for ' + label(a)); if (current() && current().id === a.id) await refresh(); }
    } catch (e) { toast('Not saved: ' + e.message); }
    saving = false;
  }
  function categoryBox(a) {
    const list = el('div', { class: 'gameList', hidden: true });
    const box = el('input', { type: 'text', value: draft.game.name, 'aria-label': 'Category', placeholder: 'Search for a category', spellcheck: false, autocomplete: 'off' });
    const pick = (g) => { draft.game = { id: g.id, name: g.name, picked: g.name }; box.value = g.name; list.hidden = true; };
    const show = () => { list.replaceChildren(...gameList.slice(0, 8).map((g) => button(g.name, () => pick(g)))); list.hidden = !gameList.length; };
    box.addEventListener('input', () => {
      draft.game = { id: '', name: box.value };
      clearTimeout(gameTimer);
      const q = box.value.trim();
      if (q.length < 2) { gameList = []; show(); return; }
      gameTimer = setTimeout(async () => { try { const r = await a.searchCategories(q); if (box.value.trim() === q) { gameList = r; show(); } } catch { /* typing the full name still works */ } }, 350);
    });
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); list.hidden = true; } });
    return el('div', { class: 'gameBox' }, el('label', {}, 'Category', box), list);
  }
  function twitchForm(a) {
    const count = el('small', { class: 'count' }, draft.title.length + '/140');
    const title = el('input', { type: 'text', value: draft.title, maxLength: 140, 'aria-label': 'Title' });
    title.addEventListener('input', () => { draft.title = title.value; count.textContent = title.value.length + '/140'; });
    const tags = el('input', { type: 'text', value: draft.tags, 'aria-label': 'Tags', placeholder: 'English, Chill, Story', spellcheck: false });
    tags.addEventListener('input', () => { draft.tags = tags.value; });
    const langs = Object.assign({}, LANGS, LANGS[draft.language] || !draft.language ? {} : { [draft.language]: draft.language });
    const lang = el('select', { 'aria-label': 'Language' }, ...Object.entries(langs).map(([v, t]) => el('option', { value: v, selected: v === draft.language }, t)));
    lang.addEventListener('change', () => { draft.language = lang.value; });
    const tick = (t, on, fn) => { const c = el('input', { type: 'checkbox', checked: on }); c.addEventListener('change', () => fn(c.checked)); return el('label', { class: 'check' }, c, t); };
    const kids = [el('div', { class: 'card' },
      el('label', {}, 'Title ', count, title),
      el('div', { class: 'row left' }, button('Go live notification', () => go('https://dashboard.twitch.tv/popout/u/' + login(a) + '/stream-manager/edit-stream-info')), el('small', { class: 'dim' }, 'Opens Twitch, which does not let apps change it')),
      categoryBox(a), el('label', {}, 'Tags, separated by commas (up to 10)', tags), el('label', {}, 'Language', lang)),
    el('h3', {}, 'Content labels'), el('div', { class: 'card' }, ...LABELS.map(([id, t]) => tick(t, draft.labels.includes(id), (on) => { draft.labels = draft.labels.filter((x) => x !== id).concat(on ? [id] : []); })),
      was.content_classification_labels.includes('MatureGame') ? el('p', { class: 'dim' }, 'Mature-rated game is set by Twitch from your category.') : '', tick('Branded content', draft.branded, (on) => { draft.branded = on; })),
    el('div', { class: 'row left' }, button('Save to Twitch', () => saveInfo(a), 'primary'), button('Undo my changes', refresh))];
    const presets = settings.infoPresets.map((p) => el('div', { class: 'themeRow' }, el('span', {}, p.name),
      button('Use', () => { Object.assign(draft, { title: p.title, tags: p.tags, language: p.language, labels: [...p.labels], branded: p.branded, game: { id: p.gameId, name: p.game, picked: p.game } }); renderPanel(); toast('Filled in. Press Save to Twitch.'); }),
      button('Delete', async () => { if (await ask('Delete the preset ' + p.name + '?', 'Delete')) { settings.infoPresets = settings.infoPresets.filter((x) => x !== p && x.name !== p.name); MCH.saveSettings(); renderPanel(); } })));
    kids.push(el('h3', {}, 'Presets'), el('div', { class: 'card' }, ...presets, el('div', { class: 'row left' }, button('Save these as a preset', async () => {
      const v = await form('Save as a preset', [{ key: 'n', label: 'Name, such as GTA Story', max: 40 }], 'Save');
      const n = v && v.n.trim();
      if (!n) return;
      settings.infoPresets = settings.infoPresets.filter((x) => x.name.toLowerCase() !== n.toLowerCase()).concat({ name: n, title: draft.title, tags: draft.tags, language: draft.language, labels: [...draft.labels], branded: draft.branded, game: draft.game.name, gameId: draft.game.id }).slice(-20);
      MCH.saveSettings();
      renderPanel();
    }))));
    return kids;
  }
  function page() {
    const c = current(), kids = [head('Stream Info', MCH.icon('pencil'))];
    if (!c) return [...kids, el('p', {}, 'Add an account first.'), button('Add account', () => MCH.accounts.add(), 'primary')];
    if (all().length > 1) kids.push(el('div', { class: 'tabs', role: 'group', 'aria-label': 'Account' }, ...all().map((x) => { const b = el('button', { type: 'button', class: x.id === c.id ? 'sel' : '', on: { click: () => { currentId = x.id; refresh(); } } }, logo(x.platform), label(x)); b.setAttribute('aria-pressed', String(x.id === c.id)); return b; })));
    const a = live(c);
    if (c.platform === 'twitch') {
      if (!a || a.stopped || !(a.user || a.demo)) kids.push(el('p', { class: 'warn' }, 'This account is not signed in.'), button('Open its settings', () => MCH.accounts.open(c.id)));
      else if (problem) kids.push(el('p', { class: 'warn' }, problem), button('Try again', refresh));
      else if (!draft) kids.push(el('p', { class: 'dim' }, 'Reading from Twitch…'));
      else if (!a.can('channel:manage:broadcast')) kids.push(el('p', { class: 'warn' }, 'Sign out of Twitch and in again once to change these.'), el('p', {}, was.title), el('p', { class: 'dim' }, was.game_name));
      else kids.push(...twitchForm(a));
      return kids;
    }
    const i = (a && a.info) || {}, [name, url] = EDIT[c.platform] || ['Open', ''];
    kids.push(el('div', { class: 'card' }, el('p', {}, el('b', {}, i.title || (a && a.viewers != null ? 'Live' : 'Not live right now'))), i.category ? el('p', { class: 'dim' }, i.category) : '', a && a.viewers != null ? el('p', {}, a.viewers.toLocaleString() + ' watching' + (i.likes ? ', ' + Number(i.likes).toLocaleString() + ' likes' : '')) : '',
      el('p', { class: 'dim' }, WHY[c.platform] || ''), url ? el('div', { class: 'row left' }, button('Edit in ' + name, () => go(url), 'primary')) : ''));
    return kids;
  }
  function open(id) { if (id) currentId = id; openPage(page, 'stream'); refresh(); }
  MCH.stream = { open };
})();

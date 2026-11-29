(function () {
  'use strict';
  // The Shop page: Channel Points rewards and Power-ups on your Twitch channel, plus your own store link.
  // Twitch lets an app change only rewards that app made, so the others are shown and link to Twitch.
  const { el, settings } = MCH;
  const { accounts, ask, toast, form, act, label, openPage, renderPanel, head } = MCH.app;
  const MANAGE = 'channel:manage:redemptions', BITS = 'bits:read';
  let currentId = null, data = null, load = 0;

  const twitch = () => accounts.filter((a) => a.platform === 'twitch' && (a.user || a.demo) && !a.stopped);
  const current = () => twitch().find((a) => a.id === currentId) || twitch()[0] || null;
  const login = (a) => encodeURIComponent(a.user ? a.user.login : a.name.toLowerCase());
  const go = (url) => window.open(url, '_blank', 'noopener');
  const button = (t, fn, cls) => el('button', { type: 'button', class: cls || '', on: { click: fn } }, t);
  const text = (key, name, max, value) => ({ key, label: name, max, value });

  async function refresh() {
    const a = current(), id = ++load;
    if (!a) return;
    const read = async (scope, fn) => {
      if (!a.can(scope)) return { problem: 'Sign out of Twitch and in again once to see these.' };
      try { return { list: await fn() }; } catch (e) { return { problem: e.status === 403 ? 'Not available for this channel.' : e.message }; }
    };
    const [rewards, powers] = await Promise.all([read(MANAGE, () => a.rewards()), read(BITS, () => a.powerUps())]);
    if (id !== load || current() !== a) return;
    data = { id: a.id, rewards, powers };
    renderPanel();
  }
  async function addReward(a) {
    const v = await form('New Channel Points reward', [text('t', 'Name', 45), text('c', 'Cost in points', 7, '500'), text('p', 'What it is (optional)', 200)], 'Add');
    if (!v) return;
    const cost = Number(v.c.trim());
    if (!v.t.trim() || !Number.isInteger(cost) || cost < 1) { toast('It needs a name and a whole number of points.'); return; }
    if (await act(() => a.addReward({ title: v.t.trim(), cost, prompt: v.p.trim(), is_enabled: true }), 'Reward added')) refresh();
  }
  function item(a, r, price, mine) {
    const state = !r.is_enabled ? 'Off' : r.is_paused ? 'Paused' : r.is_in_stock === false ? 'Sold out' : 'On';
    const dot = el('span', { class: 'swatch' });
    if (/^#[0-9a-f]{6}$/i.test(r.background_color || '')) dot.style.background = r.background_color;
    const kids = [dot, el('span', { class: 'shopName' }, el('b', {}, r.title), el('small', {}, price + ' · ' + state + (r.redemptions_redeemed_current_stream ? ' · ' + r.redemptions_redeemed_current_stream + ' this stream' : '')))];
    if (mine) {
      kids.push(button(r.is_enabled ? 'Turn off' : 'Turn on', async () => { if (await act(() => a.setReward(r.id, { is_enabled: !r.is_enabled }), r.title + ' is ' + (r.is_enabled ? 'off' : 'on'))) refresh(); }),
        button('Delete', async () => { if (await ask('Delete the reward ' + r.title + '? Twitch cannot bring it back.', 'Delete') && await act(() => a.dropReward(r.id), 'Reward deleted')) refresh(); }, 'danger'));
    }
    return el('div', { class: 'shopRow' }, ...kids);
  }
  function page() {
    const a = current(), kids = [head('Shop', MCH.icon('bag'))];
    const store = el('input', { type: 'text', value: settings.shopUrl, placeholder: 'https link to your store', maxLength: 300, spellcheck: false, 'aria-label': 'Store link' });
    store.addEventListener('change', () => {
      const v = store.value.trim();
      if (v && !/^https:\/\/[^\s"<>\\]+$/i.test(v)) { toast('The link must start with https://'); store.value = settings.shopUrl; return; }
      settings.shopUrl = v;
      MCH.saveSettings();
      renderPanel();
    });
    const mine = el('div', { class: 'card' }, el('label', {}, 'My store (merch or anything else)', store), settings.shopUrl ? el('div', { class: 'row left' }, button('Open my store', () => go(settings.shopUrl), 'primary'), button('Copy link', async () => toast(await MCH.copy(settings.shopUrl) ? 'Link copied' : 'Could not copy'))) : '');
    if (!a) return [...kids, el('p', {}, 'Sign in to Twitch to see your rewards and Power-ups.'), button('Add Twitch', () => MCH.accounts.add('twitch'), 'primary'), el('h3', {}, 'My store'), mine];
    if (twitch().length > 1) {
      kids.push(el('div', { class: 'tabs', role: 'group', 'aria-label': 'Twitch account' }, ...twitch().map((x) => {
        const b = button(label(x), () => { currentId = x.id; data = null; renderPanel(); refresh(); }, x === a ? 'sel' : '');
        b.setAttribute('aria-pressed', String(x === a));
        return b;
      })));
    }
    const d = data && data.id === a.id ? data : null;
    const part = (title, p, draw, extra) => {
      kids.push(el('h3', {}, title));
      if (!p) kids.push(el('p', { class: 'dim' }, 'Reading from Twitch…'));
      else if (p.problem) kids.push(el('p', { class: 'warn' }, p.problem));
      else if (!p.list.length) kids.push(el('p', { class: 'dim' }, 'None yet.'));
      else kids.push(...p.list.map(draw));
      kids.push(el('div', { class: 'row left' }, ...extra));
    };
    part('Channel Points rewards', d && d.rewards, (r) => item(a, r, r.cost.toLocaleString() + ' points', r.mine), [
      a.can(MANAGE) ? button('Add a reward', () => addReward(a), 'primary') : '', button('Edit on Twitch', () => go('https://dashboard.twitch.tv/u/' + login(a) + '/viewer-rewards/channel-points/rewards'))]);
    part('Power-ups', d && d.powers, (r) => item(a, r, r.bits.toLocaleString() + ' Bits', false), [button('Open your Twitch chat', () => go('https://www.twitch.tv/popout/' + login(a) + '/chat'))]);
    kids.push(el('p', { class: 'dim' }, 'Twitch lets this dock change only rewards added here. The rest are changed on Twitch. Viewers redeem them in Twitch chat.'), el('h3', {}, 'My store'), mine);
    return kids;
  }
  function open() { data = null; openPage(page); refresh(); }
  MCH.shop = { open };
})();

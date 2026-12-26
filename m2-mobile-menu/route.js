(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const road = window.M2Road;
  const slug = location.pathname.match(/\/go\/([a-z0-9-]{1,80})\/(?:index\.html)?$/)?.[1];
  const pinFormat = /^[A-Za-z0-9]{10}$/;
  const ios = /iPhone|iPod|iPad/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const apple = ios || /Macintosh/.test(navigator.userAgent);
  const canvas = byId('map');
  const input = byId('code');
  const links = [byId('google'), byId('google-app'), byId('apple')];
  const invalid = 'တည်နေရာကုဒ် မမှန်ပါ။ စာလုံးအကြီးအသေးပါ တူအောင် ကူးထည့်ပါ။';
  const mismatch = 'လင့်ခ်နဲ့ တည်နေရာကုဒ် မကိုက်ညီပါ။ တစ်စောင်တည်းက လင့်ခ်နဲ့ ကုဒ်ကို သုံးပါ။';
  let current = null;

  if (ios) {
    const google = byId('google');
    google.className = 'alternate';
    google.querySelector('span').textContent = 'Google Maps ဝဘ်မှာ ဖွင့်မယ်';
    google.querySelector('use').setAttribute('href', '#arrow');
  } else if (apple) {
    byId('apple').before(byId('google'));
  }

  // Copy the address by default. A numeric copy is an explicit navigation fallback.
  const copyAddress = byId('copy');
  const row = copyAddress.parentElement;
  const copyNumbers = copyAddress.cloneNode(true);
  copyNumbers.id = 'copy-numbers';
  copyNumbers.textContent = 'ဂဏန်းတွေ ကူးမယ်';
  const copyLabel = 'လိပ်စာနဲ့ လင့်ခ်ကို ကူးယူမယ်';
  copyAddress.setAttribute('aria-label', copyLabel);
  copyAddress.replaceChildren(copyAddress.querySelector('svg'), copyLabel);
  row.before(copyAddress);
  row.append(copyNumbers);
  const backup = document.createElement('details');
  backup.className = 'help';
  const summary = document.createElement('summary');
  summary.textContent = 'မြေပုံအတွက် တည်နေရာဂဏန်းများ';
  backup.append(summary, row);
  document.querySelector('#recipient nav').after(backup);
  document.querySelector('#recipient aside p').textContent =
    'မြေပုံ မပွင့်ရင် တည်နေရာဂဏန်းများကို ဖွင့်ပြီး ကူးယူပါ။ မြေပုံအက်ပ်မှာ ထည့်ရှာပါ။';
  const manual = document.createElement('textarea');
  manual.readOnly = true;
  manual.hidden = true;
  manual.rows = 4;
  manual.setAttribute('aria-label', copyLabel);
  byId('copy-status').after(manual);

  // Only accept an exact code or the corresponding lines in an M2 message.
  // A stripped URL fragment is OK. Conflicting pins must never be guessed.
  function readMessage(text) {
    const codes = new Set();
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (pinFormat.test(line)) {
        codes.add(line);
      } else if (/M2\s*PIN/i.test(line)) {
        const match = line.match(/^M2\s+PIN\s*·\s*([A-Za-z0-9]{10})$/i);
        if (!match) return {error: invalid};
        codes.add(match[1]);
      } else if (line.includes('harry6937.github.io/m2-mobile-menu/go/')) {
        const link = line.match(/^https:\/\/harry6937\.github\.io\/m2-mobile-menu\/go\/([a-z0-9-]{1,80})\/(?:\?[^#\s]*)?(?:#([A-Za-z0-9]{10}))?$/);
        if (!link || link[1] !== slug) return {error: mismatch};
        if (link[2]) codes.add(link[2]);
      }
    }
    if (codes.size !== 1) return {error: codes.size ? mismatch : invalid};
    return {code: [...codes][0]};
  }

  function clear() {
    current = null;
    backup.open = false;
    manual.value = '';
    manual.hidden = true;
    for (const link of links) {
      link.removeAttribute('href');
      link.hidden = true;
    }
    byId('recipient').hidden = true;
    byId('recovery').hidden = true;
    byId('unavailable').hidden = true;
    for (const id of ['code-status', 'copy-status', 'coord', 'address']) byId(id).textContent = '';
    input.value = '';
    input.removeAttribute('aria-invalid');
    canvas.width = 0;
  }

  function recover(message = '') {
    byId('recovery').hidden = false;
    byId('code-status').textContent = message;
    if (message) input.setAttribute('aria-invalid', 'true');
  }

  function draw() {
    if (!current) return;
    byId('preview').hidden = false;
    let drawn = false;
    try {
      drawn = road.draw(canvas, current.lat, current.lng);
    } catch {
      // Canvas can be unavailable even when the position is valid.
    }
    byId('preview').hidden = !drawn;
    byId('fallback').hidden = drawn;
  }

  function show(code) {
    if (!road || !slug) {
      byId('unavailable').hidden = false;
      return;
    }
    if (!code) return recover();
    const point = pinFormat.test(code) && road.decodePin(code);
    if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng) ||
        Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) return recover(invalid);
    const address = road.lookupPoint(point.lat, point.lng);
    if ((address?.slug || 'pin') !== slug) return recover(mismatch);

    current = point;
    input.value = '';
    input.removeAttribute('aria-invalid');
    byId('code-status').textContent = '';
    byId('recovery').hidden = true;
    byId('recipient').hidden = false;
    byId('address').textContent = address?.my || 'ပစ္စည်းပို့ရမယ့်နေရာ';
    byId('nearby').hidden = !address;
    byId('confirm').hidden = !address;
    const street = byId('street');
    street.hidden = !address || !street.textContent || address.my.includes(street.textContent);

    const coords = point.lat.toFixed(6) + ',' + point.lng.toFixed(6);
    byId('coord').textContent = coords;
    const dest = encodeURIComponent(coords);
    byId('google').href = 'https://www.google.com/maps/dir/?api=1&destination=' + dest;
    byId('google').hidden = false;
    if (apple) {
      byId('apple').href = 'https://maps.apple.com/?daddr=' + dest;
      byId('apple').hidden = false;
    }
    if (ios) {
      byId('google-app').href = 'comgooglemaps://?daddr=' + dest;
      byId('google-app').hidden = false;
    }
    draw();
  }

  function fromLink() {
    clear();
    show(location.hash.slice(1));
  }

  byId('code-form').addEventListener('submit', event => {
    event.preventDefault();
    const {code, error} = readMessage(input.value);
    if (error) return recover(error);
    show(code);
    if (current) byId('address').focus({preventScroll: true});
  });
  input.addEventListener('input', () => {
    byId('code-status').textContent = '';
    input.removeAttribute('aria-invalid');
  });
  async function copy(numbersOnly) {
    const point = current;
    if (!point) return;
    const status = byId('copy-status');
    const pack = road.messageFor(point.lat, point.lng);
    if (!pack) return;
    const text = numbersOnly ? byId('coord').textContent :
      [pack.addr?.my || 'ပစ္စည်းပို့ရန်နေရာ', 'M2 PIN · ' + pack.code, pack.url].join('\n');
    manual.hidden = true;
    manual.value = '';
    (numbersOnly ? backup : copyAddress).after(status);
    status.after(manual);
    try {
      await navigator.clipboard.writeText(text);
      if (point !== current) return;
      status.classList.remove('error');
      status.textContent = numbersOnly ? 'တည်နေရာဂဏန်းတွေကို ကူးယူပြီးပါပြီ။' : 'လိပ်စာနဲ့ လင့်ခ်ကို ကူးယူပြီးပါပြီ။';
    } catch {
      if (point !== current) return;
      status.classList.add('error');
      status.textContent = 'အောက်ကစာကို ဖိထားပြီး ကိုယ်တိုင် ကူးယူပါ။';
      manual.value = text;
      manual.hidden = false;
      manual.focus();
      manual.select();
    }
  }
  copyAddress.addEventListener('click', () => copy(false));
  copyNumbers.addEventListener('click', () => copy(true));
  window.addEventListener('hashchange', fromLink);
  window.addEventListener('resize', draw);
  fromLink();
})();

'use strict';

// No inputs are saved, included in the page URL or submitted to M2.
// Third-party tiles are fetched only after an explicit map request.
function parsePair(text) {
  const raw = String(text).replace(/[၀-၉]/g, ch => ch.charCodeAt(0) - 0x1040);
  const pair = raw.match(/^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,၊]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (!pair || Math.abs(+pair[1]) > 90 || Math.abs(+pair[2]) > 180) return null;
  return {lat: +pair[1], lng: +pair[2]};
}

function locationValue(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 2048) return null;
  let point = parsePair(raw);
  if (!point) {
    let u;
    if (!/^https:\/\//i.test(raw) || /[\x00-\x20\\]/.test(raw)) return null;
    try { u = new URL(raw); } catch { return null; }
    if (u.username || u.password || u.port) return null;
    const {hostname:host, pathname:path, searchParams:params} = u;
    if (host === 'maps.app.goo.gl' && /^\/[\w-]+\/?$/.test(path) ||
        host === 'goo.gl' && /^\/maps\/[\w-]+\/?$/.test(path)) {
      // A short link is opaque. Never resolve it or infer GPS from it.
      return {url: u.origin + u.pathname};
    }
    if (host === 'maps.apple.com' && ['/', '/place', '/place/'].includes(path)) {
      point = parsePair(params.get('coordinate') || params.get('ll') || params.get('q'));
    } else if (host === 'maps.google.com' && (path === '/' || /^\/maps(?:\/|$)/.test(path)) ||
        ['www.google.com','google.com'].includes(host) && /^\/maps(?:\/|$)/.test(path)) {
      point = parsePair(params.get('query') || params.get('q'));
      if (!point) {
        const pin = path.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)(?=!|\/|$)/);
        if (pin) point = parsePair(pin[1] + ',' + pin[2]);
      }
    } else if (['www.openstreetmap.org','openstreetmap.org'].includes(host) && path === '/') {
      point = parsePair(params.get('mlat') + ',' + params.get('mlon'));
    }
    if (!point) return null;
  }
  const coords = point.lat.toFixed(6) + ',' + point.lng.toFixed(6);
  return {point, coords, url:'https://www.google.com/maps/search/?api=1&query=' + coords};
}

function feeFor(areas, place) {
  const key = s => s.trim().normalize().replace(/\s+/g,' ').toLowerCase();
  if (!Array.isArray(areas) || !key(place)) return null;
  const found = areas.filter(x => typeof x?.area === 'string' && key(x.area) === key(place));
  if (found.length !== 1) return null;
  const n = found[0].mmk;
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function setupMenu(config) {
  const $ = id => document.getElementById(id);
  const shop = config.shop || {};
  const fees = Array.isArray(config.fees) ? config.fees : [];
  const directions = locationValue(shop.mapUrl);
  $('shop-address').textContent = typeof shop.address === 'string' && shop.address.trim() ||
    'ဆိုင်လိပ်စာကို Messenger မှာ ဆိုင်ကို မေးမြန်းနိုင်ပါတယ်။';
  if (directions) {
    $('directions').href = directions.url;
    $('directions').hidden = $('branch-note').hidden = false;
  }
  for (const item of fees) {
    if (typeof item?.area !== 'string' || feeFor(fees, item.area) === null) continue;
    const option = document.createElement('option');
    option.value = item.area;
    $('areas').append(option);
  }

  let active, gpsRun = 0, draftRevision = 0, map = null, selected = null;
  const tabs = ['location','shop','fee','order'];
  function status(id, message='', error=false) {
    $(id).classList.toggle('error', error);
    $(id).textContent = message;
  }
  function draft(text='',pin=false) {
    $('share-address').hidden=!pin;
    if(!pin){$('extra').value='';status('detail-error');}
    $('message').hidden=$('copy-text').hidden=!text;
    ++draftRevision;
    $('message').value = text;
    $('send').hidden = !text && !pin;
    $('message').style.height = 'auto';
    if (text) $('message').style.height = ($('message').scrollHeight+2)+'px';
    $('share').hidden = !text || typeof navigator.share !== 'function';
    $('steps').hidden = !text;
    status('copy-status');
  }
  function showTab() {
    const route = location.hash.slice(1) || new URLSearchParams(location.search).get('page');
    active = tabs.includes(route) ? route : 'location';
    for (const tab of tabs) $(tab).hidden = tab !== active;
    for (const a of document.querySelectorAll('nav a')) {
      if (a.hash === '#' + active) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    document.title = $(active).querySelector('h1').textContent + ' · M2 Mobile';
    stopGps();
    hideMap();
    selected = null;
    for (const id of ['point','area','order-id']) $(id).value = '';
    for (const id of ['geo-status','point-status','map-status','fee-result','order-status']) status(id);
    if (active === 'shop') draft('မင်္ဂလာပါ။ ဆိုင်လိပ်စာနဲ့ မြေပုံလင့်ခ်လေး ပို့ပေးပါလား။');
    else draft();
    window.scrollTo(0,0);
  }
  window.addEventListener('hashchange',showTab);
  window.addEventListener('pagehide',() => { stopGps(); hideMap(); });

  function stopGps() {
    ++gpsRun;
    $('locate').disabled = false;
    status('geo-status');
  }
  function hideMap() {
    map?.close();
    map = null;
    $('map-wrap').hidden = true;
    $('map-show').setAttribute('aria-expanded','false');
    $('map-show').querySelector('span').textContent = 'မြေပုံပေါ်မှာ ရွေးမယ်';
  }
  function refreshDelivery(){
    if(active!=='location'||!selected?.point)return;
    const {lat,lng}=selected.point;
    const m=window.M2Road?.messageFor(lat,lng,$('extra').value);
    $('road-name').textContent=m?.addr?.my||'မြို့နဲ့ လမ်းအမည်ကို ကိုယ်တိုင် ဖြည့်နိုင်ပါတယ်။';
    $('road-en').textContent=m?.addr?.en||'';
    if(!m){
      draft('',true);
      status('detail-error',window.M2Road?'လင့်ခ်မပါဘဲ လိပ်စာကိုသာ ထည့်ပေးပါ။':'စာမျက်နှာကို ပြန်ဖွင့်ပေးပါ။',true);
      return;
    }
    status('detail-error');
    draft(m.text,true);
  }
  $('extra').oninput=refreshDelivery;
  function choose(value,source='',accuracy) {
    stopGps();
    selected = locationValue(value);
    if (source !== 'map') hideMap();
    if (!selected) {
      draft();
      return status('point-status','မြေပုံလင့်ခ် သို့မဟုတ် တည်နေရာ ဂဏန်းနှစ်ခုကို ကော်မာခြားပြီး ထည့်ပါ။',true);
    }
    $('point').value = selected.coords || selected.url;
    let info = 'ရွေးထားတဲ့နေရာကို စစ်ပြီး အောက်ကစာကို ပို့ပါ။';
    if (Number.isFinite(accuracy) && accuracy > 0)
      info = 'တည်နေရာက ' + Math.ceil(accuracy).toLocaleString('my') + ' မီတာခန့် ကွာနိုင်ပါတယ်။ မြေပုံမှာ စစ်ဆေးနိုင်ပါတယ်။';
    status('point-status',info);
    $('extra').value='';
    if(selected.point)refreshDelivery();
    else draft('ပို့ရန်နေရာ - ' + selected.url + '\nဒီနေရာကို ပစ္စည်း ပို့ပေးပါ။');
    if (source !== 'map') $('send').scrollIntoView({block:'nearest'});
  }
  $('point').oninput = () => {
    stopGps();
    hideMap();
    selected = null;
    status('point-status');
    draft();
  };
  $('point').onkeydown = e => { if (e.key === 'Enter') choose(e.target.value); };
  $('use-point').onclick = () => choose($('point').value);
  $('locate').onclick = () => {
    stopGps();
    hideMap();
    selected = null;
    $('point').value = '';
    status('point-status');
    draft();
    const run = gpsRun;
    const failed = () => {
      if (run !== gpsRun) return;
      stopGps();
      status('geo-status','တည်နေရာ မရပါ။ မြေပုံမှာ ရွေးပါ သို့မဟုတ် Google Maps မှာ နေရာကို ဖိထားပြီး မျှဝေမယ့် လင့်ခ်ကို ကူးထည့်ပါ။',true);
    };
    if (!navigator.geolocation || !window.isSecureContext) return failed();
    $('locate').disabled = true;
    status('geo-status','တည်နေရာ ရှာနေပါတယ်…');
    try {
      navigator.geolocation.getCurrentPosition(({coords}) => {
        if (run === gpsRun) choose(coords.latitude + ',' + coords.longitude,'gps',coords.accuracy);
      }, failed, {enableHighAccuracy:true,maximumAge:0,timeout:15000});
    } catch { failed(); }
  };
  $('map-show').onclick = () => {
    if (map) return hideMap();
    stopGps();
    $('map-wrap').hidden = false;
    $('map-show').setAttribute('aria-expanded','true');
    $('map-show').querySelector('span').textContent = 'မြေပုံကို ပိတ်မယ်';
    status('map-status');
    map = renderMap($,selected?.point,point => choose(point,'map'),
      () => status('map-status','မြေပုံ အပြည့် မပေါ်ပါ။ နေရာအသစ် မရွေးဘဲ မြေပုံလင့်ခ်ကို ကူးထည့်ပါ။',true));
    $('map-wrap').scrollIntoView({block:'nearest'});
  };

  $('area').oninput = () => {
    const area = $('area').value.trim();
    const fee = feeFor(fees,area);
    if (!area) {status('fee-result'); return draft();}
    if (/[\u0000-\u001f\u202a-\u202e\u2066-\u2069<>]|https?:/i.test(area)) {
      status('fee-result','မြို့ သို့မဟုတ် မြို့နယ်အမည်ကိုသာ ထည့်ပါ။',true);
      return draft();
    }
    status('fee-result',fee === null ? 'ပို့ခကို ဆိုင်က စစ်ဆေးပေးဖို့ အောက်ကစာကို ပို့ပါ။' :
      'ပို့ခ ' + fee.toLocaleString('my') + ' ကျပ်။ မမှာမီ ဆိုင်နဲ့ ထပ်မံ အတည်ပြုပေးပါ။');
    draft('ပို့ခ စုံစမ်းရန် - ' + area + '\nဒီနေရာကို ပို့ရင် ပို့ခ ဘယ်လောက်ကျမလဲ။');
  };
  $('order-id').oninput = () => {
    const order = $('order-id').value.trim();
    if (!order) {status('order-status'); return draft();}
    if (!/^[#]?[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}._/-]*$/u.test(order)) {
      status('order-status','အော်ဒါနံပါတ်ကိုသာ ထည့်ပါ။',true);
      return draft();
    }
    status('order-status');
    draft('အော်ဒါ စုံစမ်းရန် - ' + order + '\nဒီအော်ဒါရဲ့ အခြေအနေကို သိချင်ပါတယ်။');
  };
  $('copy-text').onclick = async () => {
    const revision = draftRevision;
    const message = $('message').value;
    if (!message) return;
    $('steps').hidden = false;
    try {
      await navigator.clipboard.writeText(message);
      if (revision === draftRevision) status('copy-status','စာကူးပြီးပါပြီ။ Messenger မှာ ထည့်ပို့ပေးပါ။');
    } catch {
      if (revision !== draftRevision) return;
      $('message').focus();
      $('message').select();
      $('message').setSelectionRange(0,message.length);
      status('copy-status','အပေါ်ကစာကို ဖိထားပြီး ကိုယ်တိုင် ကူးယူပါ။',true);
    }
  };
  $('share-text').onclick = async () => {
    const revision = draftRevision;
    const text = $('message').value;
    if (!text || typeof navigator.share !== 'function') return;
    try {
      await navigator.share({text});
      if (revision !== draftRevision) return;
      $('steps').hidden = true;
      status('copy-status','M2 Mobile ကို ပို့ပြီးမပြီး Messenger မှာ ပြန်စစ်ပါ။');
    } catch {
      if (revision !== draftRevision) return;
      $('steps').hidden = false;
      status('copy-status','မမျှဝေရသေးပါ။ စာကို ကူးယူပြီး Messenger မှာ ပို့နိုင်ပါတယ်။',true);
    }
  };
  showTab();
}

// Web Mercator, one visible viewport at a time. No tile fetching on pointermove.
function renderMap($,initial,select,failed) {
  const view = $('map'), tiles = $('tiles'), marker = $('marker');
  const plus = $('zoom-in'), minus = $('zoom-out');
  const controller = new AbortController();
  const on = (el,event,fn) => el.addEventListener(event,fn,{signal:controller.signal});
  const bound = (n,a,b) => Math.min(b, Math.max(a,n));
  let pin = initial, zoom = pin ? 17 : 5, center = pin || {lat:21,lng:96};
  let gesture, revision = 0;
  const world = () => 256 * 2**zoom;
  function pixel({lat,lng}) {
    const radians = bound(lat,-85.05112878,85.05112878)*Math.PI/180;
    return {
      x:(lng+180)/360*world(),
      y:(1-Math.asinh(Math.tan(radians))/Math.PI)/2*world()
    };
  }
  function geo(x,y) {
    return {
      lng:bound(x/world()*360-180,-180,180),
      lat:Math.atan(Math.sinh(Math.PI*(1-2*bound(y,0,world())/world())))*180/Math.PI
    };
  }
  const offset = () => ({
    x:pixel(center).x-view.clientWidth/2,
    y:pixel(center).y-view.clientHeight/2
  });
  function positionPin() {
    marker.hidden = !pin || Math.abs(pin.lat)>85.05112878;
    if (!marker.hidden) {
      marker.style.left = (pixel(pin).x-offset().x)+'px';
      marker.style.top = (pixel(pin).y-offset().y)+'px';
    }
  }
  function paint() {
    const id = ++revision;
    const origin = offset(), edge = 2**zoom;
    tiles.replaceChildren();
    tiles.style.transform = '';
    $('map-status').classList.remove('error');
    $('map-status').textContent = zoom<14 ? 'နေရာအတိအကျ ရွေးဖို့ မြေပုံကို နှိပ်ပြီး ချဲ့ပါ။' : '';
    plus.disabled = zoom>=19;
    minus.disabled = zoom<=3;
    for (let x=Math.max(0,Math.floor(origin.x/256)); x<edge && x*256<origin.x+view.clientWidth; x++) {
      for (let y=Math.max(0,Math.floor(origin.y/256)); y<edge && y*256<origin.y+view.clientHeight; y++) {
        const image = document.createElement('img');
        image.alt = '';
        image.style.left = (256*x-origin.x)+'px';
        image.style.top = (256*y-origin.y)+'px';
        image.onerror = () => {if (id === revision) failed();};
        image.referrerPolicy = 'origin';
        image.src = 'https://tile.openstreetmap.org/'+zoom+'/'+x+'/'+y+'.png';
        tiles.append(image);
      }
    }
    positionPin();
  }
  function changeZoom(delta) {
    zoom = bound(zoom+delta,3,19);
    paint();
  }
  function pick(x,y) {
    const tile = [...tiles.children].find(img => {
      const i = x-parseFloat(img.style.left), j = y-parseFloat(img.style.top);
      return i>=0 && i<256 && j>=0 && j<256 && img.complete && img.naturalWidth>0;
    });
    if (!tile) return failed();
    const candidate = geo(offset().x+x,offset().y+y);
    if (zoom<14) {
      center = candidate;
      return changeZoom(3);
    }
    pin = candidate;
    positionPin();
    select(pin.lat.toFixed(6)+','+pin.lng.toFixed(6));
  }
  function pan(dx,dy) {
    center = geo(pixel(center).x+dx,pixel(center).y+dy);
    paint();
  }
  on(plus,'click',() => changeZoom(1));
  on(minus,'click',() => changeZoom(-1));
  on(view,'pointerdown',e => {
    if (e.button !== 0 || !e.isPrimary || gesture) return;
    gesture = {x:e.clientX, y:e.clientY, id:e.pointerId};
    view.setPointerCapture(e.pointerId);
  });
  on(view,'pointermove',e => {
    if (e.pointerId !== gesture?.id) return;
    const dx=e.clientX-gesture.x, dy=e.clientY-gesture.y;
    if (Math.hypot(dx,dy)<6 && !gesture.moved) return;
    gesture.moved=true;
    marker.hidden=true;
    tiles.style.transform = 'translate('+dx+'px,'+dy+'px)';
  });
  on(view,'pointerup',e => {
    if (e.pointerId !== gesture?.id) return;
    const previous = gesture;
    gesture=null;
    if (previous.moved) pan(previous.x-e.clientX,previous.y-e.clientY);
    else {
      const bounds=view.getBoundingClientRect();
      pick(e.clientX-bounds.left,e.clientY-bounds.top);
    }
  });
  on(view,'lostpointercapture',e => {
    if (gesture?.id === e.pointerId) {
      gesture = null;
      tiles.style.transform = '';
      positionPin();
    }
  });
  on(view,'keydown',e => {
    const keys = {
      ArrowLeft:()=>pan(-50,0), ArrowRight:()=>pan(50,0), ArrowUp:()=>pan(0,-50), ArrowDown:()=>pan(0,50),
      '+':()=>changeZoom(1), '-':()=>changeZoom(-1), Enter:()=>pick(view.clientWidth/2,view.clientHeight/2)
    };
    if (Object.hasOwn(keys,e.key)) {e.preventDefault();keys[e.key]();}
  });
  on(window,'resize',paint);
  paint();
  return {close() {++revision;controller.abort();tiles.replaceChildren();marker.hidden=true;}};
}

setupMenu(window.M2_MENU_CONFIG || {});

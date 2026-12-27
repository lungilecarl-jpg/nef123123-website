// Registration always begins with an explicit reader action. No push service
// is contacted before opt-in unless a previous subscription already exists.
const service = 'https://nef123123-news-alerts.docilebasin512.chatgpt.site';
const toggle = document.getElementById('newsAlerts');
const panel = document.getElementById('newsAlertPanel');
const enable = document.getElementById('alertEnable');
const disable = document.getElementById('alertDisable');
const status = document.getElementById('newsAlertStatus');
const label = toggle?.querySelector('span');

async function api(path, body) {
  const request = body ? {method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body)} : {};
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),12000);
  try {
    const res = await fetch(service+path,{...request, signal:controller.signal, credentials:'omit',
      cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'});
    if (!res.ok) throw Error('Alert service unavailable');
    return await res.json();
  } finally { clearTimeout(timer); }
}

let subscription, busy = false;
function render(message, on=false) {
  status.textContent = message;
  label.textContent = on ? 'Alerts on' : 'News alerts';
  enable.hidden = on || !supported || Notification.permission==='denied';
  disable.hidden = !subscription;
}
const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
const needsInstall = ios && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
const supported = !needsInstall && isSecureContext && 'serviceWorker' in navigator &&
  'Notification' in window && 'PushManager' in window;
const denied = 'Notifications are blocked. Allow them for NEF123123 in your browser settings, then try again.';

async function run(action) {
  if (busy) return;
  busy = enable.disabled = disable.disabled = true;
  try {
    await action();
  } catch {
    render(supported && Notification.permission==='denied' ? denied :
      'We couldn’t confirm alerts on this device. Check your connection and try again.');
  } finally {
    busy = enable.disabled = disable.disabled = false;
  }
}

async function check() {
  if (needsInstall) return render('On iPhone or iPad, open this page in Safari, choose Share and Add to Home Screen, then open NEF123123 from there and turn on alerts.');
  if (!supported) return render('This browser cannot receive push alerts. Open NEF123123 in a browser that supports notifications.');
  const registration = await navigator.serviceWorker.getRegistration('/');
  subscription = await registration?.pushManager?.getSubscription();
  if (Notification.permission==='denied') return render(denied);
  if (!subscription) return render('');
  const result = await api('/status',subscription);
  render(result.active ? 'Alerts are on for this device.' : 'Turn on alerts to verify this device.',result.active);
}
async function optIn() {
  // Keep the permission request inside the click gesture, including on iOS.
  const permission = await Notification.requestPermission();
  if (permission!=='granted') return render(permission==='denied' ? denied : 'Alerts were not enabled.');
  status.textContent = 'Connecting this device…';
  const {key} = await api('/key');
  const bytes = Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  if (bytes.length!==65) throw Error('Push setup incomplete');
  await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
  const reg = await Promise.race([navigator.serviceWorker.ready,
    new Promise((_,reject)=>setTimeout(()=>reject(Error('Registration timed out')),15000))]);
  subscription = await reg.pushManager.getSubscription() ||
    await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
  let result = await api('/enable',subscription);
  if (!result.active) status.textContent = 'Waiting for your test notification…';
  for (let i=0; i<6 && !result.active; i++) {
    await new Promise(resolve=>setTimeout(resolve,2000));
    result = await api('/status',subscription);
  }
  render(result.active ? 'Alerts are on for this device.' :
    'Still waiting for the test notification. Reopen News alerts to check the result.', result.active);
}
async function optOut() {
  status.textContent = 'Turning off alerts…';
  let removed=false;
  try { removed = (await api('/disable',subscription)).active===false; } catch {}
  // Stop browser delivery even during an outage.
  const stopped = await subscription.unsubscribe().catch(()=>false);
  if (stopped) subscription=null;
  if (removed) return render('Alerts are off for this device.');
  render(stopped ? 'Device alerts stopped. Server removal is pending until your browser reports expiry.' :
    'Couldn’t stop alerts. Try again or revoke notification permission in your browser.');
}
function expand(open) {
  panel.hidden=!open;
  toggle.setAttribute('aria-expanded',String(open));
  if(open) run(check);
}
if(toggle && panel) {
  toggle.addEventListener('click',()=>expand(panel.hidden));
  enable.addEventListener('click',()=>run(optIn));
  disable.addEventListener('click',()=>run(optOut));
  if (location.hash==='#newsAlerts') expand(true);
  else if (supported && Notification.permission==='granted') run(check);
  window.addEventListener('hashchange',()=>{if(location.hash==='#newsAlerts') expand(true);});
}

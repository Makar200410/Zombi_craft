// Only the published web game collects opt-in usage statistics.
const counter = Number(import.meta.env.VITE_METRIKA_ID);
const onSite = location.origin === 'https://makar200410.github.io' && location.pathname.startsWith('/Zombi_craft/');
const eligible = Number.isSafeInteger(counter) && counter > 0 && onSite &&
  !navigator.webdriver && navigator.doNotTrack !== '1' && !navigator.globalPrivacyControl;
const key = 'zc-analytics-consent';
let enabled = false;

function preference() {
  try { return localStorage.getItem(key); } catch { return null; }
}

function start() {
  if (enabled) return;
  enabled = true;
  const ym = window.ym ||= function () { (ym.a ||= []).push(arguments); };
  ym.l = Date.now();
  ym(counter, 'init', { defer: true, clickmap: false, trackLinks: false, webvisor: false });
  const page = new URL(location.origin + location.pathname);
  const query = new URLSearchParams(location.search);
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) {
    const value = query.get(key);
    if (value && /^[a-z0-9_-]{1,50}$/i.test(value)) page.searchParams.set(key, value);
  }
  ym(counter, 'hit', page.href, { referer: document.referrer.split(/[?#]/)[0] });
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://mc.yandex.ru/metrika/tag.js';
  document.head.append(script);
}

export function goal(name) {
  if (enabled) window.ym(counter, 'reachGoal', name);
}

if (eligible) {
  const setting = document.querySelector('[data-analytics-settings]');
  const banner = document.querySelector('[data-analytics-consent]');
  if (setting && banner) {
    setting.hidden = false;
    banner.hidden = !!preference();
    setting.addEventListener('click', () => { banner.hidden = false; });
    for (const button of banner.querySelectorAll('[data-allow]')) {
      button.addEventListener('click', () => {
        const allowed = button.dataset.allow === 'yes';
        try { localStorage.setItem(key, allowed ? 'yes' : 'no'); } catch { /* Session choice still applies. */ }
        banner.hidden = true;
        if (allowed) start();
        else if (enabled) { enabled = false; window.ym(counter, 'destruct'); }
      });
    }
  }
  if (preference() === 'yes') start();
  document.addEventListener('click', (event) => {
    const name = event.target.closest?.('a[data-goal]')?.dataset.goal;
    if (name) goal(name);
  });
}

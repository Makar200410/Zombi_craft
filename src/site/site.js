import './analytics.js';
const gallery = [...document.querySelectorAll('.gallery a')];
const hero = document.querySelector('.hero-photo');
const count = document.querySelector('#current-shot');
const progress = document.querySelector('.hero-progress span');
document.querySelector('#total-shots').textContent = String(gallery.length).padStart(2, '0');
progress.style.width = (100 / gallery.length) + '%';
const dialog = document.querySelector('dialog');
const dialogImage = dialog.querySelector('img');
const dialogCaption = dialog.querySelector('.dialog-toolbar span');
let heroIndex = 0;
let dialogIndex = 0;

function wrap(index) {
  return (index + gallery.length) % gallery.length;
}

function showHero(index) {
  heroIndex = wrap(index);
  const link = gallery[heroIndex];
  hero.src = link.href;
  hero.alt = link.querySelector('img').alt;
  count.textContent = String(heroIndex + 1).padStart(2, '0');
  progress.style.transform = 'translateX(' + heroIndex * 100 + '%)';
}

function showInDialog(index) {
  dialogIndex = wrap(index);
  const link = gallery[dialogIndex];
  const label = link.querySelector('img').alt;
  dialogImage.src = link.href;
  dialogImage.alt = label;
  dialogCaption.textContent = label + ' · ' + (dialogIndex + 1) + ' / ' + gallery.length;
}

for (const control of document.querySelectorAll('[data-next], [data-prev]')) {
  control.addEventListener('click', () => {
    const step = control.hasAttribute('data-next') ? 1 : -1;
    if (dialog.open) showInDialog(dialogIndex + step);
    else showHero(heroIndex + step);
  });
}

gallery.forEach((link, index) => {
  link.querySelector('span').insertAdjacentHTML('beforeend', '<svg aria-hidden="true" class="ic"><use href="#zoom"/></svg>');
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    showInDialog(index);
    dialog.showModal();
  });
});
dialog.querySelector('.close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
});
dialog.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft') showInDialog(dialogIndex - 1);
  if (event.key === 'ArrowRight') showInDialog(dialogIndex + 1);
});

const mobileNav = document.querySelector('#mobile-nav');
const toggle = document.querySelector('.menu-toggle');
function setMenu(open) {
  mobileNav.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
}
toggle.addEventListener('click', () => setMenu(mobileNav.hidden));
mobileNav.addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !mobileNav.hidden) {
    setMenu(false);
    toggle.focus();
  }
});

document.querySelector('#invite-friends').addEventListener('click', async () => {
  const url = new URL('https://makar200410.github.io/Zombi_craft/?utm_source=player&utm_medium=share');
  url.hash = 'coop';
  const status = document.querySelector('#invite-status');
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Zombi Craft', text: 'Строим деревню вместе или поведёшь нежить на штурм?', url: url.href });
    } else {
      await navigator.clipboard.writeText(url.href);
      status.textContent = 'Ссылка для друзей скопирована.';
    }
  } catch (error) {
    if (error.name !== 'AbortError') status.textContent = url.href;
  }
});

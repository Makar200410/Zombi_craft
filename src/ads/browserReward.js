// A first-party house ad for the Android edition. The VK mobile placements
// are native SDK slots and must not receive impressions from this player.
export function playBrowserReward(onResult) {
  const dialog = document.createElement('dialog');
  dialog.className = 'zc-promo';
  dialog.setAttribute('aria-label','Реклама Zombi Craft для Android');
  dialog.innerHTML = `
    <header><span>Реклама · Zombi Craft для Android</span><button type="button" aria-label="Закрыть без награды">Закрыть</button></header>
    <div class="zc-promo-stage">
      <video playsinline muted disablepictureinpicture disableremoteplayback></video>
      <strong></strong><button type="button" hidden>Продолжить просмотр</button>
    </div>
    <progress max="12" value="0"></progress>
    <footer><a href="https://github.com/Makar200410/Zombi_craft/releases/tag/apk-latest" target="_blank" rel="noopener noreferrer">Скачать APK ↗</a><span></span></footer>`;
  const movie = dialog.querySelector('video'), resume = dialog.querySelector('.zc-promo-stage button');
  const title = dialog.querySelector('strong'), time = dialog.querySelector('footer span');
  const progress = dialog.querySelector('progress');
  const messages = ['Постройте свою деревню', 'Исследуйте мир с друзьями', 'Защитите ратушу от нежити'];
  let closed = false, watchdog;
  function finish(phase, earned = false) {
    if (closed) return;
    closed = true;
    clearTimeout(watchdog);
    document.removeEventListener('visibilitychange', visibility);
    movie.pause();
    movie.removeAttribute('src');
    movie.load();
    if (dialog.open) dialog.close();
    dialog.remove();
    onResult({ phase, earned });
  }
  const cancel = () => finish('dismissed');
  const fail = () => finish('failed');
  const play = () => {
    if (closed || document.hidden) return;
    clearTimeout(watchdog);
    watchdog = setTimeout(fail, 15000);
    movie.play().catch(e => {
      if (closed || e.name === 'AbortError') return;
      if (e.name !== 'NotAllowedError') return fail();
      clearTimeout(watchdog);
      resume.hidden = false;
    });
  };
  const visibility = () => {
    if (document.hidden) { movie.pause(); clearTimeout(watchdog); }
    else play();
  };
  const update = () => {
    const length = Number.isFinite(movie.duration) ? movie.duration : 12;
    progress.max = length;
    progress.value = movie.currentTime;
    title.textContent = messages[Math.min(2, Math.floor(movie.currentTime / 4))];
    time.textContent = 'До награды · ' + Math.ceil(length - movie.currentTime) + ' с';
  };
  dialog.querySelector('header button').onclick = cancel;
  dialog.oncancel = e => { e.preventDefault(); cancel(); };
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onpointerdown = dialog.onpointerup = dialog.onwheel = e => e.stopPropagation();
  resume.onclick = play;
  movie.oncontextmenu = e => e.preventDefault();
  movie.onplaying = () => { clearTimeout(watchdog); resume.hidden = true; };
  movie.onpause = () => { if (!closed && !movie.ended) resume.hidden = false; };
  movie.onwaiting = () => { if (!document.hidden) { clearTimeout(watchdog); watchdog = setTimeout(fail, 15000); } };
  movie.ontimeupdate = update;
  movie.onerror = fail;
  movie.onended = () => {
    const played = movie.played;
    const complete = !document.hidden && played.length === 1 && played.start(0) < .15 && played.end(0) >= movie.duration - .15;
    finish('dismissed', complete);
  };
  try {
    document.body.append(dialog);
    dialog.showModal();
    document.addEventListener('visibilitychange', visibility);
    movie.muted = true;
    movie.src = import.meta.env.BASE_URL + 'site/android-promo.mp4';
    update();
    play();
  } catch { fail(); }
}

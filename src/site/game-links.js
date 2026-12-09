// Installed games and published game links still open the original root URL.
const gameParams = new URLSearchParams(location.search);
const installedGame = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
if (installedGame || ['seed', 'debug', 'autostart'].some(key => gameParams.has(key))) {
  location.replace('./play.html' + location.search + location.hash);
}

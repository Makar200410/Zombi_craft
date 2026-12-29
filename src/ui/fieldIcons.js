// Small interface symbols. The items themselves use the game's pixel sprites.
const shapes = {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  close: 'M6 6l12 12M6 18L18 6',
  up: 'M5 15l7-7 7 7',
  down: 'M5 9l7 7 7-7',
  check: 'M4 12l5 5L20 6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
  next: 'M4 12h15M13 5l7 7-7 7',
  back: 'M20 12H5M11 5l-7 7 7 7',
  skip: 'M5 5l10 7-10 7zM19 5v14',
  slots: 'M3 5h7v6H3zM14 5h7v6h-7zM3 15h7v5H3zM14 15h7v5h-7z',
};
export function mark(key) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('class','zc-mark');
  svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',shapes[key]);
  svg.append(path);
  return svg;
}

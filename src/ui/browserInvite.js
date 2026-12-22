import { h } from './dom.js';
import { browserPeer } from '../net/browserPeer.js';

export function browserInvite(menu, relay, join) {
  const host = !!relay;
  const input = h('textarea.zc-input', { rows: 2, placeholder: host ? 'Ответ друга' : 'Приглашение хозяина' });
  const output = h('textarea.zc-input', { rows: 2, readOnly: true, 'aria-label': host ? 'Приглашение' : 'Ответ' });
  for (const field of [input, output]) {
    field.onkeydown = e => e.stopPropagation();
    field.spellcheck = false;
  }
  const status = h('div.zc-note', { role: 'status' });
  const copy = menu.btn('Скопировать код', async () => {
    output.select();
    try { await navigator.clipboard.writeText(output.value); status.textContent = 'Код скопирован'; }
    catch { status.textContent = 'Скопируйте выделенный текст вручную.'; }
  }, 'small');
  const codes = h('div', output, copy);
  codes.hidden = true;
  let peer = relay?.pendingPeer;
  if (peer?.readyState === 0 && peer.invitation) {
    output.value = peer.invitation;
    codes.hidden = false;
    status.textContent = 'Вставьте ответ друга ниже.';
  }
  const create = menu.btn(host ? 'Создать приглашение' : 'Получить ответ', async () => {
    let created = false;
    create.disabled = true;
    codes.hidden = true;
    status.textContent = 'Создаём код…';
    try {
      peer = host ? relay.invite() : browserPeer();
      created = true;
      if (!host) {
        menu.pendingPeer?.close();
        menu.pendingPeer = peer;
      }
      const current = peer;
      const closed = peer.onclose;
      peer.onclose = () => {
        closed?.();
        if (current === peer) status.textContent = 'Связь закрыта. Создайте новые коды.';
      };
      peer.onopen = () => {
        if (host && relay.pendingPeer === current) relay.pendingPeer = null;
        status.textContent = host
          ? 'Друг подключён. Можно создать приглашение для следующего игрока.'
          : 'Соединение установлено';
        if (!host && menu.pendingPeer === current && input.isConnected) join(current);
      };
      output.value = await peer.code(host ? undefined : input.value);
      if (host) peer.invitation = output.value;
      codes.hidden = false;
      status.textContent = host ? 'Отправьте код другу и вставьте его ответ ниже.' : 'Верните этот код хозяину и дождитесь подключения.';
    } catch (error) {
      if (created && peer?.readyState === 0) peer.close();
      status.textContent = error.message;
    } finally { create.disabled = false; }
  }, 'small');
  const accept = menu.btn('Принять ответ', async () => {
    if (!peer || peer.readyState !== 0) {
      status.textContent = peer?.readyState === 1 ? 'Друг уже подключён.' : 'Сначала создайте приглашение.';
      return;
    }
    status.textContent = 'Соединяемся…';
    try { await peer.accept(input.value); }
    catch { status.textContent = 'Проверьте ответ для этого приглашения.'; }
  }, 'small');
  return h('div.zc-net-box',
    h('b', 'Два браузера в одной сети Wi-Fi'),
    h('div.zc-note', 'Обменяйтесь кодами в личном чате. Они содержат сетевые адреса. Держите обе вкладки открытыми.'),
    ...(host ? [create, codes, status, input, accept] : [input, create, status, codes]));
}

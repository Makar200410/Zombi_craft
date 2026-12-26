import { h } from './dom.js';
import { browserInviteLink, browserInviteShare, browserPeer } from '../net/browserPeer.js';

export function browserInvite(menu, relay, join, initialOffer = '') {
  const host = !!relay;
  const linkedGuest = !host && !!initialOffer;
  let inviteRole = 'hero';
  const input = h('textarea.zc-input', { rows: 2, placeholder: host ? 'Ответ друга' : 'Приглашение хозяина', value: host ? '' : initialOffer });
  const output = h('textarea.zc-input', { rows: 2, readOnly: true, 'aria-label': host ? 'Приглашение' : 'Ответ' });
  for (const field of [input, output]) {
    field.onkeydown = e => e.stopPropagation();
    field.spellcheck = false;
  }
  const status = h('div.zc-note', { role: 'status' });
  const copy = menu.btn(host ? 'Скопировать приглашение' : 'Скопировать ответ', async () => {
    output.select();
    try { await navigator.clipboard.writeText(output.value); status.textContent = 'Код скопирован'; }
    catch { status.textContent = 'Скопируйте выделенный текст вручную.'; }
  }, 'small');
  const copyLink = host ? menu.btn('Скопировать ссылку для друга', async () => {
    try {
      await navigator.clipboard.writeText(browserInviteLink(output.value, location.href, inviteRole));
      status.textContent = inviteRole === 'rival'
        ? 'Ссылка скопирована. Друг выберет свободную деревню.'
        : 'Ссылка скопирована. Друг присоединится к вашей деревне.';
    } catch { status.textContent = 'Не удалось скопировать ссылку. Отправьте код вручную.'; }
  }, 'small') : null;
  const share = typeof navigator.share === 'function' ? menu.btn(host ? 'Поделиться приглашением' : 'Отправить ответ хозяину', async () => {
    try {
      await navigator.share(browserInviteShare(output.value, host, location.href, inviteRole));
      status.textContent = host ? 'Приглашение отправлено. Ждём ответ друга.' : 'Ответ отправлен. Дождитесь подключения хозяина.';
    } catch (error) {
      if (error?.name !== 'AbortError') status.textContent = 'Не удалось открыть отправку. Скопируйте код вручную.';
    }
  }, 'small') : null;
  const codes = h('div', output, copy, copyLink, share);
  codes.hidden = true;
  let peer = relay?.pendingPeer;
  if (peer?.readyState === 0 && peer.invitation) {
    output.value = peer.invitation;
    codes.hidden = false;
    status.textContent = 'Вставьте ответ друга ниже.';
  } else if (!host && initialOffer) {
    status.textContent = 'Приглашение из ссылки получено. Готовим ответ…';
  }
  let creating = false;
  const createCode = async () => {
    if (creating) return;
    creating = true;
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
        if (current === peer) status.textContent = current.closeReason || 'Связь закрыта. Создайте новые коды.';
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
      status.textContent = host
        ? 'Отправьте код другу и вставьте его ответ ниже.'
        : linkedGuest
          ? 'Ответ готов. Отправьте его хозяину и не закрывайте эту вкладку.'
          : 'Верните этот код хозяину и дождитесь подключения.';
    } catch (error) {
      if (created && peer?.readyState === 0) peer.close();
      status.textContent = error.message;
    } finally { creating = false; create.disabled = false; }
  };
  const create = menu.btn(host ? 'Создать приглашение' : 'Получить новый ответ', createCode, 'small');
  if (linkedGuest) {
    input.hidden = true;
    create.hidden = true;
  }
  const roleChoice = host ? h('div.zc-cats',
    h('button.zc-chipbtn.ui-i.sel', { onclick: (event) => {
      menu.click();
      inviteRole = 'hero';
      for (const button of event.currentTarget.parentNode.children) button.classList.toggle('sel', button === event.currentTarget);
      status.textContent = 'Друг будет управлять вашей деревней вместе с вами.';
    } }, 'Вместе в одной деревне'),
    h('button.zc-chipbtn.ui-i', { onclick: (event) => {
      menu.click();
      inviteRole = 'rival';
      for (const button of event.currentTarget.parentNode.children) button.classList.toggle('sel', button === event.currentTarget);
      status.textContent = 'После ответа друг выберет свободную деревню мира.';
    } }, 'Другу своя деревня')) : null;
  const acceptAnswer = async () => {
    if (!peer || peer.readyState !== 0) {
      status.textContent = peer?.readyState === 1 ? 'Друг уже подключён.' : 'Сначала создайте приглашение.';
      return;
    }
    status.textContent = 'Соединяемся…';
    try { await peer.accept(input.value); }
    catch { status.textContent = 'Проверьте ответ для этого приглашения.'; }
  };
  const accept = menu.btn('Принять ответ', acceptAnswer, 'small');
  const paste = host ? menu.btn('Вставить ответ и подключить', async () => {
    try {
      input.value = await navigator.clipboard.readText();
      await acceptAnswer();
    } catch {
      status.textContent = 'Браузер не дал доступ к буферу. Вставьте ответ в поле вручную.';
      input.focus();
    }
  }, 'small') : null;
  // An invitation link already contains the offer. Producing the answer does not need another click;
  // the guest only has to copy it back to the host.
  if (!host && initialOffer) queueMicrotask(() => { if (input.isConnected) createCode(); });
  return h('div.zc-net-box',
    h('b', 'Два браузера в одной сети Wi-Fi'),
    h('div.zc-note', host
      ? '1. Создайте ссылку и отправьте другу. 2. Вставьте его ответ. Держите вкладку открытой.'
      : linkedGuest
        ? 'Игра сама готовит ответ. Отправьте его хозяину и держите вкладку открытой до подключения.'
        : 'Отправьте готовый ответ хозяину и держите вкладку открытой. Коды содержат сетевые адреса.'),
    ...(host ? [roleChoice, create, codes, status, input, paste, accept] : [input, create, status, codes]));
}

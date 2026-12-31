import { h } from './dom.js';
import { BROWSER_ANSWER_CHANNEL, BROWSER_ANSWER_STORAGE, browserAnswerLink, browserInvitationId, browserInviteLink, browserInviteShare, browserPeer, browserPeerStatus } from '../net/browserPeer.js';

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
  let peer = relay?.pendingPeer;
  if (peer?.inviteMode) inviteRole = peer.inviteMode;
  const status = h('div.zc-note', { role: 'status' });
  const connection = h('div.zc-net-connection.wait', { role: 'status', 'aria-live': 'polite' }, 'Ожидаем ответ друга…');
  const activeInviteMode = () => host && peer?.readyState === 0 ? peer.inviteMode : inviteRole;
  const copy = menu.btn(host ? 'Скопировать приглашение' : 'Скопировать ответ', async () => {
    output.select();
    try { await navigator.clipboard.writeText(output.value); status.textContent = 'Код скопирован'; }
    catch { status.textContent = 'Скопируйте выделенный текст вручную.'; }
  }, 'small');
  const copyLink = host ? menu.btn('Скопировать ссылку для друга', async () => {
    try {
      const mode = activeInviteMode();
      await navigator.clipboard.writeText(browserInviteLink(output.value, location.href, mode));
      status.textContent = mode === 'ally'
        ? 'Ссылка скопирована. Деревня друга сразу станет вашим союзником.'
        : mode === 'rival'
          ? 'Ссылка скопирована. Друг выберет свободную деревню.'
        : 'Ссылка скопирована. Друг присоединится к вашей деревне.';
    } catch { status.textContent = 'Не удалось скопировать ссылку. Отправьте код вручную.'; }
  }, 'small') : null;
  const copyAnswerLink = linkedGuest ? menu.btn('Скопировать ссылку-ответ', async () => {
    try {
      await navigator.clipboard.writeText(browserAnswerLink(output.value, location.href));
      status.textContent = 'Ссылка готова. Отправьте её хозяину — он просто откроет её.';
    } catch { status.textContent = 'Не удалось скопировать ссылку. Отправьте код ответа вручную.'; }
  }, 'small') : null;
  const share = typeof navigator.share === 'function' ? menu.btn(host ? 'Поделиться приглашением' : 'Отправить ответ хозяину', async () => {
    try {
      await navigator.share(browserInviteShare(output.value, host, location.href, activeInviteMode()));
      status.textContent = host ? 'Приглашение отправлено. Ждём ответ друга.' : 'Ответ отправлен. Дождитесь подключения хозяина.';
    } catch (error) {
      if (error?.name !== 'AbortError') status.textContent = 'Не удалось открыть отправку. Скопируйте код вручную.';
    }
  }, 'small') : null;
  const codes = h('div', output, copy, copyLink, copyAnswerLink, share);
  codes.hidden = true;
  let disposeAnswerInbox = null;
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
      peer = host ? relay.invite(inviteRole) : browserPeer();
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
        disposeAnswerInbox?.();
        if (host && relay.pendingPeer === current) relay.pendingPeer = null;
        status.textContent = host
          ? 'Друг подключён. Можно создать приглашение для следующего игрока.'
          : 'Соединение установлено';
        if (!host && menu.pendingPeer === current && input.isConnected) join(current);
      };
      peer.onstatechange = ({ id, text: label, tone }) => {
        connection.className = 'zc-net-connection ' + tone;
        connection.textContent = label;
      };
      output.value = await peer.code(host ? undefined : input.value);
      if (host) peer.invitation = output.value;
      codes.hidden = false;
      status.textContent = host
        ? 'Отправьте код другу и вставьте его ответ ниже.'
        : linkedGuest
          ? 'Ответ готов. Отправьте его хозяину и не закрывайте эту вкладку.'
          : 'Верните этот код хозяину и дождитесь подключения.';
      const initial = browserPeerStatus(peer.readyState, peer.closeReason);
      connection.className = 'zc-net-connection ' + initial.tone;
      connection.textContent = initial.text;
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
  const chooseMode = (mode, event, text) => {
    menu.click();
    if (peer?.readyState === 0) {
      status.textContent = 'Роль уже записана в это приглашение. Подключите друга или создайте следующее.';
      return;
    }
    inviteRole = mode;
    for (const button of event.currentTarget.parentNode.children) button.classList.toggle('sel', button === event.currentTarget);
    status.textContent = text;
  };
  const roleChoice = host ? h('div.zc-cats',
    h('button.zc-chipbtn.ui-i' + (inviteRole === 'hero' ? '.sel' : ''), { onclick: (event) => chooseMode('hero', event, 'Друг будет управлять вашей деревней вместе с вами.') }, 'Вместе в одной деревне'),
    h('button.zc-chipbtn.ui-i' + (inviteRole === 'ally' ? '.sel' : ''), { onclick: (event) => chooseMode('ally', event, 'Друг возглавит отдельную деревню, которая сразу войдёт с вами в общий клан.') }, 'Союзная деревня'),
    h('button.zc-chipbtn.ui-i' + (inviteRole === 'rival' ? '.sel' : ''), { onclick: (event) => chooseMode('rival', event, 'Друг выберет отдельную нейтральную деревню: союз или войну вы решите уже в игре.') }, 'Своя деревня')) : null;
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
  const box = h('div.zc-net-box',
    h('b', 'Два браузера в одной сети Wi-Fi'),
    h('div.zc-note', host
      ? '1. Создайте ссылку и отправьте другу. 2. Откройте его ссылку-ответ — игра подключит друга сама. Держите вкладку открытой.'
      : linkedGuest
        ? 'Игра сама готовит ответ. Отправьте хозяину ссылку-ответ и держите вкладку открытой до подключения.'
        : 'Отправьте готовый ответ хозяину и держите вкладку открытой. Коды содержат сетевые адреса.'),
    ...(host ? [roleChoice, create, codes, connection, status, input, paste, accept] : [input, create, connection, status, codes]));

  if (host) {
    let channel = null;
    const receive = async (message) => {
      if (!box.isConnected || !message || Date.now() - Number(message.at) > 10 * 60 * 1000) return;
      if (!peer?.invitation || peer.readyState !== 0) return;
      try {
        if (message.invite !== browserInvitationId(peer.invitation)) return;
        input.value = message.code;
        status.textContent = 'Ответ получен по ссылке. Соединяемся…';
        await acceptAnswer();
        try { localStorage.removeItem(BROWSER_ANSWER_STORAGE); } catch { /* private mode */ }
      } catch { /* a malformed or stale answer is ignored */ }
    };
    const onStorage = (event) => {
      if (event.key !== BROWSER_ANSWER_STORAGE || !event.newValue) return;
      try { receive(JSON.parse(event.newValue)); } catch { /* malformed value */ }
    };
    try {
      channel = new BroadcastChannel(BROWSER_ANSWER_CHANNEL);
      channel.onmessage = ({ data }) => receive(data);
    } catch { /* storage events still work */ }
    addEventListener('storage', onStorage);
    disposeAnswerInbox = () => {
      channel?.close();
      removeEventListener('storage', onStorage);
      disposeAnswerInbox = null;
    };
    queueMicrotask(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(BROWSER_ANSWER_STORAGE) || 'null');
        if (saved) receive(saved);
      } catch { /* private mode or malformed value */ }
    });
  }
  // An invitation link already contains the offer. Producing the answer does not need another click;
  // the guest only has to copy it back to the host.
  if (!host && initialOffer) queueMicrotask(() => { if (input.isConnected) createCode(); });
  return box;
}

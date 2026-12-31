// Manual, non-trickle ICE for two browsers on the same LAN. No media or third-party signalling.
export function decodeCode(code, type) {
  const prefix = 'ZC1-' + type + '-';
  const value = code.replace(/\s/g, '');
  if (value.startsWith(prefix) && value.length < 65536) {
    try {
      const sdp = atob(value.slice(prefix.length));
      if (sdp.startsWith('v=0') && /\nm=application /.test(sdp) && !/\nm=(audio|video) /.test(sdp))
        return { type, sdp };
    } catch { /* invalid base64 */ }
  }
  throw new Error('Проверьте код и скопируйте его целиком.');
}

/** A private invitation URL: the offer stays after # and is never sent to the web server. */
export function browserInviteLink(code, base = location.href, role = 'hero') {
  const { sdp } = decodeCode(code, 'offer');
  const offer = 'ZC1-offer-' + btoa(sdp);
  const url = new URL(base);
  url.search = '';
  const params = new URLSearchParams({ join: offer });
  // Invitations default to the simplest first game. Separate-village links deliberately lead the
  // guest through choosing a free village; only a host-created allied link joins both villages.
  params.set('role', role === 'rival' || role === 'ally' ? 'rival' : 'hero');
  if (role === 'ally') params.set('relation', 'ally');
  url.hash = params.toString();
  return url.href;
}

/** Short, non-secret identifier used to reject an answer made for an older invitation. */
export function browserInvitationId(code) {
  const { sdp } = decodeCode(code, 'offer');
  let hash = 2166136261;
  for (let i = 0; i < sdp.length; i++) {
    hash ^= sdp.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/** A return URL which the host can open while keeping the original game tab alive. */
export function browserAnswerLink(code, base = location.href) {
  const { sdp } = decodeCode(code, 'answer');
  const offer = browserInvitation(base);
  if (!offer) throw new Error('Ответ можно вернуть ссылкой только после входа по приглашению хозяина.');
  const answer = 'ZC1-answer-' + btoa(sdp);
  const url = new URL(base);
  url.search = '';
  url.hash = new URLSearchParams({ answer, invite: browserInvitationId(offer) }).toString();
  return url.href;
}

/** Validated answer and the invitation it belongs to, or null for an ordinary URL. */
export function browserAnswer(url = location.href) {
  try {
    const params = new URLSearchParams(new URL(url).hash.slice(1));
    const code = params.get('answer');
    const invite = params.get('invite');
    if (!code || !invite || !/^[a-z0-9]+$/i.test(invite)) return null;
    const { sdp } = decodeCode(code, 'answer');
    return { code: 'ZC1-answer-' + btoa(sdp), invite };
  } catch {
    return null;
  }
}

export const BROWSER_ANSWER_CHANNEL = 'zc-browser-answer-v1';
export const BROWSER_ANSWER_STORAGE = 'zc_browser_answer_v1';

/**
 * Explain whether this browser can start the direct party before the player
 * copies a long invitation. The check is deliberately local: no SDP or
 * network address is sent anywhere.
 */
export function browserPeerReadiness(scope = globalThis) {
  const supported = typeof scope?.RTCPeerConnection === 'function';
  if (!supported) return {
    id: 'unsupported',
    text: 'Прямое подключение недоступно',
    detail: 'Нужен современный браузер с поддержкой WebRTC. Можно играть через Windows/Android-хост.',
    ok: false,
  };
  return {
    id: 'ready',
    text: 'Браузер готов к подключению',
    detail: 'Держите обе вкладки открытыми и подключите устройства к одной сети Wi‑Fi или точке доступа.',
    ok: true,
  };
}

/** Send an answer from a short-lived return tab to the still-open host tab. */
export function publishBrowserAnswer(url = location.href, scope = globalThis) {
  const reply = browserAnswer(url);
  if (!reply) return null;
  const message = { ...reply, at: Date.now() };
  try {
    const channel = new scope.BroadcastChannel(BROWSER_ANSWER_CHANNEL);
    channel.postMessage(message);
    channel.close();
  } catch { /* storage below also wakes another tab */ }
  try { scope.localStorage.setItem(BROWSER_ANSWER_STORAGE, JSON.stringify(message)); } catch { /* private mode */ }
  return reply;
}

/** Return a validated browser offer embedded in an invitation URL, or an empty string. */
export function browserInvitation(url = location.href) {
  try {
    const code = new URLSearchParams(new URL(url).hash.slice(1)).get('join');
    if (!code) return '';
    const { sdp } = decodeCode(code, 'offer');
    return 'ZC1-offer-' + btoa(sdp);
  } catch {
    return '';
  }
}

/** Preferred side embedded by the host. Empty means this is not a valid browser invitation. */
export function browserInvitationRole(url = location.href) {
  if (!browserInvitation(url)) return '';
  try {
    return new URLSearchParams(new URL(url).hash.slice(1)).get('role') === 'rival' ? 'rival' : 'hero';
  } catch {
    return '';
  }
}

/** Starting relation requested by a valid invitation. Old and ordinary links stay neutral. */
export function browserInvitationRelation(url = location.href) {
  const role = browserInvitationRole(url);
  if (!role) return '';
  if (role !== 'rival') return 'neutral';
  try {
    return new URLSearchParams(new URL(url).hash.slice(1)).get('relation') === 'ally' ? 'ally' : 'neutral';
  } catch {
    return '';
  }
}

/** Payload for the phone/desktop system share sheet. Codes stay private and are never sent to the site. */
export function browserInviteShare(code, host, base, role = 'hero') {
  if (host) return {
    title: 'Zombi Craft — приглашение в мир',
    text: role === 'ally'
      ? 'Откройте ссылку и возглавьте союзную деревню в моём мире Zombi Craft.'
      : role === 'rival'
      ? 'Откройте ссылку и выберите собственную деревню в моём мире Zombi Craft.'
      : 'Откройте ссылку, чтобы вместе управлять моей деревней в Zombi Craft.',
    url: browserInviteLink(code, base, role),
  };
  decodeCode(code, 'answer');
  if (browserInvitation(base)) return {
    title: 'Zombi Craft — ответ на приглашение',
    text: 'Откройте ссылку на устройстве хозяина — игра примет ответ автоматически.',
    url: browserAnswerLink(code, base),
  };
  return {
    title: 'Zombi Craft — ответ на приглашение',
    text: 'Ответ для подключения к миру Zombi Craft:\n' + code.replace(/\s/g, ''),
  };
}

export function browserPeer({ answerTimeout = 30000, reconnectTimeout = 10000 } = {}) {
  const pc = new RTCPeerConnection();
  const channel = pc.createDataChannel('zc', { negotiated: true, id: 0 });
  let partial = '';
  let connectionTimer = null;
  const clearDeadline = () => { clearTimeout(connectionTimer); connectionTimer = null; };
  const deadline = (ms, reason) => {
    clearDeadline();
    connectionTimer = setTimeout(() => socket.close(reason), ms);
  };
  const socket = {
    readyState: 0,
    close(reason = '') {
      if (socket.readyState === 3) return;
      socket.readyState = 3;
      socket.closeReason = reason;
      clearDeadline();
      pc.close();
      socket.onclose?.();
    },
    send(data) {
      if (socket.readyState !== 1) return;
      // Large world saves exceed the negotiated SCTP message size.
      try {
        if (channel.bufferedAmount > 16 * 1024 * 1024) return socket.close();
        for (let i = 0; i < data.length;) {
          let end = Math.min(i + 12000, data.length);
          if (end < data.length && /[\uD800-\uDBFF]/.test(data[end - 1])) end--;
          channel.send((end === data.length ? '.' : '+') + data.slice(i, end));
          i = end;
        }
      } catch { socket.close(); }
    },
    async code(offer) {
      if (offer != null) await pc.setRemoteDescription(decodeCode(offer, 'offer'));
      await pc.setLocalDescription();
      if (pc.iceGatheringState !== 'complete') await new Promise(resolve => {
        const timer = setTimeout(resolve, 5000);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
        };
      });
      const { type, sdp } = pc.localDescription;
      if (!sdp.includes('a=candidate:')) throw new Error('Нет доступных сетевых адресов. Проверьте Wi-Fi.');
      return 'ZC1-' + type + '-' + btoa(sdp);
    },
    async accept(answer) {
      await pc.setRemoteDescription(decodeCode(answer, 'answer'));
      if (socket.readyState === 0) deadline(answerTimeout, 'Соединение не установилось. Создайте новое приглашение.');
    },
  };
  channel.onmessage = ({ data }) => {
    if (typeof data !== 'string' || partial.length + data.length > 16 * 1024 * 1024) return socket.close();
    partial += data.slice(1);
    if (data[0] === '.') {
      const message = partial;
      partial = '';
      socket.onmessage?.({ data: message });
    }
  };
  channel.onopen = () => { clearDeadline(); socket.readyState = 1; socket.onopen?.(); };
  channel.onclose = channel.onerror = () => socket.close();
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') clearDeadline();
    else if (pc.connectionState === 'disconnected' && socket.readyState === 1)
      deadline(reconnectTimeout, 'Связь с другом потеряна. Создайте новое приглашение.');
    else if (pc.connectionState === 'failed') socket.close('Не удалось соединить браузеры. Проверьте, что устройства в одной сети Wi-Fi.');
    else if (pc.connectionState === 'closed') socket.close();
  };
  return socket;
}

// Adapt the existing LAN relay envelopes. Only the host assigns the guest ID.
export function browserRelay() {
  let nextId = 0;
  const relay = {
    readyState: 1,
    peers: new Map(),
    invite(mode = 'hero') {
      if (relay.pendingPeer?.readyState === 0) throw new Error('Сначала завершите текущее приглашение.');
      const id = ++nextId;
      const peer = relay.peer = browserPeer();
      peer.inviteMode = mode === 'ally' ? 'ally' : mode === 'rival' ? 'rival' : 'hero';
      relay.pendingPeer = peer;
      relay.peers.set(id, peer);
      peer.onmessage = ({ data }) => relay.onmessage({ data: JSON.stringify({ from: id, d: data }) });
      peer.onclose = () => {
        if (relay.peers.get(id) !== peer) return;
        relay.peers.delete(id);
        if (relay.pendingPeer === peer) relay.pendingPeer = null;
        relay.onmessage({ data: JSON.stringify({ sys: 'leave', id }) });
      };
      return peer;
    },
    send(raw) {
      const { to, d } = JSON.parse(raw);
      if (to === '*') {
        for (const peer of relay.peers.values()) peer.send(d);
      } else relay.peers.get(to)?.send(d);
    },
    close() {
      if (relay.readyState === 3) return;
      relay.readyState = 3;
      for (const peer of relay.peers.values()) {
        peer.onclose = null;
        peer.close();
      }
      relay.peers.clear();
      relay.pendingPeer = null;
      relay.peer = null;
    },
  };
  return relay;
}

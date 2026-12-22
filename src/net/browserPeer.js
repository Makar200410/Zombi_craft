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
export function browserInviteLink(code, base = location.href) {
  const { sdp } = decodeCode(code, 'offer');
  const offer = 'ZC1-offer-' + btoa(sdp);
  const url = new URL(base);
  url.search = '';
  url.hash = 'join=' + encodeURIComponent(offer);
  return url.href;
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

export function browserPeer() {
  const pc = new RTCPeerConnection();
  const channel = pc.createDataChannel('zc', { negotiated: true, id: 0 });
  let partial = '';
  const socket = {
    readyState: 0,
    close() {
      if (socket.readyState === 3) return;
      socket.readyState = 3;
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
    accept: answer => pc.setRemoteDescription(decodeCode(answer, 'answer')),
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
  channel.onopen = () => { socket.readyState = 1; socket.onopen?.(); };
  channel.onclose = channel.onerror = socket.close;
  pc.onconnectionstatechange = () => {
    if (['failed', 'closed'].includes(pc.connectionState)) socket.close();
  };
  return socket;
}

// Adapt the existing LAN relay envelopes. Only the host assigns the guest ID.
export function browserRelay() {
  let nextId = 0;
  const relay = {
    readyState: 1,
    peers: new Map(),
    invite() {
      if (relay.pendingPeer?.readyState === 0) throw new Error('Сначала завершите текущее приглашение.');
      const id = ++nextId;
      const peer = relay.peer = browserPeer();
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

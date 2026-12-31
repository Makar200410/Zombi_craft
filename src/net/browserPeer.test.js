import test from 'node:test';
import assert from 'node:assert/strict';
import { BROWSER_ANSWER_CHANNEL, BROWSER_ANSWER_STORAGE, browserAnswer, browserAnswerLink, browserInvitation, browserInvitationId, browserInvitationRelation, browserInvitationRole, browserInviteLink, browserInviteShare, browserPeer, browserPeerReadiness, browserRelay, decodeCode, publishBrowserAnswer } from './browserPeer.js';

test('browser readiness gives a local, actionable WebRTC explanation', () => {
  assert.deepEqual(browserPeerReadiness({}), {
    id: 'unsupported',
    text: 'Прямое подключение недоступно',
    detail: 'Нужен современный браузер с поддержкой WebRTC. Можно играть через Windows/Android-хост.',
    ok: false,
  });
  assert.deepEqual(browserPeerReadiness({ RTCPeerConnection: class {} }), {
    id: 'ready',
    text: 'Браузер готов к подключению',
    detail: 'Держите обе вкладки открытыми и подключите устройства к одной сети Wi‑Fi или точке доступа.',
    ok: true,
  });
});

test('invitation codes are directional and tolerate chat line wrapping', () => {
  const sdp = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
  const offer = 'ZC1-offer-\n' + btoa(sdp);
  assert.deepEqual(decodeCode(offer, 'offer'), { type: 'offer', sdp });
  assert.throws(() => decodeCode(offer, 'answer'));
  assert.throws(() => decodeCode('ZC1-answer-!', 'answer'));
  assert.throws(() => decodeCode(offer.split('\n')[0] + btoa(sdp + 'm=audio 9\r\n'), 'offer'));
});

test('browser invitation links keep the private offer in the fragment and drop unrelated page state', () => {
  const sdp = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=candidate:1 1 UDP 1 192.168.1.4 5000 typ host\r\n';
  const offer = 'ZC1-offer-' + btoa(sdp);
  const link = browserInviteLink(offer, 'https://makar200410.github.io/Zombi_craft/play.html?autostart=1#old');
  assert.equal(link, 'https://makar200410.github.io/Zombi_craft/play.html#join=' + encodeURIComponent(offer) + '&role=hero');
  assert.equal(browserInvitation(link), offer);
  assert.equal(browserInvitationRole(link), 'hero');
  assert.equal(browserInvitationRelation(link), 'neutral');

  const rivalLink = browserInviteLink(offer, 'https://makar200410.github.io/Zombi_craft/play.html', 'rival');
  assert.equal(browserInvitation(rivalLink), offer);
  assert.equal(browserInvitationRole(rivalLink), 'rival');
  assert.equal(browserInvitationRelation(rivalLink), 'neutral');

  const allyLink = browserInviteLink(offer, 'https://makar200410.github.io/Zombi_craft/play.html', 'ally');
  assert.equal(browserInvitation(allyLink), offer);
  assert.equal(browserInvitationRole(allyLink), 'rival');
  assert.equal(browserInvitationRelation(allyLink), 'ally');
});

test('browser invitation links ignore unrelated, malformed and answer fragments', () => {
  const sdp = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
  const answer = 'ZC1-answer-' + btoa(sdp);
  assert.equal(browserInvitation('https://example.test/play.html#settings'), '');
  assert.equal(browserInvitation('https://example.test/play.html#join=broken'), '');
  assert.equal(browserInvitation('https://example.test/play.html#join=' + encodeURIComponent(answer)), '');
  assert.equal(browserInvitationRole('https://example.test/play.html#join=broken&role=rival'), '');
  assert.equal(browserInvitationRelation('https://example.test/play.html#join=broken&role=rival&relation=ally'), '');
});

test('browser invitation sharing gives phones a link for the guest and a labelled answer for the host', () => {
  const sdp = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=candidate:1 1 UDP 1 192.168.1.4 5000 typ host\r\n';
  const offer = 'ZC1-offer-' + btoa(sdp);
  const answer = 'ZC1-answer-' + btoa(sdp);
  assert.deepEqual(browserInviteShare(offer, true, 'https://example.test/play.html'), {
    title: 'Zombi Craft — приглашение в мир',
    text: 'Откройте ссылку, чтобы вместе управлять моей деревней в Zombi Craft.',
    url: browserInviteLink(offer, 'https://example.test/play.html'),
  });
  assert.deepEqual(browserInviteShare(offer, true, 'https://example.test/play.html', 'rival'), {
    title: 'Zombi Craft — приглашение в мир',
    text: 'Откройте ссылку и выберите собственную деревню в моём мире Zombi Craft.',
    url: browserInviteLink(offer, 'https://example.test/play.html', 'rival'),
  });
  assert.deepEqual(browserInviteShare(offer, true, 'https://example.test/play.html', 'ally'), {
    title: 'Zombi Craft — приглашение в мир',
    text: 'Откройте ссылку и возглавьте союзную деревню в моём мире Zombi Craft.',
    url: browserInviteLink(offer, 'https://example.test/play.html', 'ally'),
  });
  const invitation = browserInviteLink(offer, 'https://example.test/play.html');
  assert.deepEqual(browserInviteShare(answer, false, invitation), {
    title: 'Zombi Craft — ответ на приглашение',
    text: 'Откройте ссылку на устройстве хозяина — игра примет ответ автоматически.',
    url: browserAnswerLink(answer, invitation),
  });
});

test('answer links identify the invitation and keep the private answer in the fragment', () => {
  const sdp = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=candidate:1 1 UDP 1 192.168.1.4 5000 typ host\r\n';
  const offer = 'ZC1-offer-' + btoa(sdp);
  const answer = 'ZC1-answer-' + btoa(sdp.replace('192.168.1.4', '192.168.1.8'));
  const invitation = browserInviteLink(offer, 'https://example.test/play.html?old=1');
  const link = browserAnswerLink(answer, invitation);

  assert.equal(link.startsWith('https://example.test/play.html#answer='), true);
  assert.deepEqual(browserAnswer(link), { code: answer, invite: browserInvitationId(offer) });
  assert.equal(browserAnswer('https://example.test/play.html#answer=broken&invite=nope'), null);
  assert.throws(() => browserAnswerLink(answer, 'https://example.test/play.html'));
});

test('an answer return tab wakes the host through both browser tab channels', () => {
  const sdp = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=candidate:1 1 UDP 1 192.168.1.4 5000 typ host\r\n';
  const offer = 'ZC1-offer-' + btoa(sdp);
  const answer = 'ZC1-answer-' + btoa(sdp.replace('192.168.1.4', '192.168.1.8'));
  const link = browserAnswerLink(answer, browserInviteLink(offer, 'https://example.test/play.html'));
  const sent = [];
  const stored = [];
  class Channel {
    constructor(name) { assert.equal(name, BROWSER_ANSWER_CHANNEL); }
    postMessage(message) { sent.push(message); }
    close() { this.closed = true; }
  }
  const reply = publishBrowserAnswer(link, {
    BroadcastChannel: Channel,
    localStorage: { setItem: (key, value) => stored.push([key, JSON.parse(value)]) },
  });

  assert.deepEqual(reply, { code: answer, invite: browserInvitationId(offer) });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].code, answer);
  assert.equal(stored[0][0], BROWSER_ANSWER_STORAGE);
  assert.equal(stored[0][1].invite, browserInvitationId(offer));
});

test('host peer closes a stalled answer so another invitation can be created', async t => {
  const original = globalThis.RTCPeerConnection;
  t.after(() => {
    if (original) globalThis.RTCPeerConnection = original;
    else delete globalThis.RTCPeerConnection;
  });
  let closed = 0;
  globalThis.RTCPeerConnection = class {
    constructor() { this.connectionState = 'new'; }
    createDataChannel() { return {}; }
    setRemoteDescription() { return Promise.resolve(); }
    close() { closed++; this.connectionState = 'closed'; }
  };
  const peer = browserPeer({ answerTimeout: 5 });
  const answerSdp = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
  const closedEvent = new Promise(resolve => { peer.onclose = resolve; });
  await peer.accept('ZC1-answer-' + btoa(answerSdp));
  await closedEvent;
  assert.equal(peer.readyState, 3);
  assert.equal(peer.closeReason, 'Соединение не установилось. Создайте новое приглашение.');
  assert.equal(closed, 1);
});

test('ordered channels preserve large worlds and relay several browser guests', t => {
  const channels = [];
  const original = globalThis.RTCPeerConnection;
  t.after(() => {
    if (original) globalThis.RTCPeerConnection = original;
    else delete globalThis.RTCPeerConnection;
  });
  globalThis.RTCPeerConnection = class {
    createDataChannel() {
      const index = channels.length;
      const channel = { send(data) {
        assert.ok(Buffer.byteLength(data) < 65536);
        channels[index ^ 1].onmessage({ data: Buffer.from(data).toString() });
      } };
      channels.push(channel);
      return channel;
    }
    close() {}
  };
  const host = browserRelay(), messages = [], firstReplies = [], secondReplies = [];
  host.onmessage = event => messages.push(JSON.parse(event.data));
  const firstHost = host.invite('ally'), firstGuest = browserPeer();
  assert.equal(firstHost.inviteMode, 'ally');
  firstGuest.onmessage = event => firstReplies.push(event.data);
  assert.throws(() => host.invite(), /текущее приглашение/);
  channels.forEach(channel => channel.onopen());
  firstGuest.send('first');

  const secondHost = host.invite(), secondGuest = browserPeer();
  secondGuest.onmessage = event => secondReplies.push(event.data);
  channels.slice(2).forEach(channel => channel.onopen());
  secondGuest.send('second');

  const data = 'я'.repeat(11999) + '🌍'.repeat(90000);
  for (const to of [2, 1, '*']) host.send(JSON.stringify({ to, d: data }));
  assert.deepEqual(firstReplies, [data, data]);
  assert.deepEqual(secondReplies, [data, data]);
  firstHost.close();
  firstHost.close();
  secondHost.close();
  assert.deepEqual(messages, [
    { from: 1, d: 'first' },
    { from: 2, d: 'second' },
    { sys: 'leave', id: 1 },
    { sys: 'leave', id: 2 },
  ]);
});

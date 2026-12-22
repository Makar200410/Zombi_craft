import test from 'node:test';
import assert from 'node:assert/strict';
import { browserInvitation, browserInviteLink, browserPeer, browserRelay, decodeCode } from './browserPeer.js';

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
  assert.equal(link, 'https://makar200410.github.io/Zombi_craft/play.html#join=' + encodeURIComponent(offer));
  assert.equal(browserInvitation(link), offer);
});

test('browser invitation links ignore unrelated, malformed and answer fragments', () => {
  const sdp = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
  const answer = 'ZC1-answer-' + btoa(sdp);
  assert.equal(browserInvitation('https://example.test/play.html#settings'), '');
  assert.equal(browserInvitation('https://example.test/play.html#join=broken'), '');
  assert.equal(browserInvitation('https://example.test/play.html#join=' + encodeURIComponent(answer)), '');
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
  const firstHost = host.invite(), firstGuest = browserPeer();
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { initialJoinAddress, joinEndpoint } from './transport.js';

test('opening a LAN invitation prefills the current host even if an old address is saved', () => {
  const saved = '192.168.1.2:27015';
  assert.equal(initialJoinAddress(new URL('http://192.168.1.5:27015/play.html'), saved), '192.168.1.5:27015');
  assert.equal(initialJoinAddress(new URL('https://example.com/play.html'), saved), saved);
});

test('LAN addresses accept a bare IP, an explicit port and shared URLs', () => {
  for (const address of ['192.168.1.5', '192.168.1.5:27015', 'http://192.168.1.5:27015/']) {
    assert.deepEqual(joinEndpoint(address), {
      host: '192.168.1.5:27015',
      url: 'ws://192.168.1.5:27015/zc?role=client',
    });
  }
  assert.equal(joinEndpoint('https://game.example').url, 'wss://game.example/zc?role=client');
  assert.equal(joinEndpoint('[fd00::1]').url, 'ws://[fd00::1]:27015/zc?role=client');
  assert.throws(() => joinEndpoint('http://user:password@host'), /Введите IP/);
  assert.throws(() => joinEndpoint(''), /Введите адрес/);
});

test('a guest can paste a game page shared by the LAN host', () => {
  for (const page of ['play.html', 'index.html']) {
    assert.equal(joinEndpoint('http://192.168.1.5:27015/' + page).url,
      'ws://192.168.1.5:27015/zc?role=client');
  }
  assert.equal(joinEndpoint('192.168.1.5:80').url, 'ws://192.168.1.5/zc?role=client');
  assert.equal(joinEndpoint('[fd00::1]:80').url, 'ws://[fd00::1]/zc?role=client');
  assert.throws(() => joinEndpoint('http://192.168.1.5/unrelated'), /Введите IP/);
  assert.throws(() => joinEndpoint('192.168.1.5:0'), /Введите IP/);
  assert.throws(() => joinEndpoint('http://192.168.1.5:0/play.html'), /Введите IP/);
});

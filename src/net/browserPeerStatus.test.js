import test from 'node:test';
import assert from 'node:assert/strict';
import { browserPeerStatus } from './browserPeer.js';

test('browser invite status tells the panel when a new attempt is needed', () => {
  assert.deepEqual(browserPeerStatus(0), { id: 'waiting', text: 'Ожидаем ответ друга…', tone: 'wait', retry: false });
  assert.deepEqual(browserPeerStatus(1), { id: 'connected', text: 'Подключено', tone: 'good', retry: false });
  assert.deepEqual(browserPeerStatus(3, 'Срок ожидания истёк'), { id: 'closed', text: 'Срок ожидания истёк', tone: 'bad', retry: true });
});

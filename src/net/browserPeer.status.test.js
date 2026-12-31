import test from 'node:test';
import assert from 'node:assert/strict';
import { browserPeerStatus } from './browserPeer.js';

test('browser invite status exposes a stable waiting, connected and closed state', () => {
  assert.deepEqual(browserPeerStatus(0), { id: 'waiting', text: 'Ожидаем ответ друга…', tone: 'wait' });
  assert.deepEqual(browserPeerStatus(1), { id: 'connected', text: 'Подключено', tone: 'good' });
  assert.deepEqual(browserPeerStatus(3, 'Срок ожидания истёк'), { id: 'closed', text: 'Срок ожидания истёк', tone: 'bad' });
});

// Voxel details are batched by joint. A branching crown costs one draw,
// regardless of the number of tines. Dimensions match AnimalModel (1/16 m).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function wildlifeDetails(model, S, material) {
  const { kind, body, head, tail, px } = model;
  const parts = new Map();
  function piece(parent, color, w, h, d, x, y, z, pitch = 0, roll = 0) {
    const g = new THREE.BoxGeometry(w * px, h * px, d * px);
    g.rotateX(pitch).rotateZ(roll).translate(x * px, y * px, z * px);
    const tint = new THREE.Color(color), n = g.attributes.position.count;
    const rgb = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) tint.toArray(rgb, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    if (!parts.has(parent)) parts.set(parent, []);
    parts.get(parent).push(g);
  }

  const [w, h, d] = S.body, [hw, hh] = S.head;
  const cream = 0xeee0c4, dark = 0x302726;
  if (S.neck) {
    piece(body, S.color, hw, S.neck + 4, 5, 0, h / 4 + S.neck / 2, d / 2 - 1, .32);
    piece(body, kind === 'zebra' ? dark : 0x704433, 3, S.neck + 5, 2, 0, h / 4 + S.neck / 2 + 1, d / 2 - 4, .32);
  }
  if (kind === 'zebra' || kind === 'oryx') {
    tail.rotation.x = -1.2;
    piece(tail, dark, 2, 2, 4, 0, 0, -S.tail[2]);
  }
  if (kind === 'hare') piece(tail, cream, 2.2, 2, 1, 0, 0, -2);
  if (kind === 'fox') {
    tail.rotation.x = -.28;
    piece(tail, cream, 3.5, 3.5, 4, 0, 0, -10);
    piece(head, dark, 1.6, 1, 1, 0, .18, 8);
    piece(body, cream, 5, 2, 5, 0, -2.5, 5);
  }
  if (kind === 'turtle') {
    piece(body, 0xb69256, 13, 1.5, 15, 0, -.5, 0);
    for (let i = -1; i <= 1; i++) piece(body, 0x635936, 5, 2, 3.9, 0, 3, 4 * i);
  }
  if (kind === 'crocodile') {
    piece(tail, 0x41543a, 3, 2, 10, 0, 0, -16);
    piece(head, 0xc7bb8f, 7.1, 1, 9, 0, -2, 10.5);
  }
  if (kind === 'muskox') {
    piece(body, 0x422f26, 14.3, 7, 19.2, 0, -6, 0);
    piece(body, 0x785c42, 12, 4, 10, 0, 6, 4);
  }
  for (const s of [-1, 1]) {
    if (S.neck || kind === 'ibex') piece(head, S.color, 3.6, 1.6, 1.7, s * hw / 2, hh / 2, 1.5, 0, s * .46);
    switch (kind) {
      case 'hare':
        piece(head, 0x6c4a35, 1.6, 5, 1.3, s * 1.35, 5, 1, -.25, -s * .17);
        piece(head, 0xd29982, .85, 3.5, .3, s * 1.35, 5, 1.63, -.25, -s * .17);
        piece(body, 0x856348, 2, 5, 4, s * 2, -.5, -2);
        break;
      case 'stag':
        piece(head, 0x886745, 1.4, 7, 1.4, s * 3.6, 6, 2, -.32, -s * .58);
        piece(head, 0xbaa27a, 1, 6, 1, s * 5.6, 11, .7, -.2, -s * .19);
        piece(head, cream, .85, 4, .85, s * 5, 10, 2.4, .8, s * .14);
        piece(head, 0xc3a778, .85, 4, .85, s * 3.5, 7, 4, .94);
        break;
      case 'ibex':
        piece(head, 0x544131, 2, 6, 2, s * 2, 6, 2, -.55, -s * .18);
        piece(head, 0x725b43, 1.6, 5, 1.6, s * 2.7, 9, -1.5, -1.33);
        piece(head, 0x9a8566, 1.2, 4, 1.2, s * 2.7, 8.7, -5.5, -2.1);
        piece(head, dark, 1, 3, 2, s * .5, -3, 5, .28);
        break;
      case 'oryx':
        piece(head, dark, .95, 13, .95, s * 2, 9, -1, -.52, -s * .08);
        piece(head, dark, 1, 4, .6, s * 1.5, 1.2, 6, 0, -s * .3);
        piece(body, 0x784a32, 1, 1.5, 15, s * w / 2, -2, 0);
        break;
      case 'turtle':
        for (let i = -1; i <= 1; i++) piece(body, 0x83683c, 3.3, 1.7, 4, s * 4, 2.3, i * 4.2, 0, -s * .38);
        for (const z of [-4, 4]) piece(body, 0x68794c, 5, 1.4, 4, s * 6.5, -3, z, 0, -s * .24);
        break;
      case 'fox':
      case 'ashHound':
        piece(head, dark, 2, 4, 1.5, s * 2.2, hh / 2 + 2, 1.6, -.2, -s * .15);
        piece(head, S.color, 2.1, 3, 1.6, s * 2.2, hh / 2 + 1.4, 1.6, -.2, -s * .15);
        if (kind === 'ashHound') {
          for (let i = 0; i < 4; i++) piece(body, 0x563b39, 1.4, 5 - i * .45, 2, s * 2.6, 5, 6 - i * 3, -.68);
          piece(head, cream, .8, 2, .8, s * 1.6, -2, 10);
        }
        break;
      case 'crocodile':
        for (let i = 0; i < 6; i++) piece(body, 0x354735, 2, 1.7, 2.5, s * 2.4, 2.9, 8 - i * 3.3, -.3);
        for (let i = 0; i < 4; i++) piece(head, cream, .6, 1.3, .6, s * 3.45, -1.4, 7 + i * 2.2);
        break;
      case 'muskox':
        piece(head, 0xc1a483, 5, 2.3, 3, s * 3, 5.4, 4);
        piece(head, 0xd7bd96, 2, 6, 2.5, s * 5.5, 3.7, 4, 0, s * .37);
        piece(head, cream, 3.5, 1.5, 2, s * 7.6, 1.8, 4, 0, s * .5);
        break;
    }
  }
  for (const [joint, pieces] of parts) {
    const mesh = new THREE.Mesh(mergeGeometries(pieces), material);
    mesh.castShadow = mesh.receiveShadow = true;
    joint.add(mesh);
  }
}

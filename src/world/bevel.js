// Split a visible cube face into a flat centre and narrow fillets. At an
// exposed edge, both faces meet on the same 45° tangent. Their three-way
// junction lies on a sphere. Flat tiled floors and walls stay single quads.
const RADIUS = .115;
const cuts = [0, RADIUS, 1 - RADIUS, 1];

function sample(a, size, k, s, t) {
  return (1-t) * ((1-s) * a[k] + s * a[size+k]) +
    t * ((1-s) * a[3*size+k] + s * a[2*size+k]);
}

export function bevelFace(out, occ, x, y, z, { n, u, v }, p, uv, light, flip) {
  const open = (axis, sign) => !occ(x + sign*axis[0], y + sign*axis[1], z + sign*axis[2]);
  const left = open(u, -1), right = open(u, 1), bottom = open(v, -1), top = open(v, 1);
  if (!left && !right && !bottom && !top) return false;

  // At an inside corner the adjacent face is flat. End the fillet there.
  // Also pin the endpoints at a section boundary where the other side may
  // be using a less detailed mesh. No neighbouring geometry is required.
  function continues(axis, sign, other, side) {
    const a = x + sign*axis[0], b = y + sign*axis[1], c = z + sign*axis[2];
    if ((a >> 4) !== (x >> 4) || (b >> 5) !== (y >> 5) || (c >> 4) !== (z >> 4)) return false;
    return !occ(a+n[0], b+n[1], c+n[2]) &&
      !occ(a+side*other[0], b+side*other[1], c+side*other[2]);
  }

  const start = out.count;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const s = cuts[i], t = cuts[j];
    const edgeU = i === 0 ? -1 : i === 3 ? 1 : 0;
    const edgeV = j === 0 ? -1 : j === 3 ? 1 : 0;
    let du = (edgeU < 0 ? left : right) ? edgeU : 0;
    let dv = (edgeV < 0 ? bottom : top) ? edgeV : 0;
    if (du && edgeV && !dv && !continues(v, edgeV, u, du)) du = 0;
    if (dv && edgeU && !du && !continues(u, edgeU, v, dv)) dv = 0;
    const inv = 1 / Math.sqrt(1 + du*du + dv*dv);
    const inset = RADIUS * (1 - inv);
    for (let k = 0; k < 3; k++) {
      const normal = n[k] + du*u[k] + dv*v[k];
      out.pos.push(p[k] + s*u[k] + t*v[k] - normal*inset);
      out.nrm.push(normal * inv);
    }
    out.uv.push(sample(uv, 2, 0, s, t), sample(uv, 2, 1, s, t));
    for (let k = 0; k < 4; k++) out.light.push(sample(light, 4, k, s, t));
    if (i && j) {
      const a = start + 4*j + i - 5;
      if (flip) out.idx.push(a+1, a+5, a+4, a+1, a+4, a);
      else out.idx.push(a, a+1, a+5, a, a+5, a+4);
    }
  }
  out.count += 16;
  return true;
}

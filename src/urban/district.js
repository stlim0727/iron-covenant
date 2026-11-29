import { clamp } from '../math.js';

export const DISTRICT = Object.freeze({
  x: 0, z: 0, radius: 96, spacing: 26, roadWidth: 10,
  maxGrade: 0.42, maxCrossSlope: 0.5, maxLotSlope: 0.55,
  maxFoundation: 7, maxSurfaceError: 4, minHeight: -Infinity,
  maxBuildings: 180, sampleStep: 6, lotSize: 16,
});

export function rectangle(x, z, width, depth, rotationY = 0) {
  const c = Math.cos(rotationY), s = Math.sin(rotationY);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => ({
    x: x + c * u * width / 2 + s * v * depth / 2,
    z: z - s * u * width / 2 + c * v * depth / 2,
  }));
}

export function insideRectangle(x, z, box, radius = 0) {
  const c = Math.cos(box.rotationY), s = Math.sin(box.rotationY);
  const dx = x - box.x, dz = z - box.z;
  return Math.abs(c * dx - s * dz) <= box.width / 2 + radius &&
    Math.abs(s * dx + c * dz) <= box.depth / 2 + radius;
}

export function rectanglesOverlap(a, b, clearance = 0) {
  const axes = box => [[Math.cos(box.rotationY), -Math.sin(box.rotationY)],
    [Math.sin(box.rotationY), Math.cos(box.rotationY)]];
  const aa = axes(a), bb = axes(b), dx = b.x - a.x, dz = b.z - a.z;
  const projection = (box, frame, axis) => Math.abs(frame[0][0] * axis[0] + frame[0][1] * axis[1]) * box.width / 2 +
    Math.abs(frame[1][0] * axis[0] + frame[1][1] * axis[1]) * box.depth / 2;
  return [...aa, ...bb].every(axis => Math.abs(dx * axis[0] + dz * axis[1]) <
    projection(a, aa, axis) + projection(b, bb, axis) + clearance);
}

function gradient(sample, x, z, step = 2) {
  return { x: (sample(x + step, z) - sample(x - step, z)) / (step * 2),
    z: (sample(x, z + step) - sample(x, z - step)) / (step * 2) };
}

function inspectSite(sample, box, config) {
  const c = Math.cos(box.rotationY), s = Math.sin(box.rotationY);
  const nx = Math.max(1, Math.ceil(box.width / config.sampleStep));
  const nz = Math.max(1, Math.ceil(box.depth / config.sampleStep));
  let min = Infinity, max = -Infinity, slope = 0, grade = 0, crossSlope = 0;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const u = (i / nx - 0.5) * box.width, v = (j / nz - 0.5) * box.depth;
    const x = box.x + c * u + s * v, z = box.z - s * u + c * v;
    const h = sample(x, z), g = gradient(sample, x, z);
    if (![h, g.x, g.z].every(Number.isFinite)) return null;
    min = Math.min(min, h); max = Math.max(max, h);
    slope = Math.max(slope, Math.hypot(g.x, g.z));
    grade = Math.max(grade, Math.abs(c * g.x - s * g.z));
    crossSlope = Math.max(crossSlope, Math.abs(s * g.x + c * g.z));
  }
  if (min < config.minHeight) return null;
  return { min, max, slope, grade, crossSlope };
}

export function planDistrict(heightAt, overrides = {}) {
  const config = { ...DISTRICT, ...overrides };
  const g = gradient(heightAt, config.x, config.z, 8);
  const rotationY = overrides.rotationY ??
    (Math.hypot(g.x, g.z) < 1e-6 ? 0 : Math.atan2(-g.x, -g.z));
  const c = Math.cos(rotationY), s = Math.sin(rotationY);
  const nodes = [], byGrid = new Map();
  const n = Math.floor(config.radius / config.spacing);
  for (let row = -n; row <= n; row++) for (let col = -n; col <= n; col++) {
    if (Math.hypot(col, row) * config.spacing > config.radius - config.spacing) continue;
    const u = col * config.spacing, v = row * config.spacing;
    const node = { id: nodes.length, col, row, x: config.x + c * u + s * v,
      z: config.z - s * u + c * v, links: [] };
    const site = inspectSite(heightAt, { ...node, width: config.roadWidth, depth: config.roadWidth, rotationY }, config);
    if (!site || site.slope > config.maxCrossSlope) continue;
    nodes.push(node); byGrid.set(`${col},${row}`, node);
  }
  for (const a of nodes) for (const [dc, dr] of [[1, 0], [0, 1]]) {
    const b = byGrid.get(`${a.col + dc},${a.row + dr}`);
    if (!b) continue;
    const yaw = rotationY + (dr ? -Math.PI / 2 : 0);
    const box = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2,
      width: config.spacing - config.roadWidth, depth: config.roadWidth, rotationY: yaw };
    const site = inspectSite(heightAt, { ...box, width: config.spacing + config.roadWidth }, config);
    if (!site || site.grade > config.maxGrade || site.crossSlope > config.maxCrossSlope) continue;
    const edge = { a: a.id, b: b.id, ...box, site };
    a.links.push(edge); b.links.push(edge); nodes[b.id].links.push(edge);
  }
  const visited = new Set(); let connected = [];
  for (const root of nodes) {
    if (visited.has(root.id)) continue;
    const component = [root]; visited.add(root.id);
    for (let i = 0; i < component.length; i++) for (const e of component[i].links) {
      const next = nodes[e.a === component[i].id ? e.b : e.a];
      if (!visited.has(next.id)) { visited.add(next.id); component.push(next); }
    }
    if (component.length > connected.length) connected = component;
  }
  const retained = new Set(connected.map(node => node.id));
  const streets = [];
  for (const node of connected) for (const edge of node.links) {
    if (!retained.has(edge.a) || !retained.has(edge.b)) continue;
    if (!streets.includes(edge)) streets.push(edge);
  }
  const lots = [], occupied = [];
  for (const edge of streets) for (const side of [-1, 1]) {
    if (lots.length >= config.maxBuildings) continue;
    const yaw = edge.rotationY, offset = config.roadWidth / 2 + config.lotSize / 2 + 1;
    const box = { x: edge.x + Math.sin(yaw) * offset * side,
      z: edge.z + Math.cos(yaw) * offset * side,
      width: config.lotSize, depth: config.lotSize, rotationY: yaw };
    if (Math.hypot(box.x - config.x, box.z - config.z) > config.radius) continue;
    if (occupied.some(p => Math.hypot(p.x - box.x, p.z - box.z) < config.lotSize + 2)) continue;
    if (streets.some(e => rectanglesOverlap(box, e, 1))) continue;
    if (connected.some(node => rectanglesOverlap(box,
      { ...node, width: config.roadWidth, depth: config.roadWidth, rotationY }, 1))) continue;
    const site = inspectSite(heightAt, box, config);
    if (!site || site.slope > config.maxLotSlope || site.max - site.min > config.maxFoundation) continue;
    const seed = lots.length * 17 % 53;
    lots.push({ ...box, groundY: site.min - 0.2, visualY: site.max + 0.1,
      height: 14 + seed + (seed % 7) * 2, archetype: lots.length % 4 });
    occupied.push(box);
  }
  const junctions = connected.map(node => ({ ...node,
    width: config.roadWidth, depth: config.roadWidth, rotationY }));
  if (lots.length < config.maxBuildings && connected.length) {
    const occupiedLots = [...occupied];
    const step = config.lotSize + 9;
    const count = Math.floor(config.radius / step);
    for (let row = -count; row <= count; row++) for (let col = -count; col <= count; col++) {
      if (lots.length >= config.maxBuildings) break;
      const u = col * step, v = row * step;
      const x = config.x + c * u + s * v, z = config.z - s * u + c * v;
      const box = { x, z, width: config.lotSize, depth: config.lotSize, rotationY };
      if (Math.hypot(u, v) + step / 2 > config.radius) continue;
      if (occupiedLots.some(p => Math.hypot(p.x - x, p.z - z) < config.lotSize + 2)) continue;
      if (streets.some(e => rectanglesOverlap(box, e, 1))) continue;
      const site = inspectSite(heightAt, box, config);
      if (!site || site.slope > config.maxLotSlope || site.max - site.min > config.maxFoundation) continue;
      const seed = lots.length * 17 % 53;
      lots.push({ ...box, groundY: site.min - 0.2, visualY: site.max + 0.1,
        height: 14 + seed + (seed % 7) * 2, archetype: lots.length % 4 });
      occupiedLots.push(box);
    }
  }
  return { config, rotationY, nodes: junctions, streets, lots,
    polygons: [...streets, ...junctions].map(b => rectangle(b.x, b.z, b.width, b.depth, b.rotationY)),
    excludes: (x, z, radius) => [...streets, ...junctions, ...lots].some(b => insideRectangle(x, z, b, radius)) };
}

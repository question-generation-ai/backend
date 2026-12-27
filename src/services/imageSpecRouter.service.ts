import { ImageSpec, normalizeImageSpec } from '../types/imageSpec';
type Point = [number, number];
const ink = '#162e42',
  blue = '#145c99',
  teal = '#006e63',
  grey = '#536679';
function esc(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
const fmt = (x: number) => Number(x.toFixed(3));
function label(x: number, y: number, s: string, color = ink, size = 20, anchor = 'middle', width = 120) {
  if (!s) return '';
  const fit =
    s.length * size * 0.63 > width ? ' textLength="' + width + '" lengthAdjust="spacingAndGlyphs"' : '';
  return `<text x="${fmt(x)}" y="${fmt(y)}" text-anchor="${anchor}" fill="${color}" font-size="${size}"${fit}>${esc(s)}</text>`;
}
function path(d: string, color = ink, width = 3, fill = 'none', dash = '') {
  return `<path d="${d}" stroke="${color}" stroke-width="${width}" fill="${fill}"${dash ? ' stroke-dasharray="' + dash + '"' : ''}/>`;
}
function line(x: number, y: number, a: number, b: number, color = ink, width = 3, dash = '') {
  return path(`M${fmt(x)} ${fmt(y)}L${fmt(a)} ${fmt(b)}`, color, width, 'none', dash);
}
function oval(x: number, y: number, r: number, h = r, fill = 'white', color = ink) {
  return `<ellipse cx="${fmt(x)}" cy="${fmt(y)}" rx="${fmt(r)}" ry="${fmt(h)}" stroke="${color}" stroke-width="2.5" fill="${fill}"/>`;
}
const dot = (x: number, y: number, color = ink) => oval(x, y, 3, 3, color, color);
function arrow(x: number, y: number, a: number, b: number, color = ink) {
  const theta = (Math.atan2(b - y, a - x) * 180) / Math.PI;
  return (
    line(x, y, a, b, color) +
    `<path transform="translate(${fmt(a)} ${fmt(b)}) rotate(${fmt(theta)})" d="M0 0L-13 -5L-13 5Z" fill="${color}"/>`
  );
}
function requireSpec(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
function graph({ elements: e, data: d = {}, labels: l }: ImageSpec) {
  const c = d.coefficients,
    points = d.points || [],
    [cx, cy] = d.center || [0, 0],
    r = d.radius;
  const linear = e.includes('line'),
    quad = e.includes('parabola'),
    circle = e.includes('circle');
  requireSpec(+linear + +quad + +circle <= 1, 'Choose a single curve');
  requireSpec(!linear || c?.length === 2, 'Line requires [m,b]');
  requireSpec(!quad || (c?.length === 3 && c[0] !== 0), 'Parabola requires [a,b,c]');
  requireSpec(!circle || r, 'Circle requires radius');
  requireSpec(!e.includes('point') || points.length, 'Provide point coordinates');
  requireSpec(!e.includes('slope_triangle') || linear, 'Slope requires a line');
  requireSpec(linear || quad || circle || points.length, 'Missing graph data');
  const fn = (x: number) => c!.reduce((v, k) => v * x + k, 0);
  const peak = quad ? -c![1] / (2 * c![0]) : 0;
  const span = Math.max(
    5,
    ...points.flat().map(Math.abs),
    circle ? Math.max(Math.abs(cx), Math.abs(cy)) + r! : 0,
    linear ? Math.abs(fn(0)) : 0,
    quad ? Math.max(Math.abs(peak), Math.abs(fn(peak))) : 0,
  );
  requireSpec(Number.isFinite(span) && span <= 2000, 'Curve is outside the supported plot range');
  const step = Math.ceil(span / 5),
    scale = 150 / (step * 5);
  const X = (n: number) => fmt(320 + n * scale),
    Y = (n: number) => fmt(195 - n * scale);
  let s = '';
  for (let i = -5; i <= 5; i++) {
    const n = i * step,
      x = X(n),
      y = Y(n);
    if (e.includes('grid')) s += line(x, 45, x, 345, '#cbd6df', 1) + line(170, y, 470, y, '#cbd6df', 1);
    if (i)
      s +=
        line(x, 191, x, 199, ink, 1.6) +
        line(316, y, 324, y, ink, 1.6) +
        label(x, 217, String(n), grey, 14) +
        label(308, y + 5, String(n), grey, 14, 'end');
  }
  s +=
    arrow(150, 195, 495, 195) +
    arrow(320, 360, 320, 22) +
    label(510, 201, 'x') +
    label(340, 28, 'y') +
    label(307, 215, '0', grey, 14);
  let curve = '';
  if (linear || quad) {
    const low = -step * 5,
      high = step * 5;
    const control = 2 * fn(0) - (fn(low) + fn(high)) / 2;
    curve = path(
      'M170 ' + Y(fn(low)) + (quad ? ' Q320 ' + Y(control) : ' L') + ' 470 ' + Y(fn(high)),
      blue,
      3.5,
    );
    if (e.includes('slope_triangle')) {
      const a = c![0],
        b = c![1],
        dx = Math.min(step * 3, (step * 3) / Math.max(1, Math.abs(a))) * (a * b > 0 ? -1 : 1);
      curve += path(`M320 ${Y(b)}H${X(dx)}V${Y(fn(dx))}`, teal, 2, 'none', '6 4');
    }
  } else if (circle) curve = oval(X(cx), Y(cy), r! * scale, r! * scale, 'none', blue);
  s +=
    '<defs><clipPath id="plot"><rect x="169" y="44" width="302" height="302"/></clipPath></defs><g clip-path="url(#plot)">' +
    curve +
    '</g>';
  points.forEach(([x, y], i) => {
    s +=
      dot(X(x), Y(y), teal) +
      label(X(x) + 9, Y(y) - 9, l[i] || String.fromCharCode(65 + i), teal, 17, 'start', 95);
  });
  return s;
}

function geometry({ elements: e, labels: l, data: d = {} }: ImageSpec) {
  requireSpec(
    e.filter((k) => ['circle', 'square', 'rectangle', 'polygon', 'right_triangle', 'triangle'].includes(k))
      .length === 1,
    'Specify one base shape',
  );
  if (e.includes('circle')) {
    let s = oval(315, 190, 136, 136, '#f3f9fc', blue) + dot(315, 190) + label(295, 214, l[0] || 'O');
    if (e.includes('chord'))
      s +=
        line(195, 126, 435, 126) +
        dot(195, 126) +
        dot(435, 126) +
        label(174, 121, l[1] || 'A') +
        label(456, 121, l[2] || 'B');
    if (e.includes('tangent'))
      s +=
        line(95, 326, 535, 326) +
        line(315, 190, 315, 326, grey, 2, '5 5') +
        path('M315 311h15v15', teal, 2) +
        label(315, 353, l[3] || 'T');
    return s;
  }
  let points: Point[] = [];
  const right = e.includes('right_triangle'),
    rect = e.includes('rectangle') || e.includes('square');
  if (right || rect) {
    const [a, b] = e.includes('square') ? [1, 1] : d.legs || [4, 3];
    requireSpec(a / b >= 0.35 && a / b <= 5, 'Choose dimensions readable at print size');
    const k = Math.min(420 / a, 245 / b),
      x = 320 - (k * a) / 2,
      y = 190 + (k * b) / 2;
    points = [[x, y], [640 - x, y], ...(rect ? [[640 - x, 380 - y] as Point] : []), [x, 380 - y]];
  } else if (e.includes('polygon')) {
    const n = d.sides || 5;
    points = Array.from({ length: n }, (_, i) => [
      320 + 138 * Math.sin((i * 2 * Math.PI) / n),
      190 - 138 * Math.cos((i * 2 * Math.PI) / n),
    ]);
  } else
    points = [
      [115, 306],
      [525, 306],
      [280, 63],
    ];
  let s = path('M' + points.map((p) => p.map(fmt).join(',')).join('L') + 'Z', blue, 3, '#f0f7fb');
  points.forEach(([x, y], i) => {
    s +=
      dot(x, y, blue) +
      label(
        x + (x < 305 ? -15 : x > 335 ? 15 : 0),
        y + (y < 190 ? -13 : 26),
        l[i] || String.fromCharCode(65 + i),
        ink,
        19,
        'middle',
        82,
      );
  });
  if (d.legs) {
    requireSpec(right || e.includes('rectangle'), 'Legs require a right triangle or rectangle');
    const [x, y] = points[0];
    s +=
      label(320, y + 26, String(d.legs[0]), teal) +
      label(x - 12, 196, String(d.legs[1]), teal, 19, 'end', 85);
  }
  if (right || rect) s += path(`M${points[0][0]} ${points[0][1] - 16}h16v16`, teal, 2);
  else if (e.includes('triangle')) {
    if (e.includes('height'))
      s += path('M280 63V306', grey, 2, 'none', '7 5') + path('M280 292h14v14', teal, 2);
    if (e.includes('angle_marker')) s += path('M154 306A39 39 0 0 0 137 274', teal);
  }
  return s;
}

function circuit({ elements: e, labels: l, data: d }: ImageSpec) {
  const parallel = e.includes('parallel_branch');
  const loads = e.filter((t) => ['resistor', 'bulb', 'capacitor'].includes(t));
  requireSpec(loads.length, 'Specify resistor, bulb or capacitor');
  const source = e.includes('battery') || e.includes('cell');
  const count = l.length - Number(source);
  // Models may return a single load token and one label per instance.
  if (loads.length === 1 && (parallel || e.includes('series_branch'))) {
    while (loads.length < Math.max(2, count)) loads.push(loads[0]);
  }
  requireSpec(count <= loads.length, 'Every component label needs a matching load');
  requireSpec(loads.length <= 3, 'Up to three loads');
  requireSpec(!parallel || !e.includes('series_branch'), 'Use a single series or parallel network');
  const start = parallel ? (loads.length === 3 ? 100 : 125) : 150;
  let s = path(`M100 ${start}V310H219M279 310H309M331 310H420M476 310H540V${start}`);
  if (!source) s += line(309, 310, 331, 310);
  if (source) {
    s +=
      path('M309 285V335M331 296V324') +
      label(320, 360, l[0] || '', blue, 19, 'middle', 235) +
      label(295, 300, '+', ink, 16);
    if (e.includes('battery')) s += path('M316 296V324M324 285V335', ink, 2);
  }
  if (e.includes('switch')) {
    s += dot(219, 310) + dot(279, 310) + line(219, 310, 279, d?.closed ? 310 : 284, blue);
  } else s += line(219, 310, 279, 310);
  if (e.includes('ammeter')) s += oval(448, 310, 28) + label(448, 317, 'A');
  else s += line(420, 310, 476, 310);
  const meter = e.includes('voltmeter');

  const end = meter ? 207 : 246;
  loads.forEach((t, i) => {
    const w = parallel ? 440 : 440 / loads.length;
    const x = 100 + w / 2 + (parallel ? 0 : w * i),
      y = parallel ? start + (i * (end - start)) / (loads.length - 1) : start;
    s += line(x - w / 2, y, x - 36, y) + line(x + 36, y, x + w / 2, y);
    if (t === 'resistor') s += path(`M${x - 36} ${y}l6 -11 12 22 12 -22 12 22 12 -22 12 22 6 -11`, blue);
    if (t === 'bulb')
      s +=
        line(x - 36, y, x + 36, y) +
        oval(x, y, 17, 17, 'white', blue) +
        path(`M${x - 12} ${y - 12}l24 24m-24 0l24 -24`, blue, 2);
    if (t === 'capacitor') s += path(`M${x - 36} ${y}h30m12 0h30m-30 -18v36m-12 0v-36`, blue);
    const value = l[i + Number(source)] || '';
    s += label(parallel ? 435 : x, y - (parallel ? 8 : 24), value, ink, 18, 'middle', 120);
    if (parallel) s += dot(100, y) + dot(540, y);
    if (meter && i === 0) {
      const my = parallel ? 254 : 243,
        side = parallel ? 220 : 57;
      s +=
        path(`M${x - side} ${y}V${my}H${x + side}V${y}`) +
        dot(x - side, y) +
        dot(x + side, y) +
        oval(x, my, 19) +
        label(x, my + 6, 'V', ink, 17);
    }
  });
  return s;
}

function force({ elements: e, labels: l, data: d = {} }: ImageSpec) {
  const incline = e.includes('inclined_plane') ? (d.incline ?? 25) : 0;
  const rad = (incline * Math.PI) / 180;
  const x = 320 - 34 * Math.sin(rad),
    y = 221 - 34 * Math.cos(rad);
  const forces: Record<string, [number, string]> = {
    weight: [-90, 'W'],
    normal_force: [90 + incline, 'N'],
    friction: [180 + incline, 'f'],
    applied_force_horizontal: [0, 'F'],
    applied_force_vertical: [90, 'F'],
    applied_force_angled: [d.angle ?? 30, 'F'],
    tension: [d.angle ?? (incline || 45), 'T'],
  };
  let s = `<g transform="translate(320 221) rotate(${-incline})">${line(-183, 0, 183, 0)}<rect x="-43" y="-68" width="86" height="68" rx="3" fill="#e2edf6" stroke="${ink}" stroke-width="3"/></g>`;
  if (incline) s += label(475, 292, incline + '°', grey);
  const arrows = e.filter((k) => Object.prototype.hasOwnProperty.call(forces, k));
  arrows.forEach((k, i) => {
    const [deg, sym] = forces[k],
      a = (deg * Math.PI) / 180,
      u = Math.cos(a),
      v = -Math.sin(a);
    const color = i % 2 ? teal : blue;
    s +=
      arrow(x, y, x + 117 * u, y + 117 * v, color) +
      label(x + 145 * u, y + 145 * v + 6, l[i] || sym, color, 19, 'middle', 98);
  });
  return s + dot(x, y);
}

function optics({ elements: e, labels: l }: ImageSpec) {
  const mirror = e.some((k) => k.endsWith('_mirror')),
    positive = e.includes('convex_lens') || e.includes('concave_mirror');
  const sign = mirror ? -1 : 1;
  requireSpec(
    e.filter((k) => k.endsWith('_lens') || k.endsWith('_mirror')).length === 1,
    'Specify one lens or mirror',
  );
  requireSpec(
    !(mirror ? e.includes('refracted_ray') : e.includes('reflected_ray')),
    'Ray incompatible with device',
  );
  // Thin optic with object at 2.5 focal lengths. Virtual rays extend backwards.
  const u = 225,
    f = positive ? 90 : -90,
    v = (f * u) / (u - f),
    a = 320 + sign * v,
    b = 190 + (90 * v) / u;
  let s = line(30, 190, 610, 190, grey, 1.5, '7 5');
  if (mirror) s += path(positive ? 'M294 45Q346 190 294 335' : 'M346 45Q294 190 346 335', ink, 5);
  else
    s += path(
      positive ? 'M320 40Q270 190 320 340Q370 190 320 40Z' : 'M284 40Q336 190 284 340H356Q304 190 356 40Z',
      ink,
      3,
      '#e4f3fa',
    );
  if (e.includes('focus')) {
    const fx = 320 + sign * f;
    s += dot(fx, 190) + label(fx, 216, l[0] || 'F');
    if (!mirror) s += dot(640 - fx, 190) + label(640 - fx, 216, l[1] || 'F′');
  }
  if (e.includes('object_arrow')) s += arrow(95, 190, 95, 100) + label(95, 84, 'O');
  if (e.includes('image_arrow'))
    s += arrow(a, 190, a, b, teal) + label(a, b + (b > 190 ? 25 : -13), 'I', teal);
  if (e.includes('incident_ray')) s += arrow(95, 100, 320, 100, blue) + arrow(95, 100, 320, 190, teal);
  if (e.includes('refracted_ray') || e.includes('reflected_ray')) {
    const dist = positive ? v + 40 : 64;
    for (const [h, slope, color] of [
      [100, 90 / f, blue],
      [190, 90 / u, teal],
    ] as const) {
      s += arrow(320, h, 320 + sign * dist, h + slope * dist, color);
      if (!positive) s += line(320, h, a, b, color, 2, '6 5');
    }
  }
  return s;
}

function wave({ elements: e, labels: l }: ImageSpec) {
  const longitudinal = e.includes('longitudinal_wave');
  let s = '';
  requireSpec(
    !longitudinal || !e.some((k) => ['transverse_wave', 'amplitude_marker', 'crest', 'trough'].includes(k)),
    'Incompatible longitudinal wave labels',
  );
  if (longitudinal) {
    for (let i = 0; i <= 100; i++) {
      const x = 70 + 5 * i - 16 * Math.sin((i * Math.PI) / 20);
      s += line(x, 125, x, 255, blue, 2);
    }
  } else {
    if (e.includes('baseline')) s += line(50, 190, 590, 190, grey, 2, '6 4');
    s += path(
      Array.from(
        { length: 501 },
        (_, i) => (i ? 'L' : 'M') + (70 + i) + ' ' + fmt(190 - 94 * Math.sin((i * Math.PI) / 100)),
      ).join(''),
      blue,
    );
    if (e.includes('amplitude_marker'))
      s += arrow(120, 190, 120, 96, teal) + label(100, 160, l[0] || 'A', teal, 18, 'end', 90);
    if (e.includes('crest')) s += label(120, 71, 'Crest');
    if (e.includes('trough')) s += label(220, 315, 'Trough');
  }
  if (e.includes('wavelength_marker')) {
    const x = longitudinal ? 270 : 320;
    s +=
      arrow(x, 310, x + 200, 310) +
      arrow(x + 200, 310, x, 310) +
      label(x + 100, 341, l[Number(e.includes('amplitude_marker'))] || 'λ');
  }
  return s;
}
function molecule({ elements: e, labels: l, data: d = {} }: ImageSpec) {
  if (e.includes('ring_hexagon')) {
    let s = path('M200 190L260 86H380L440 190L380 294H260Z');
    if (e.includes('bond_double')) s += path('M270 101H370M421 190L370 278M270 278L219 190');
    return s;
  }
  requireSpec(l.length >= 2 && l.length <= 6, 'Supply two to six atom labels');
  const order = e.includes('bond_triple') ? 3 : e.includes('bond_double') ? 2 : 1;
  const bonds = d.bonds || l.slice(1).map(() => order);
  requireSpec(bonds.length === l.length - 1, 'One bond order per pair of adjacent atoms');
  const step = Math.min(170, 500 / (l.length - 1)),
    left = 320 - ((l.length - 1) * step) / 2;
  return l
    .map((atom, i) => {
      const x = left + i * step;
      let s = label(x, 201, atom, blue, 31, 'middle', 55);
      if (e.includes('electron_pair')) s += dot(x - 6, 156) + dot(x + 6, 156);
      if (i)
        for (let j = 0; j < bonds[i - 1]; j++) {
          const y = 190 + (j - (bonds[i - 1] - 1) / 2) * 10;
          s += line(x - step + 31, y, x - 31, y);
        }
      return s;
    })
    .join('');
}
function cell({ elements: e, labels: l }: ImageSpec) {
  const wall = e.includes('cell_wall');
  let s = wall
    ? '<rect x="46" y="54" width="360" height="272" rx="46" stroke="#2d7149" fill="#e6f4df" stroke-width="7"/>'
    : oval(226, 190, 181, 139, '#fef4ed');
  if (e.includes('cell_membrane') && wall)
    s +=
      '<rect x="57" y="65" width="338" height="250" rx="37" stroke="#16503c" fill="none" stroke-width="2"/>';
  const parts: Record<string, [number, number, string]> = {
    cell_wall: [397, 72, ''],
    cell_membrane: [wall ? 395 : 380, wall ? 89 : 116, ''],
    chloroplast: [
      310,
      116,
      oval(310, 116, 39, 21, '#abdfac', teal) +
        path('M288 106v20m11 -20v20m11 -20v20m11 -20v20m11 -20v20', teal),
    ],
    nucleus: [191, 151, oval(165, 154, 48, 44, '#e2def8', blue) + oval(173, 151, 14, 14, blue, blue)],
    cytoplasm: [375, 189, ''],
    vacuole: [304, 222, oval(304, 222, 64, 49, '#cdf0fa', blue)],
    mitochondrion: [
      174,
      260,
      oval(174, 260, 48, 22, '#ffe3b9', '#864e20') + path('M138 260q9 -25 18 0t18 0t18 0t18 0', '#864e20', 2),
    ],
  };
  const keys = Object.keys(parts).filter((k) => e.includes(k));
  keys.forEach((k) => {
    s += parts[k][2];
  });
  keys.forEach((k, i) => {
    const [x, y] = parts[k],
      ty = 190 + (i - (keys.length - 1) / 2) * 43;
    s +=
      line(x, y, 443, ty, grey, 1.5) +
      dot(x, y) +
      label(453, ty + 6, l[e.indexOf(k)] || k.replace('_', ' '), ink, 18, 'start', 174);
  });
  return s;
}

const renderers = {
  coordinate_graph: graph,
  geometry,
  circuit,
  force_diagram: force,
  ray_optics: optics,
  wave,
  molecular: molecule,
  cell_diagram: cell,
};
export class ImageSpecRouter {
  private static incomplete(spec: ImageSpec) {
    const e = spec.elements;
    return (
      spec.type === 'generic' ||
      (spec.type === 'geometry' &&
        !e.some((k) =>
          ['triangle', 'right_triangle', 'square', 'rectangle', 'polygon', 'circle'].includes(k),
        )) ||
      (spec.type === 'circuit' && !e.some((k) => ['resistor', 'bulb', 'capacitor'].includes(k))) ||
      (spec.type === 'ray_optics' && !e.some((k) => k.endsWith('_lens') || k.endsWith('_mirror')))
    );
  }
  static render(raw: ImageSpec) {
    const spec = normalizeImageSpec(raw);
    requireSpec(
      spec && spec.type !== 'generic' && !this.incomplete(spec),
      'Incomplete or unsupported diagram',
    );
    const body = renderers[spec.type](spec);
    const title = spec.type.replace(/_/g, ' ');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 380" width="640" height="380" role="img" aria-label="${title}" font-family="Arial, sans-serif" stroke-linecap="round" stroke-linejoin="round"><title>${title}</title><rect width="640" height="380" fill="white"/>${body}</svg>`;
    return 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64');
  }
}

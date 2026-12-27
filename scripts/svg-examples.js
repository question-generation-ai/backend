// Run from the backend with node -r ts-node/register/transpile-only scripts/svg-examples.js
// Output is local only. No model credentials or network are needed.
const { ImageSpecRouter } = require('../src/services/imageSpecRouter.service');
const { HtmlPdfService } = require('../src/services/htmlPdf.service');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const cases = [
  [
    'Read the slope of the line.',
    'coordinate_graph',
    ['grid', 'line', 'point'],
    ['P'],
    { coefficients: [2, 1], points: [[1, 3]] },
  ],
  [
    'Find the equivalent resistance.',
    'circuit',
    ['battery', 'resistor', 'resistor', 'parallel_branch', 'ammeter', 'voltmeter'],
    ['12 V', '6 Ω', '3 Ω'],
  ],
  [
    'Name the force perpendicular to the surface.',
    'force_diagram',
    ['block', 'inclined_plane', 'normal_force', 'weight', 'friction', 'tension'],
    ['N', 'W', 'f', 'T'],
    { incline: 25 },
  ],
  ['Which vertex has a right angle?', 'geometry', ['right_triangle'], ['A', 'B', 'C'], { legs: [4, 3] }],
  [
    'Describe the image formed by the lens.',
    'ray_optics',
    ['convex_lens', 'object_arrow', 'incident_ray', 'refracted_ray', 'image_arrow', 'focus'],
    [],
  ],
  [
    'Name the labelled structures.',
    'cell_diagram',
    ['cell_wall', 'cell_membrane', 'nucleus', 'mitochondrion', 'chloroplast', 'vacuole', 'cytoplasm'],
    ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
  ],
  [
    'Identify the two marked wave quantities.',
    'wave',
    ['transverse_wave', 'baseline', 'amplitude_marker', 'wavelength_marker'],
    ['X', 'Y'],
  ],
  [
    'Count the shared pairs of electrons.',
    'molecular',
    ['bond_double', 'central_atom', 'terminal_atom'],
    ['O', 'C', 'O'],
    { bonds: [2, 2] },
  ],
];
async function main() {
  const dir = process.argv[2] || require('node:os').tmpdir();
  const tiles = [],
    questions = [];
  for (const [i, [question, type, elements, labels, data]] of cases.entries()) {
    const imageUrl = ImageSpecRouter.render({ type, elements, labels, data });
    const svg = Buffer.from(imageUrl.split(',')[1], 'base64');
    const input = await sharp(svg).resize(416, 247).png().toBuffer();
    tiles.push({ input, left: 10 + (i % 2) * 426, top: 10 + Math.floor(i / 2) * 257 });
    questions.push({ question, imageUrl, type: 'short-answer', marks: 2 });
  }
  await sharp({ create: { width: 862, height: 1038, channels: 3, background: '#dce5eb' } })
    .composite(tiles)
    .png()
    .toFile(path.join(dir, 'sikhsha-diagrams.png'));
  const pdf = await HtmlPdfService.generateQuestionPDF(questions, {
    subject: 'Science and Mathematics',
    customTitle: 'Diagram practice',
    duration: '30 minutes',
  });
  fs.writeFileSync(path.join(dir, 'sikhsha-diagrams.pdf'), pdf);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

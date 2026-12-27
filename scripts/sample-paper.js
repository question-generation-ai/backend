// Run with node -r ts-node/register/transpile-only scripts/sample-paper.js
const fs = require('node:fs');
const { HtmlPdfService: pdf } = require('../src/services/htmlPdf.service');
const options = {
  subject: 'Physics',
  classLevel: 'XII',
  session: '2026–27',
  chapter: 'Electrostatic Potential',
  duration: '1 hour',
  customTitle: 'Chapter Test',
};
const diagram =
  '<svg xmlns="http://www.w3.org/2000/svg" width="390" height="76"><path stroke="black" d="M35 32H355"/><circle cx="35" cy="32" r="6"/><circle cx="355" cy="32" r="6"/><circle cx="195" cy="32" r="4" fill="white" stroke="black"/><g text-anchor="middle" font-family="Arial" font-size="13"><text x="35" y="17">+2 nC</text><text x="355" y="17">−2 nC</text><text x="195" y="17">P</text><text x="115" y="57">10 cm</text><text x="275" y="57">10 cm</text></g></svg>';
const questions = [
  [
    'Which quantity has the same SI unit as electric potential?',
    'Energy per unit charge',
    ['Force', 'Energy per unit charge', 'Field strength', 'Power'],
  ],
  [
    'A 3 C charge gains 12 J of potential energy. What is the potential difference?',
    '4 V',
    ['3 V', '4 V', '9 V', '36 V'],
  ],
  [
    'At a point on an equipotential surface, the electric field is directed',
    'Normal to the surface',
    [
      'Along the surface',
      'Normal to the surface',
      'Along the direction of motion',
      'Always towards the origin',
    ],
  ],
  [
    'Which expression gives the potential at distance r from an isolated point charge Q?',
    'kQ/r',
    ['kQr', 'kQ/r', 'kQ/r²', 'kQ²/r'],
  ],
  [
    'A proton is released from rest in an electric field. Its electric potential energy initially',
    'Decreases',
    ['Increases', 'Decreases', 'Stays constant', 'Is infinite'],
  ],
  [
    'A negative point charge produces a potential of −8 V at a distance of 2 m. What is the potential at 4 m?',
    '−4 V',
    ['−16 V', '−2 V', '−4 V', '4 V'],
  ],
  [
    'Why can two distinct equipotential surfaces never intersect? State what an intersection would imply.',
    'A single point cannot have two different values of potential.',
  ],
  [
    'A 2 μC charge moves from 30 V to 10 V. Calculate the work done by the electric field and state whether its potential energy increases or decreases.',
    '40 μJ. The potential energy decreases.',
  ],
  [
    'The two charges shown below are fixed in air. Calculate the potential at P and the work done in bringing a test charge from infinity to P. Is the electric field at P zero? Explain.',
    'The potential and work are zero. The fields add in the direction of the negative charge.',
  ],
  [
    'A conducting sphere of radius 0.20 m is held at 450 V. Determine its charge and the potential at a point 0.60 m from its centre. Take k = 9 × 10⁹ N m² C⁻².',
    '10 nC and 150 V.',
  ],
  [
    'A student maps three parallel equipotential lines labelled 10 V, 20 V and 30 V. The first two lines are 2 cm apart and the next two are 5 cm apart.\n(i) Determine the average field strength in each region.\n(ii) State the field direction and explain where a proton experiences the greater force.',
    '500 V/m and 200 V/m, towards lower potential. The force is greater in the first region.',
  ],
  [
    'Two point charges +Q and +Q are separated by a distance 2a.\n(i) Derive the potential at a point on the perpendicular bisector a distance x from the midpoint.\n(ii) Use your result to find the work done by an external agent in bringing a charge q slowly from infinity to the midpoint.\n(iii) Explain how both results change if one source charge is replaced by −Q.',
    'V = 2kQ/√(a² + x²). Work = 2kQq/a. With opposite charges both values vanish.',
  ],
].map(([question, answer, options], i) => ({
  question,
  answer,
  options,
  type:
    i < 6
      ? 'multiple-choice'
      : i < 8
        ? 'short-answer'
        : i < 10
          ? 'analytical'
          : i === 10
            ? 'case-study'
            : 'long-answer',
  marks: i < 6 ? 1 : i < 8 ? 2 : i < 10 ? 3 : i === 10 ? 4 : 5,
  imageUrl: i === 8 ? 'data:image/svg+xml;base64,' + Buffer.from(diagram).toString('base64') : undefined,
}));
(async () => {
  for (const [name, fn] of [
    ['paper', 'generateQuestionPDF'],
    ['key', 'generateAnswerKeyPDF'],
  ])
    fs.writeFileSync('sample-' + name + '.pdf', await pdf[fn](questions, options));
})();

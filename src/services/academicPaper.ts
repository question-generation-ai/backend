// Source for the question service and the offline mobile print bundle.
export interface QuestionData {
  question: string;
  type?: string;
  options?: string[];
  marks?: number;
  correct_answer?: unknown;
  answer?: unknown;
  explanation?: string;
  hint?: string;
  imageUrl?: string;
  imageMetadata?: any;
  difficulty_score?: number;
  subject?: string;
  chapter?: string;
  common_mistakes?: string[];
}

export interface PDFOptions {
  title?: string;
  subject?: string;
  chapter?: string;
  difficulty?: string;
  includeAnswers?: boolean;
  includeExplanations?: boolean;
  customTitle?: string;
  schoolName?: string;
  examDate?: string;
  duration?: string;
  maxMarks?: string | number;
  classLevel?: string;
  session?: string;
  instructions?: string[];
}

export const escapeText = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const paperCss = `
@page {size:A4; margin:12mm 17mm 18mm}
*{box-sizing:border-box}
body{margin:0;color:#141414;background:white;font:11.5pt/1.42 "Times New Roman","Noto Serif",serif;overflow-wrap:anywhere}
.running,.facts{display:flex;justify-content:space-between;align-items:baseline;gap:12pt}
.running{font:9pt Arial,sans-serif;letter-spacing:.35pt;text-transform:uppercase;border-bottom:1.35pt solid;padding-bottom:5pt}
.running span:last-child{text-align:right}
h1,h2,h3,.running,.facts,.head{break-after:avoid}
h1{font:bold 18pt/1.2 "Times New Roman",serif;margin:7pt 0 2pt;text-align:center}
.sub{text-align:center;font-size:13pt}
.topic{font:bold 10.5pt/1.35 Arial,sans-serif;text-align:center;margin:5pt 0 8pt}
.facts,.meta,.header-meta{font-size:11pt;border-block:.7pt solid #444;padding:4pt 2pt}
h2{font:bold 12pt/1.25 Arial,sans-serif;text-align:center;text-transform:uppercase;letter-spacing:.4pt;margin:12pt 0 7pt}
h3{font-size:13pt;margin:10pt 0 4pt}
ol,ul{padding-left:17pt;margin:4pt 0 8pt}
li{margin:1.5pt 0;break-inside:avoid}
.guide{font-size:10.5pt;break-inside:avoid}
.item,.opening,figure,.choices,.solution{break-inside:avoid}
.item{margin:0 0 9pt}
.stem{position:relative;padding-right:18pt;white-space:pre-line;text-wrap:pretty;orphans:2;widows:2}
.mark{position:absolute;right:0;top:1pt;font:bold 10pt Arial,sans-serif}
.choices{display:grid;gap:3pt 14pt;margin:4pt 0 0 16pt;grid-template-columns:repeat(2,minmax(0,1fr))}
.choices.short{grid-template-columns:repeat(4,minmax(0,1fr))}
.choices.long{grid-template-columns:1fr}
.choice{padding-left:15pt;text-indent:-15pt}
figure{margin:6pt auto;text-align:center}
img{max-width:100%;max-height:62mm;object-fit:contain}
.solution{margin:5pt 0 0 16pt;padding-left:9pt;border-left:1.4pt solid #333;white-space:pre-line}
.solution div+div{margin-top:3pt}
.end{text-align:center;font-style:italic;margin:15pt 0 0;break-before:avoid}
.key{break-before:page}
`;

const labels: Record<string, string> = {
  'multiple-choice': 'Multiple choice',
  'true-false': 'True or false',
  'fill-in-the-blank': 'Fill in the blanks',
  'short-answer': 'Short answer',
  'long-answer': 'Long answer',
  'reasoning-based': 'Reasoning',
  'application-based': 'Application',
  analytical: 'Analysis',
  'case-study': 'Case study',
  'problem-solving': 'Problem solving',
};
const e = escapeText;
const validMarks = (q: QuestionData) =>
  typeof q.marks === 'number' && q.marks > 0 && Number.isFinite(q.marks);

function item(q: QuestionData, number: number, o: PDFOptions, key: boolean) {
  const choices = Array.isArray(q.options)
    ? q.options.map((v, i) =>
        String(v).replace(new RegExp('^\\s*\\(?' + String.fromCharCode(97 + i) + '[).:]\\s+', 'i'), ''),
      )
    : [];
  const length = Math.max(0, ...choices.map((v) => v.length));
  const image = q.imageUrl;
  const diagram =
    image && /^data:image\/(svg\+xml|png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(image)
      ? '<figure><img alt="Question diagram" src="' + image + '"></figure>'
      : '';
  const answer = q.answer ?? q.correct_answer;
  const solution = [
    (key || o.includeAnswers) &&
      '<div><b>Answer.</b> ' + e(answer === '' || answer == null ? 'Not provided' : answer) + '</div>',
    (key || o.includeExplanations) &&
      q.explanation &&
      '<div><b>Explanation.</b> ' + e(q.explanation) + '</div>',
    key && q.hint && '<div><b>Hint.</b> ' + e(q.hint) + '</div>',
  ]
    .filter(Boolean)
    .join('');
  const options =
    choices.length && !key
      ? '<div class="choices ' +
        (length <= 18 ? 'short' : length > 78 ? 'long' : '') +
        '">' +
        choices
          .map((v, i) => '<div class="choice">(' + String.fromCharCode(97 + i) + ') ' + e(v) + '</div>')
          .join('') +
        '</div>'
      : '';
  return (
    '<article class="item"><div class="stem"><b>' +
    number +
    '.</b> ' +
    e(q.question) +
    (validMarks(q) ? '<span class="mark">' + q.marks + '</span>' : '') +
    '</div>' +
    diagram +
    options +
    (solution ? '<div class="solution">' + solution + '</div>' : '') +
    '</article>'
  );
}

export function paperBody(questions: QuestionData[], o: PDFOptions, key = false) {
  if (!questions.length) throw new Error('No questions to print');
  const groups = new Map<string, QuestionData[]>();
  for (const q of questions) {
    const type = q.type || 'questions';
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type)!.push(q);
  }
  const subject = o.subject || questions[0].subject || 'Assessment';
  const title = o.customTitle || o.title || 'Chapter Test';
  const level = o.classLevel?.replace(/^class\s*/i, '');
  const right = [level && 'Class ' + level, o.session && 'Session ' + o.session, o.examDate]
    .filter(Boolean)
    .join('  |  ');
  const marks =
    o.maxMarks ||
    (questions.every(validMarks) ? questions.reduce((n, q) => n + q.marks!, 0) : undefined);
  const facts = [
    marks ? '<b>Maximum Marks:</b> ' + e(marks) : '<b>Questions:</b> ' + questions.length,
    o.duration ? '<b>Time Allowed:</b> ' + e(o.duration) : '<b>Sections:</b> ' + groups.size,
  ];
  const instructions = o.instructions?.length
    ? o.instructions
    : [
        'This paper contains ' +
          questions.length +
          ' question' +
          (questions.length === 1 ? '' : 's') +
          ' in ' +
          groups.size +
          ' section' +
          (groups.size === 1 ? '' : 's') +
          '.',
        'Write the question number clearly before each answer.',
        ...(questions.some((q) => q.options?.length)
          ? ['For questions with options, indicate your chosen answer clearly.']
          : []),
      ];
  let number = 0;
  const sections = Array.from(groups, ([type, items], index) => {
    const same = items.every((q) => validMarks(q) && q.marks === items[0].marks);
    const detail = same
      ? '(' + items.length + ' × ' + items[0].marks + ' = ' + items.length * items[0].marks! + ')'
      : Object.prototype.hasOwnProperty.call(labels, type)
        ? labels[type]
        : type.replace(/-/g, ' ');
    const heading = '<h2>Section ' + String.fromCharCode(65 + index) + ' &nbsp; ' + e(detail) + '</h2>';
    return (
      '<section><div class="opening">' +
      heading +
      item(items[0], ++number, o, key) +
      '</div>' +
      items
        .slice(1)
        .map((q) => item(q, ++number, o, key))
        .join('') +
      '</section>'
    );
  }).join('');
  return (
    '<header class="head"><div class="running"><span>' +
    e(o.schoolName || subject) +
    '</span><span>' +
    e(right || (key ? 'Answer key' : 'Question paper')) +
    '</span></div><h1>' +
    e(subject) +
    '</h1><div class="sub">' +
    e(key ? 'Answer Key' : title) +
    '</div><div class="topic">' +
    e([key && o.customTitle, o.chapter].filter(Boolean).join(' · ')) +
    '</div><div class="facts"><span>' +
    facts.join('</span><span>') +
    '</span></div></header>' +
    (key
      ? ''
      : '<div class="guide"><h2>General Instructions</h2><ol>' +
        instructions.map((v) => '<li>' + e(v) + '</li>').join('') +
        '</ol></div>') +
    sections +
    '<div class="end">– End of ' +
    (key ? 'Answer Key' : 'Question Paper') +
    ' –</div>'
  );
}

export function printHtml(body: string, css = '') {
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><style>' +
    paperCss +
    css +
    '</style></head><body>' +
    body +
    '</body></html>'
  );
}

const handoutCss = `
h1{margin:12pt 0}
h2{text-align:left;font-size:12pt;margin-top:16pt}
h4{font:bold 10pt Arial,sans-serif;margin:8pt 0 3pt;break-after:avoid}
p{margin:4pt 0 7pt;orphans:3;widows:3}
.meta,.header-meta{text-align:center;margin-bottom:10pt}
.topic{font:inherit;text-align:left;margin:12pt 0}
.topic-meta,.chapter-meta,.label{font:9pt Arial,sans-serif;letter-spacing:.3pt}
.slide{break-inside:avoid;padding:12pt 0;border-bottom:.6pt solid #888}
.slide h2{font:bold 15pt "Times New Roman",serif;text-transform:none;margin:4pt 0 7pt}
.body{white-space:pre-line}
.columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12pt}
aside{border-left:1.4pt solid;padding-left:10pt;margin-top:8pt;white-space:pre-line}
.footer{margin-top:18pt;border-top:.6pt solid #999;padding-top:6pt;font:9pt Arial,sans-serif}
`;

export function handout(kind: string, title: string, body: string) {
  return printHtml(
    '<div class="running"><span>' +
      e(kind) +
      '</span><span>Teaching material</span></div><h1>' +
      e(title) +
      '</h1>' +
      body,
    handoutCss,
  );
}

interface PrintSlide {
  title?: string;
  content?: string;
  headline?: string;
  objective?: string;
  speakerNotes?: string;
  slideType?: string;
  bloom_level?: string;
  comparison?: { leftTitle: string; rightTitle: string; leftItems: string[]; rightItems: string[] };
  cards?: { tag?: string; title: string; description: string }[];
  stat?: { value: unknown; label: string; subtext?: string };
  callout?: { title: string; text: string };
}

export function deckHandout(title: string, slides: PrintSlide[], subject = '', grade = '') {
  const list = (items: string[]) =>
    '<ul>' + (items || []).map((x) => '<li>' + e(x) + '</li>').join('') + '</ul>';
  const line = (label: string, value: unknown) =>
    value ? '<aside><b>' + e(label) + '</b> ' + e(value) + '</aside>' : '';
  const meta = [subject, grade && 'Grade ' + grade, slides.length + ' slides']
    .filter(Boolean)
    .join('  ·  ');
  return handout(
    'Lesson handout',
    title,
    '<div class="meta">' +
      e(meta) +
      '</div>' +
      slides
        .map((s, i) => {
          const c = s.comparison;
          const label = ['Slide ' + (i + 1), s.slideType, s.bloom_level].filter(Boolean).join('   /   ');
          return (
            '<section class="slide"><div class="label">' +
            e(label) +
            '</div><h2>' +
            e(s.title) +
            '</h2>' +
            (s.headline ? '<p><i>' + e(s.headline) + '</i></p>' : '') +
            '<div class="body">' +
            e(s.content) +
            '</div>' +
            (c
              ? '<div class="columns"><div><b>' +
                e(c.leftTitle) +
                '</b>' +
                list(c.leftItems) +
                '</div><div><b>' +
                e(c.rightTitle) +
                '</b>' +
                list(c.rightItems) +
                '</div></div>'
              : '') +
            (s.cards || [])
              .map((x) => line([x.tag, x.title].filter(Boolean).join(' · '), x.description))
              .join('') +
            (s.stat
              ? line(String(s.stat.value), [s.stat.label, s.stat.subtext].filter(Boolean).join(' · '))
              : '') +
            (s.callout ? line(s.callout.title, s.callout.text) : '') +
            line('Objective.', s.objective) +
            line('Speaker notes.', s.speakerNotes) +
            '</section>'
          );
        })
        .join(''),
  );
}

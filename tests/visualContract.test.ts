// These fixtures test SVG rendering and provider retries in isolation.
jest.mock('../src/services/academicValidation',()=>({
  ...jest.requireActual('../src/services/academicValidation'),
  moderate:jest.fn(async()=>[]),
}))
import request from 'supertest';
import logger from '../src/utils/logger';
import app from '../src/app';
import { EnhancedPromptsService } from '../src/services/enhancedPrompts.service';
import { ImageSpecRouter } from '../src/services/imageSpecRouter.service';
import { ImageSpec } from '../src/types/imageSpec';
import {
  normalizeQuestionVisualContract,
  processQuestionsWithImages,
} from '../src/services/question.service';

jest.mock('../src/utils/logger', () => ({
  __esModule: true,
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

jest.mock('../src/services/ai.service', () => ({
  GeminiAIService: {
    generateContent: jest.fn(),
  },
}));

jest.mock('../src/services/openai.service', () => ({
  OpenAIService: {
    generateContent: jest.fn(),
  },
}));

jest.mock('../src/services/questionValidator.service', () => ({
  QuestionValidatorService: {
    validate: jest.fn().mockImplementation(async (question: any) => ({
      isValid: !question?.invalid,
      score: 0.92,
      issues: [],
      metrics: {
        clarity: 0.9,
        difficulty: 0.9,
        pedagogicalValue: 0.9,
        technicalCorrectness: 0.9,
      },
    })),
    getSummary: jest.fn(() => 'ok'),
  },
}));

jest.mock('../src/services/qualityMonitoring.service', () => ({
  QualityMonitoringService: {
    trackQuestionQuality: jest.fn().mockResolvedValue(undefined),
  },
}));

const { GeminiAIService } = jest.requireMock('../src/services/ai.service') as {
  GeminiAIService: { generateContent: jest.Mock };
};

function decodeSvg(dataUrl: string): string {
  return Buffer.from(dataUrl.replace(/^data:image\/svg\+xml;base64,/, ''), 'base64').toString('utf8');
}

describe('visual contract prompt requirements', () => {
  it('requires the structured contract, examples, and type-specific token guidance in the prompt', () => {
    const prompt = EnhancedPromptsService.buildAdvancedPrompt({
      subject: 'Physics',
      chapter: 'Laws of Motion',
      difficulty: 'medium',
      type: 'multiple-choice',
      count: 2,
    });

    expect(prompt).toContain('"needs_image": boolean');
    expect(prompt).toContain('"image_spec": null | {');
    expect(prompt).toContain('force_diagram: ["block"');
    expect(prompt).toContain('circuit: ["battery"');
    expect(prompt).toContain('coordinate_graph: ["x_axis"');
    expect(prompt).toContain('Pure numerical force question with all magnitudes stated in text -> needs_image: false');
    expect(prompt).toContain('Pure numerical circuit question using Ohm\'s law with no topology ambiguity -> needs_image: false');
    expect(prompt).toContain('Pure numerical cell-function question asking the function of mitochondria -> needs_image: false');
    expect(prompt).toContain('Pure numerical function question asking the value of f(2) from an explicit formula -> needs_image: false');
    expect(prompt).toContain('Geometry question that depends on a triangle or circle figure -> needs_image: true');
    expect(prompt).toContain('Graph-reading question that depends on axes, curve shape, or plotted points -> needs_image: true');
    expect(prompt).toContain('Circuit topology question that depends on series_branch or parallel_branch layout -> needs_image: true');
    expect(prompt).toContain('Ray path question through a mirror or lens -> needs_image: true');
    expect(prompt).toContain('Force-resolution question that depends on angled or component forces -> needs_image: true');
  });
});

describe('normalizeQuestionVisualContract', () => {
  it('preserves explicit no-image items', () => {
    const question = normalizeQuestionVisualContract({
      question: 'Calculate the net force on the block.',
      correct_answer: '10 N',
      explanation: 'Use F = ma.',
      difficulty_score: 2,
      needs_image: false,
      image_spec: null,
    });

    expect(question.needs_image).toBe(false);
    expect(question.image_spec).toBeNull();
  });

  it('keeps a valid image spec', () => {
    const question = normalizeQuestionVisualContract({
      question: 'Find the current in the circuit shown.',
      correct_answer: '2 A',
      explanation: 'Use Ohm’s law.',
      difficulty_score: 3,
      needs_image: true,
      image_spec: {
        type: 'circuit',
        elements: ['battery', 'resistor', 'wire_loop'],
        labels: ['12V', '6Ω'],
      },
    });

    expect(question.needs_image).toBe(true);
    expect(question.image_spec).toEqual({
      type: 'circuit',
      elements: ['battery', 'resistor', 'wire_loop'],
      labels: ['12V', '6Ω'],
    });
  });

  it('defaults malformed image specs to no image without dropping the question', () => {
    const question = normalizeQuestionVisualContract({
      question: 'Calculate the net force on the block.',
      correct_answer: '10 N',
      explanation: 'Use F = ma.',
      difficulty_score: 2,
      needs_image: true,
      image_spec: {
        type: 'force_diagram',
        elements: ['block', 'surface'],
        labels: 'invalid',
      },
    });

    expect(question.question).toBe('Calculate the net force on the block.');
    expect(question.needs_image).toBe(false);
    expect(question.image_spec).toBeNull();
  });

  it('defaults missing needs_image to false even when image_spec is present', () => {
    const question = normalizeQuestionVisualContract({
      question: 'Read the graph and identify the slope.',
      correct_answer: '2',
      explanation: 'Rise over run.',
      difficulty_score: 3,
      image_spec: {
        type: 'coordinate_graph',
        elements: ['x_axis', 'y_axis', 'line'],
        labels: ['(2,4)'],
      },
    });

    expect(question.needs_image).toBe(false);
    expect(question.image_spec).toBeNull();
  });

  it('rejects unknown or vague element tokens with safe defaults', () => {
    const question = normalizeQuestionVisualContract({
      question: 'Interpret the circuit.',
      correct_answer: 'Series',
      explanation: 'The resistor is on the only path.',
      difficulty_score: 3,
      needs_image: true,
      image_spec: {
        type: 'circuit',
        elements: ['battery', 'diagram of a resistor in a neat circuit'],
        labels: ['12V'],
      },
    });

    expect(question.needs_image).toBe(false);
    expect(question.image_spec).toBeNull();
  });
});

describe('ImageSpecRouter', () => {
  const validSpecs: ImageSpec[] = [
    { type: 'force_diagram', elements: ['block', 'surface', 'weight'], labels: ['W'] },
    { type: 'circuit', elements: ['battery', 'resistor', 'wire_loop'], labels: ['12V'] },
    { type: 'coordinate_graph', elements: ['x_axis', 'y_axis', 'line'], labels: [], data:{coefficients:[1,2]} },
    { type: 'geometry', elements: ['triangle', 'angle_marker'], labels: ['A', 'B', 'C'] },
    { type: 'wave', elements: ['baseline', 'transverse_wave', 'amplitude_marker'], labels: ['A'] },
    { type: 'molecular', elements: ['central_atom', 'bond_single', 'terminal_atom'], labels: ['H', 'O'] },
    { type: 'cell_diagram', elements: ['cell_wall', 'nucleus', 'chloroplast'], labels: ['Nucleus'] },
    { type: 'ray_optics', elements: ['convex_lens', 'incident_ray', 'object_arrow'], labels: ['F'] },

  ];

  it('renders a deterministic SVG data URL for each supported type', () => {
    for (const spec of validSpecs) {
      const image = ImageSpecRouter.render(spec);
      expect(image.startsWith('data:image/svg+xml;base64,')).toBe(true);
    }
  });

  it('draws only the requested force arrows', () => {
    const image = ImageSpecRouter.render({
      type: 'force_diagram',
      elements: ['block', 'surface', 'weight'],
      labels: ['W'],
    });
    const svg = decodeSvg(image);

    expect(svg).toContain('M320 187L320 304');
    expect(svg).not.toContain('M320 187L320 70');
    expect(svg).not.toContain('M320 187L203 187');
  });

  it('varies the circuit renderer with the spec instead of a generic template', () => {
    const series = decodeSvg(ImageSpecRouter.render({
      type: 'circuit',
      elements: ['battery', 'resistor', 'wire_loop'],
      labels: ['12V'],
    }));
    const parallel = decodeSvg(ImageSpecRouter.render({
      type: 'circuit',
      elements: ['battery', 'resistor', 'wire_loop', 'parallel_branch', 'ammeter'],
      labels: ['12V'],
    }));

    expect(series).not.toEqual(parallel);
    expect(parallel).toContain('>A</text>');
  });

  it('varies the coordinate graph renderer with the spec', () => {
    const lineGraph = decodeSvg(ImageSpecRouter.render({
      type: 'coordinate_graph',
      elements: ['x_axis', 'y_axis', 'line', 'point'],
      labels: ['P'], data:{coefficients:[2,0],points:[[1,2]]},
    }));
    const parabolaGraph = decodeSvg(ImageSpecRouter.render({
      type: 'coordinate_graph',
      elements: ['x_axis', 'y_axis', 'parabola'],
      labels: [],data:{coefficients:[1,0,0]},
    }));

    expect(lineGraph).not.toEqual(parabolaGraph);
    expect(parabolaGraph).toContain('Q320 945 470 -555');
  });

  it('rejects incomplete specs rather than printing a placeholder', () => {
    expect(()=>ImageSpecRouter.render({
      type: 'circuit',
      elements: ['battery'],
      labels: ['12V'],
    })).toThrow('Incomplete');
    expect(()=>ImageSpecRouter.render({type:'generic',elements:['generic_object'],labels:[]})).toThrow();
  });
});

describe('processQuestionsWithImages', () => {
  it('adds compatibility fields only when the normalized spec requires an image', async () => {
    const results = await processQuestionsWithImages(
      [
        {
          question: 'Calculate the net force on a 5 kg block.',
          correct_answer: '10 N',
          explanation: 'F = ma',
          difficulty_score: 2,
          needs_image: false,
          image_spec: null,
        },
        {
          question: 'In the given circuit, find the current.',
          correct_answer: '2 A',
          explanation: 'Use Ohm’s law.',
          difficulty_score: 3,
          needs_image: true,
          image_spec: {
            type: 'circuit',
            elements: ['battery', 'resistor', 'wire_loop'],
            labels: ['12V', '6Ω'],
          },
        },
      ],
      { subject: 'Physics', chapter: 'Current Electricity', enableVisuals: true }
    );

    expect(results[0].imageUrl).toBeUndefined();
    expect(results[1].imageUrl).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(results[1].imageMetadata).toMatchObject({
      type: 'circuit',
      source: 'deterministic-svg',
      spec: {
        type: 'circuit',
        elements: ['battery', 'resistor', 'wire_loop'],
        labels: ['12V', '6Ω'],
      },
    });
    expect(results[1].visualContent).toMatchObject({
      type: 'circuit',
      generationType: 'deterministic-svg',
    });
  });

  it('logs and leaves the question intact when rendering fails', async () => {
    const renderSpy = jest.spyOn(ImageSpecRouter, 'render').mockImplementationOnce(() => {
      throw new Error('boom');
    });

    const [result] = await processQuestionsWithImages(
      [
        {
          question: 'Interpret the ray path.',
          correct_answer: 'Real image',
          explanation: 'Use the focal construction.',
          difficulty_score: 3,
          needs_image: true,
          image_spec: {
            type: 'ray_optics',
            elements: ['convex_lens', 'incident_ray', 'object_arrow'],
            labels: ['F'],
          },
        },
      ],
      { subject: 'Physics', chapter: 'Ray Optics', enableVisuals: true }
    );

    expect(result.question).toBe('Interpret the ray path.');
    expect(result.imageUrl).toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('SVG render failed for type ray_optics'));

    renderSpy.mockRestore();
  });
});

describe('generation endpoint integration', () => {
  beforeEach(() => {
    GeminiAIService.generateContent.mockReset();
  });

  it('does not attach an image to a pure calculation question even with physics keywords', async () => {
    GeminiAIService.generateContent.mockResolvedValue({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify([
                  {
                    question: 'A 5 kg block accelerates at 2 m/s². Calculate the force.',
                    type: 'multiple-choice',
                    options: ['5 N', '10 N', '15 N', '20 N'],
                    correct_answer: '10 N',
                    explanation: 'Use F = ma.',
                    difficulty_score: 2,
                    needs_image: false,
                    image_spec: null,
                  },
                ]),
              },
            ],
          },
        },
      ],
    });

    const response = await request(app)
      .post('/api/v1/questions/generate')
      .send({
        subject: 'Physics',
        chapter: 'Laws of Motion',
        difficulty: 'medium',
        type: 'multiple-choice',
        count: 1,
      });

    expect(response.status).toBe(200);
    expect(response.body.questions).toHaveLength(1);
    expect(response.body.questions[0].needs_image).toBe(false);
    expect(response.body.questions[0].image_spec).toBeNull();
    expect(response.body.questions[0].imageUrl).toBeUndefined();
  });

  it('returns the same structured contract on /generate-visual and renders deterministic circuit SVGs', async () => {
    GeminiAIService.generateContent.mockResolvedValue({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify([
                  {
                    question: 'Compare the current in the parallel branches of the circuit shown.',
                    type: 'multiple-choice',
                    options: ['Equal', 'Left is greater', 'Right is greater', 'Zero'],
                    correct_answer: 'Equal',
                    explanation: 'Parallel branches share the same potential difference.',
                    difficulty_score: 3,
                    needs_image: true,
                    image_spec: {
                      type: 'circuit',
                      elements: ['battery', 'resistor', 'wire_loop', 'parallel_branch'],
                      labels: ['12V'],
                    },
                  },
                ]),
              },
            ],
          },
        },
      ],
    });

    const response = await request(app)
      .post('/api/v1/questions/generate-visual')
      .send({
        subject: 'Physics',
        chapter: 'Current Electricity',
        difficulty: 'medium',
        type: 'multiple-choice',
        count: 1,
      });

    expect(response.status).toBe(200);
    expect(response.body.questions).toHaveLength(1);
    expect(response.body.questions[0]).toMatchObject({
      needs_image: true,
      image_spec: {
        type: 'circuit',
        elements: ['battery', 'resistor', 'wire_loop', 'parallel_branch'],
        labels: ['12V'],
      },
      imageMetadata: {
        type: 'circuit',
        source: 'deterministic-svg',
      },
    });
    expect(response.body.questions[0].imageUrl).toMatch(/^data:image\/svg\+xml;base64,/);
  });
});

describe('mixed exports', () => {
  const paper = {
    subject: 'Physics', chapter: 'Motion', difficulty: 'medium',
    questionTypes: [{ type: 'short-answer', count: 1 }],
    questions: [{ type: 'short-answer', question: 'Name the unit of force.', answer: 'Newton',
      imageUrl: 'data:image/svg+xml;base64,PHN2Zy8+' }],
  };
  it('sends the same preview to both renderers without a provider call', async () => {
    const { HtmlPdfService } = await import('../src/services/htmlPdf.service');
    const ai = jest.requireMock('../src/services/ai.service').GeminiAIService.generateContent;
    ai.mockClear();
    const pdf = jest.spyOn(HtmlPdfService, 'generateQuestionPDF').mockResolvedValue(Buffer.from('paper'));
    const key = jest.spyOn(HtmlPdfService, 'generateAnswerKeyPDF').mockResolvedValue(Buffer.from('answers'));
    try {
      for (const suffix of ['pdf', 'answer-key']) {
        await request(app).post('/api/v1/questions/generate-mixed-' + suffix).send(paper).expect(200);
      }
      expect(pdf.mock.calls[0][0]).toEqual(paper.questions);
      expect(key.mock.calls[0][0]).toEqual(paper.questions);
      expect(ai).not.toHaveBeenCalled();
    } finally {
      pdf.mockRestore();
      key.mockRestore();
    }
  });
  it('rejects remote images in submitted exports', async () => {
    await request(app).post('/api/v1/questions/generate-mixed-pdf').send({
      ...paper, questions: [{ ...paper.questions[0], imageUrl: 'https://example.com/image' }],
    }).expect(400);
  });
});

describe('SVG studio and figure accuracy',()=>{
 const graph={type:'coordinate_graph',elements:['grid','line'],labels:[],data:{coefficients:[2,1]}}
 beforeEach(()=>GeminiAIService.generateContent.mockReset())
 it('renders bounded data without calling a provider and puts the line through the right endpoints',async()=>{
  const res=await request(app).post('/api/images/generate').send({image_spec:graph})
  expect(res.status).toBe(200)
  expect(res.body.data.generationType).toBe('deterministic-svg')
  expect(decodeSvg(res.body.data.imageUrl)).toContain('M170 465 L 470 -135')
  expect(GeminiAIService.generateContent).not.toHaveBeenCalled()
 })
 it('uses the text model only to get the specification',async()=>{
  GeminiAIService.generateContent.mockResolvedValueOnce({candidates:[{content:{parts:[{text:JSON.stringify(graph)}]}}]})
  const res=await request(app).post('/api/images/generate').send({questionContent:'Plot y=2x+1',subject:'Maths',preferredType:'ai'})
  expect(res.body.data.metadata.spec).toEqual(graph)
  expect(res.body.data.imageUrl).toMatch(/^data:image\/svg\+xml;base64,/)
 })
 it('refuses arbitrary expressions, unbounded data, and missing curve values',async()=>{
 for(const data of [{coefficients:[1e8,5]}, {fn:'x*x'},{}]){
  const r=await request(app).post('/api/images/generate').send({image_spec:{...graph,data}})
  expect(r.status).toBe(422)
 }
 expect(GeminiAIService.generateContent).not.toHaveBeenCalled()
 })
 it('escapes label markup without injecting active SVG nodes',()=>{
  const svg=decodeSvg(ImageSpecRouter.render({type:'geometry',elements:['triangle'],labels:['<script>','A&B']}))
  expect(svg).toContain('&lt;script&gt;')
  expect(svg).toContain('A&amp;B')
  expect(svg).not.toContain('<script>')
 })
 it('keeps all three parallel load values even if the model collapses repeated tokens',()=>{
  const svg=decodeSvg(ImageSpecRouter.render({type:'circuit',elements:['battery','parallel_branch','resistor'],labels:['12V','2Ω','3Ω','6Ω']}))
  for(const value of ['12V','2Ω','3Ω','6Ω'])expect(svg).toContain('>'+value+'</text>')
  expect(svg.match(/l6 -11/g)).toHaveLength(3)
  expect(svg).not.toContain('H540V80')
 })
 it('retries a circuit question with unsupported mixed topology before publishing',async()=>{
 const q={type:'multiple-choice',question:'Two resistors in parallel are connected in series with a third. Find the current.',options:['1','2','3','4'],correct_answer:'1',difficulty_score:3,needs_image:true,image_spec:{type:'circuit',elements:['battery','parallel_branch','resistor'],labels:['6 V','6 Ω','6 Ω']}}
 for(const question of [q,{...q,question:'Find the current in one branch of the parallel circuit shown.'}]){
 GeminiAIService.generateContent.mockResolvedValueOnce({candidates:[{content:{parts:[{text:JSON.stringify({questions:[question]})}]}}]})
 }
 const res=await request(app).post('/api/v1/questions/generate-visual').send({subject:'Physics',chapter:'Electricity',difficulty:'medium',type:'multiple-choice',count:1})
 expect(GeminiAIService.generateContent).toHaveBeenCalledTimes(2)
 expect(res.body.questions[0].question).toContain('one branch')
 })
 it('never uses a provider supplied URL or SVG when figures are disabled',async()=>{
 const [q]=await processQuestionsWithImages([{question:'No diagram',imageUrl:'https://example.org',visual:{svg:'<svg/>'},needs_image:true,image_spec:graph}],{enableVisuals:false})
 expect(q.needs_image).toBe(false)
 expect(q.imageUrl).toBeUndefined()
 expect(q.visual).toBeUndefined()
 })
})

describe('EDU diagram controls', () => {
  it('passes teacher instructions and requests an SVG only in vector mode', () => {
    const params = {
      subject: 'Physics', chapter: 'Electricity', difficulty: 'medium', type: 'multiple-choice',
      count: 1, visualStyle: 'vector', extraCommands: 'Compare two parallel loads.',
    };
    const prompt = EnhancedPromptsService.buildAdvancedPrompt(params);
    expect(prompt).toContain('Compare two parallel loads.');
    expect(prompt).toContain('At least one question');
    const off = EnhancedPromptsService.buildAdvancedPrompt({ ...params, enableVisuals: false });
    expect(off).toContain('Text-only questions');
    expect(off).not.toContain('At least one question');
  });

  it('retries a missing required visual instead of delivering a text-only result', async () => {
    const base = {
      type: 'multiple-choice', options: ['1','2','3','4'], correct_answer: '2',
      difficulty_score: 3, question: 'What is one plus one?', needs_image: false,
    };
    const graph = {
      ...base, question: 'Read the slope from the line shown.', needs_image: true,
      image_spec: { type: 'coordinate_graph', elements: ['grid','line'], labels: [], data: { coefficients: [2,1] } },
    };
    GeminiAIService.generateContent.mockReset();
    for (const q of [base, graph]) {
      GeminiAIService.generateContent.mockResolvedValueOnce({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: [q] }) }] } }],
      });
    }
    const res = await request(app).post('/api/v1/questions/generate').send({
      subject: 'Mathematics', chapter: 'Graphs', difficulty: 'medium', type: 'multiple-choice',
      count: 1, enableVisuals: true, visualStyle: 'vector',
    });
    expect(res.status).toBe(200);
    expect(GeminiAIService.generateContent).toHaveBeenCalledTimes(2);
    expect(res.body.questions[0].imageUrl).toMatch(/^data:image\/svg\+xml;base64,/);
  });
});

# Sikhsha question visuals | Audit and implementation plan

The generator already had a partial SVG pipeline. The separate image API still attempted templates, external generation and mock output. Graphs used fixed curves, wire loops shorted loads, concave and convex optics shared paths, bond order changed stroke thickness, and free-floating labels could be clipped or reveal internal tokens. Missing diagrams could slip through validation. The EDU web client reads imageUrl, visual and visualContent. PDF export reads imageUrl.

1. Keep the existing response fields. Introduce a bounded, typed description of the data needed to draw figures. Keep question text generation separate from rendering. No model-supplied markup or arbitrary expression evaluation.
2. Render scaled graphs, labelled geometry, forces, waves, circuit branches, optical rays, cells and simple structural formulae locally. Preserve monochrome legibility and include accessible names.
3. Route question generation, mixed papers, previews and the image API through the same renderer. Reject unsupported requests, retry figure-dependent generation with feedback and respect the visuals-off switch.
4. Exercise invalid input, malicious labels, actual vector geometry, provider independence, client metadata and A4 exports. Include a reproducible sample paper.
5. Before rollout, validate subject-specific diagrams with teachers. Track unsupported subjects and diagram rejection rates. Triage the default branch dependency alerts separately with install, build and deployment regression tests.

The broader EDU school plan remains a draft in EDU/docs/school-value-plan.md. No changes to the deployed services are part of this branch.

## Using the implemented branch

Open the question generator’s Diagrams page at /images. Choose a description to use Gemini text interpretation, or choose Edit SVG data for a local deterministic render. The preview uses the returned SVG as an image and offers a direct download. Existing stored images remain compatible with exports.

POST /api/images/generate accepts a description with subject and questionContent or a structured object like this.

```json
{"image_spec":{"type":"coordinate_graph","elements":["grid","line","point"],"labels":["P"],"data":{"coefficients":[2,1],"points":[[1,3]]}}}
```

The result contains a base64 SVG in data.imageUrl and the normalized input in data.metadata.spec. A structured request skips the model. Legacy preferredType values no longer select an image provider. The cost field covers rendering only. Description mode still consumes text model quota. For unsupported drawings the endpoint returns 422. Batch requests accept up to 20 entries with per-item errors.

Generate a contact sheet and A4 practice paper locally with `node -r ts-node/register/transpile-only scripts/svg-examples.js`. Pass an existing output directory as the final argument or use the OS temporary directory. Run `npm test -- --runInBand`, `npx tsc --noEmit` and `npm run audit:prompts` for verification.

The renderer supports one graph curve with labelled points, one basic geometry shape, up to three series or parallel circuit loads, block force diagrams, transverse and longitudinal waves, unbranched molecules and hexagonal rings, cell schematics, and thin optics at fixed object distance. Mixed circuits and arbitrary illustrations are outside this version. Diagrams remain subject to teacher review. Validation of the structure cannot prove the educational correctness of a question.

# Academic review of generated questions

EDU passes the selected board, class, subject, chapter and concepts to the generator. For web selections the API resolves the topic list against the local curriculum and rejects an inconsistent selection. Mobile can use the generator's ICSE topic names. Unsupported classes or boards require manual syllabus review. This is an alignment check against bundled data, not certification of the current board syllabus.

The generator checks four-option MCQs for duplicate choices, equivalent simple numbers and fractions, contradictory labels and ambiguous keys. It validates supported SVG specs and compares recognizable values, topology, shapes and plotted parameters with the stem. These checks inspect data, not rendered pixels.

A separate request to the selected provider sees the stem, options, diagram data and syllabus without the proposed key, explanation or self-rated difficulty. It solves MCQs, checks topic relevance and diagram consistency, and estimates cognitive demand from 1 to 5. A definite mismatch triggers replacement. Uncertain or unavailable reviews produce teacher warnings. The review uses the same model provider, so errors can be correlated. Estimated difficulty is not calibrated on student response data.

Each generation attempt can add one review call per batch. Up to two corrective generation attempts are allowed within the generation budget. Accepted items are retained when replacing failures. If the count falls short, check the warning and total before printing. QUESTION_REVIEW=off disables model review and produces a low-confidence warning.

Web and mobile show review reasons, requested and estimated difficulty, and a regeneration marker. Higher confidence means the implemented checks found no warning. Teachers should still verify the answers before releasing the paper. Student PDFs do not include the teacher review panel.

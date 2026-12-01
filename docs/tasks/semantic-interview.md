# Semantic analysis of interview replies

Let a tester answer in their own words and cover more than one interview detail in a single reply. The Vercel Function uses OpenAI to read the synthetic CV and offer, ask a question about a relevant gap, and plan the next question from the transcript. The browser validates the question sequence and controls persistence.

## Acceptance criteria

- The opening question addresses a relevant gap after reading the CV and offer. The provider receives the saved transcript and each new free-text reply and must check what is already answered across all sources before choosing another question.
- A confirmed reply can resolve several details, with exact excerpts from that reply. Five basic questions remain required, with up to three follow-ups for material gaps.
- Save plans and evidence locally so reload, import and report generation replay the same decisions. Keep skipped replies, hypothetical answers and older saves usable.
- When analysis is unavailable, continue with local rules. Use synthetic inputs only and keep credentials server-side. Exclude unrelated application text and profile fields.
- Review and run the repository verification gate. Exercise the opening question, a multi-topic response, unavailable analysis and a resumed conversation with synthetic data.
- For the GPT-6.1 Sol switch, use medium reasoning and verify that the protected Preview generates an opening and a follow-up that survives resuming the conversation.
- Show an hourglass beside the existing status while preparing the opening or next question. Keep it stationary when the browser requests reduced motion. Remove it when the operation completes or falls back.
- Keep earlier replies in the transcript for question selection. Show the candidate's verbatim answers in the completed transcript, with no separate quotation beneath the active question.
- Generate a short recruiter note for each substantive answer in the existing model response. Save a concrete description, verbatim evidence and a specific limitation. Render it in the employer report `/#/app/kandydaci/:id`, retain earlier transcripts and reject unsupported quotations.
- Show temporary technical unavailability for missing AI notes. Distinguish that from a completed analysis with too little information. In the employer report, let the recruiter request and approve an AI-generated A–D proposal grounded in the saved transcript and offer. Persist the proposal and keep earlier invitations and results readable. A failed request must be retryable.
- Show an hourglass and the expected wait for a test proposal. When the request is still in flight after one minute, show the long-wait message and retain the hourglass. Keep the reduced-motion treatment and clear the status when the attempt ends.

## Verification

The local review checked the request payload and the server-only key, question sequencing, grounded excerpts, saved plans, and compatibility with earlier drafts. The standard gate passed formatting, design-system checks, lint, type checks, 75 tests, baseline verification and the production build. The browser stage could not launch the Playwright-managed Chromium binary on this machine. All 46 journeys passed with the installed Chrome on the configured port.

The new browser journey uses a mocked Function. It exercises the opening question from the CV and offer, recognition across a free-text reply, the model-selected question after reload and continuity after a provider error. A live model quality check needs a Preview environment with an OpenAI project key.

Vercel built the protected Preview and included the Node.js function at `/api/interview-analysis`. An anonymous request there redirected to Vercel authentication. The existing public prototype returned HTTP 200. The Preview build uses the app source, assets and optional API. It excludes Git history and instructor materials.

On 2026-12-01, the first live invocation exposed a Node ESM resolution error for the extensionless server import. The route now uses the emitted `.js` import path. Native Node loaded the compiled route. The standard checks through build, 75 unit tests and all 46 journeys in installed Chrome passed after the import fix.

The secret is scoped to Preview. A browser check with the protected Preview and a real OpenAI response recognized five details in one synthetic reply, then showed a question about the missing rollout criterion. The first opening prompted a revision to the instructions for open-ended wording. The corrected Preview returned HTTP 200 with the model enabled. Its opening asked how the assistant's suitability for rollout was checked. The model identified four details from one reply and asked which criteria were used to compare its output with the consultant's response. Reloading and resuming restored the same question.

The GPT-6.1 Sol medium switch passed all 75 unit tests and 46 journeys in installed Chrome. The standard verification command passed through the build and required the Chrome fallback because the managed Playwright Chromium was absent. The protected Preview returned HTTP 200 with the model enabled. The opening question appeared in 4.7 seconds, and the next question appeared in 8.2 seconds. That next question asked how the candidate checked the effect of their instruction change, and it persisted after reload and resume.

The hourglass check holds the model response while asserting the opening and reply statuses. With standard motion it rotates, and with reduced motion it remains visible and stationary. It disappears after a result or fallback. All 75 unit tests and 46 Chrome journeys passed, and the protected Preview was visually checked while the real model was preparing questions at 390 px and 1280 px.

The active-question quote removal passed all 75 unit tests and 46 Chrome journeys. The browser regression confirms that the quote is absent before and after resuming and the answer remains in the completed transcript. On the protected Preview, the live model used a multi-topic synthetic reply that included conflicting payment dates and the follow-up rendered with no separate quotation.

The recruiter-note change passed all 75 unit tests and 46 Chrome journeys. Unit coverage confirms that an invented note quote is discarded while the next question remains available. The protected Preview test used a real GPT-6.1 Sol response for a synthetic before-and-after measurement. The report retained the sample sizes, timing metric, decrease from 10 to 7 minutes and a limitation. The exact quote was checked in the expanded details at 390 px and 1280 px. The note survived draft resume, application submission and reloading the employer report. The later skipped turns in that live browser test used mocked no-note results.

The AI test proposal and unavailable-note change passed 76 unit tests and all 46 journeys in installed Chrome. Browser coverage exercises a temporary report failure, a failed and retried proposal, persistence, approval, answering and fixed-key scoring. The first live proposal hit the general 25-second reply limit. The final Preview uses a dedicated 55-second provider limit for test generation. On that Preview, GPT-6.1 Sol returned two grounded A–D questions. After a reload, the recruiter approved the set and the candidate received one correct answer out of one answered question. The test used synthetic data and mocked skipped interview turns.

The test wait indicator passed 76 unit tests and all 46 journeys in installed Chrome. The browser test advances the clock past 60 seconds with a response pending, verifies the wording and hourglass in standard and reduced motion, and checks that the status clears on completion. The provider timeout for A–D is now 90 seconds and the Vercel function limit is 100 seconds. Both wait states were inspected on the protected Preview at 390 px with an advanced browser clock. The real model returned two questions, and approval and answering completed.

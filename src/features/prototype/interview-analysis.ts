import { z } from "zod";

export const replySchema = z.string().trim().min(1).max(2000);
export const interviewAnalysisPath = "/api/interview-analysis";
export const interviewAnalysisTimeoutMs = 25_000;
export const interviewTestExpectedMs = 60_000;
export const interviewTestTimeoutMs = 90_000;
export const interviewTopicIds = ["goal", "own", "ai", "effect", "limits"] as const;
const source = z.string().max(12000);
export const interviewSourcesSchema = z.object({
  cv: source,
  title: z.string().min(1).max(200),
  summary: source,
  description: source,
});

export const analysisDetails = {
  feasibility: "A pilot or example-based check that AI was suitable before rollout",
  missingInput: "What the model was instructed to do when required input was absent",
  ownChange: "A specific instruction or configuration change made personally by the speaker",
  contextSelection: "A concrete criterion for selecting inputs or source material for the model",
  sourceCheck: "How the team checked which source supported a model answer",
  testExamples: "How examples were selected to expose specific types of wrong answers",
  accuracyCheck: "A criterion or comparison used to decide if model output was correct",
  observedError: "A specific error the model actually made",
  errorFix: "A specific change actually made in response to a discovered model error",
  rolloutThreshold: "A criterion for which model mistakes would have ruled out rollout",
  changeCheck: "How the impact of the speaker's own instruction change was tested",
  dataLimits: "A technique used to limit sensitive information sent to the model",
  testSeparation:
    "How final evaluation examples were kept separate from examples used to make changes",
  monitoring: "How degradation in the model's answers was detected after launch",
} as const;

export type AnalysisDetail = keyof typeof analysisDetails;
const turnInput = z.object({
  id: z.string().max(20),
  question: z.string().min(1).max(2000),
  reply: replySchema.nullable(),
});
export const testProposalInputSchema = z.object({
  purpose: z.literal("test"),
  sources: interviewSourcesSchema.omit({ cv: true }),
  turns: z.array(turnInput).min(1).max(8),
});
export const reportNoteInputSchema = z.object({
  purpose: z.literal("report"),
  current: turnInput.pick({ question: true }).extend({ reply: replySchema }),
});

export function isSituationalQuestion(question?: string) {
  return question?.startsWith("Zadanie sytuacyjne") ?? false;
}
export const analysisInputSchema = z.object({
  purpose: z.never().optional(),
  sources: interviewSourcesSchema,
  turns: z.array(turnInput).max(7),
  current: turnInput.nullable(),
});
export const questionPlanSchema = z.object({
  topic: z.enum(interviewTopicIds),
  question: z.string().trim().min(10).max(500),
  situational: z.boolean(),
});
export type QuestionPlan = z.infer<typeof questionPlanSchema>;
export const analysisSchema = z.object({
  evidence: z
    .array(
      z.object({ detail: z.enum(analysisDetailsKeys()), quote: z.string().trim().min(4).max(350) }),
    )
    .max(Object.keys(analysisDetails).length),
});
export const reportNoteSchema = z.object({
  summary: z.string().trim().min(1).max(400),
  quote: z.string().trim().min(4).max(350),
  limit: z.string().trim().min(1).max(300),
});
export type ReportNote = z.infer<typeof reportNoteSchema>;
export const reportNoteResultSchema = z.object({ reportNote: reportNoteSchema.nullable() });
export const savedReportNoteSchema = reportNoteSchema.nullable().or(z.literal("unavailable"));
export type SavedReportNote = z.infer<typeof savedReportNoteSchema>;
export const analysisResultSchema = analysisSchema.extend({
  next: questionPlanSchema.nullable(),
  reportNote: reportNoteSchema.nullish().catch(undefined),
});
export type AnalysisResult = z.infer<typeof analysisResultSchema>;
export type InterviewAnalysis = z.infer<typeof analysisSchema>;

export function analysisDetailsKeys() {
  return Object.keys(analysisDetails) as AnalysisDetail[];
}

export function isGroundedAnalysis(analysis: InterviewAnalysis, reply: string | null) {
  return (
    new Set(analysis.evidence.map(({ detail }) => detail)).size === analysis.evidence.length &&
    analysis.evidence.every(({ quote }) => reply?.includes(quote))
  );
}

export function isGroundedReportNote(note: ReportNote, reply: string | null) {
  return reply?.includes(note.quote) ?? false;
}

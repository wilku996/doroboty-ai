import { z } from "zod";
import { isSituationalQuestion } from "./interview-analysis.js";

export const letters = ["A", "B", "C", "D"] as const;
const letter = z.enum(letters);
const text = z.string().trim().min(1).max(2000);

export function testOptionText(value: string) {
  const choiceLabels =
    /^(?:(?:\*{1,2})?(?:\([A-D]\)|[A-D][.):]|[A-D]\s+[–—-])(?:\*{1,2})?(?:\s+|$))+/;
  return value.trim().replace(choiceLabels, "").trim();
}

const optionText = z.string().transform(testOptionText).pipe(text);
const questionContentSchema = z.object({
  question: text,
  options: z.tuple([optionText, optionText, optionText, optionText]),
  correct: letter,
  explanation: text,
  checks: text,
  reason: text,
  limit: text,
  sourceQuote: text,
});
export const testQuestionSchema = questionContentSchema
  .extend({
    id: z.string().min(1).max(60),
    valid: z.boolean(),
    invalidReason: z.string().max(2000),
  })
  .refine(
    (q) =>
      new Set(q.options.map((option) => option.toLocaleLowerCase("pl"))).size === 4 &&
      (q.valid || q.invalidReason.trim().length > 0),
    "Invalid question",
  );
export type TestQuestion = z.infer<typeof testQuestionSchema>;
export const testDraftSchema = z.object({ questions: z.array(questionContentSchema).max(5) });
export const testProposalSchema = z
  .object({ questions: z.array(testQuestionSchema).max(5) })
  .refine(
    ({ questions }) =>
      questions.every((question) => question.valid && !question.invalidReason) &&
      new Set(questions.map((question) => question.id)).size === questions.length &&
      new Set(questions.map((question) => question.question.toLocaleLowerCase("pl"))).size ===
        questions.length,
    "Invalid test proposal",
  );
export type TestProposal = z.infer<typeof testProposalSchema>;

export function isGroundedTestProposal(
  proposal: TestProposal,
  turns: ReadonlyArray<{ question?: string; reply: string | null }>,
) {
  return proposal.questions.every(({ sourceQuote }) =>
    turns.some(
      (turn) => !isSituationalQuestion(turn.question) && turn.reply?.includes(sourceQuote),
    ),
  );
}
export const testAnswersSchema = z
  .array(z.object({ questionId: z.string(), answer: letter.nullable() }))
  .max(5);
export const testInvitationSchema = z.object({
  questions: z.array(testQuestionSchema).min(1).max(5),
});
export const optionalTestSchema = z
  .object({
    status: z.enum(["skipped", "invited", "submitted", "declined"]),
    questions: z.array(testQuestionSchema).max(5),
    answers: testAnswersSchema,
    at: z.iso.datetime(),
    completedAt: z.iso.datetime().optional(),
    review: z
      .object({
        reviewer: z.string().min(1).max(200),
        minutes: z.number().int().positive().max(1440),
      })
      .optional(),
  })
  .refine((t) => {
    const ids = new Set(t.questions.map((q) => q.id));
    return (
      ids.size === t.questions.length &&
      new Set(t.answers.map((a) => a.questionId)).size === t.answers.length &&
      t.answers.every((a) => ids.has(a.questionId)) &&
      (t.status === "skipped"
        ? !t.questions.length && !t.answers.length
        : t.questions.length > 0) &&
      (t.status !== "submitted" || (t.answers.length === t.questions.length && !!t.completedAt)) &&
      (t.status !== "declined" || (!t.answers.length && !!t.completedAt))
    );
  }, "Invalid optional test");
export type OptionalTest = z.infer<typeof optionalTestSchema>;

export function testResult(test: OptionalTest) {
  const answered = test.questions.filter(
    (q) => q.valid && test.answers.some((a) => a.questionId === q.id && a.answer !== null),
  );
  const correct = answered.filter(
    (q) => test.answers.find((a) => a.questionId === q.id)?.answer === q.correct,
  ).length;
  return {
    correct,
    assessed: answered.length,
    total: test.questions.length,
    invalid: test.questions.filter((q) => !q.valid).length,
    unanswered: test.questions.filter(
      (q) => q.valid && !test.answers.some((a) => a.questionId === q.id && a.answer !== null),
    ).length,
  };
}

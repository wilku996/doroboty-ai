import { useEffect, useRef, useState, useLayoutEffect } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  canUseQuestionPlan,
  evidence,
  isBasicQuestion,
  nextQuestion,
  prompt,
  reportItems,
  sameSources,
  type Interview,
  type Sources,
} from "./interview";
import { isSituationalQuestion } from "./interview-ai-skills";
import {
  analysisResultSchema,
  interviewAnalysisPath,
  interviewAnalysisTimeoutMs,
  isGroundedAnalysis,
  type analysisInputSchema,
} from "./interview-analysis";
import { usePrototype } from "./store";
import { InterviewWaitIndicator } from "./interview-wait-indicator";
import type { z } from "zod";

async function planInterview(input: z.infer<typeof analysisInputSchema>, signal: AbortSignal) {
  try {
    const response = await fetch(interviewAnalysisPath, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.any([signal, AbortSignal.timeout(interviewAnalysisTimeoutMs + 3000)]),
    });
    if (!response.ok) return;
    const result = analysisResultSchema.safeParse(await response.json());
    if (result.success && isGroundedAnalysis(result.data, input.current?.reply ?? null))
      return result.data;
  } catch {
    // Rule-based scheduling remains available if the request fails.
  }
}

type Props = {
  jobId: string;
  company: string;
  sources: Sources;
  interview?: Interview;
  applicationAnswer: string;
  attached: boolean;
  onAttach: (value: boolean) => void;
};
export function InterviewPanel({
  jobId,
  company,
  sources,
  interview,
  applicationAnswer,
  attached,
  onAttach,
}: Props) {
  const { run, issue } = usePrototype();
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState("");
  const [saving, setSaving] = useState(false);
  const [usedFallback, setUsedFallback] = useState(false);
  const request = useRef<AbortController | null>(null);
  const availability = useRef<Promise<boolean> | null>(null);
  const latestAnswer = useRef(applicationAnswer);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef(false);
  const stale = interview && !sameSources(sources, interview.sources);
  const question = interview && nextQuestion(interview);
  const needsBasics =
    interview && interview.turns.filter((turn) => isBasicQuestion(turn.id)).length < 5;
  const active = open && !stale && question && interview;
  useEffect(() => {
    const controller = new AbortController();
    availability.current = fetch(interviewAnalysisPath, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(2000)]),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((status) => status?.enabled === true)
      .catch(() => false);
    return () => controller.abort();
  }, []);
  useLayoutEffect(() => {
    latestAnswer.current = applicationAnswer;
  }, [applicationAnswer]);
  useLayoutEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (!pendingFocus.current) return;
    (active || !trigger.current ? heading.current : trigger.current)?.focus();
    pendingFocus.current = false;
  }, [active, open, interview]);
  async function withPending(operation: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    try {
      await operation(controller.signal);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }
  function start() {
    return withPending(async (signal) => {
      const opening = !interview || stale;
      const useModel = opening && (await availability.current);
      const result =
        useModel && (await planInterview({ sources, turns: [], current: null }, signal));
      const plan = result && result.next;
      const accepted = plan && canUseQuestionPlan({ sources, turns: [] }, plan);
      if (signal.aborted) return;
      const saved = await run({
        type: "interview_start",
        jobId,
        answer: latestAnswer.current,
        opening: plan && accepted ? { sources, plan } : undefined,
      });
      if (saved && !signal.aborted) {
        pendingFocus.current = true;
        setOpen(true);
        if (opening) {
          setReply("");
          setUsedFallback(!!useModel && !accepted);
        }
        onAttach(false);
      }
    });
  }
  function record(value: string | null) {
    if (!interview || !question) return;
    return withPending(async (signal) => {
      const current = {
        id: question.id,
        question: prompt(sources, question),
        reply: value?.trim() ?? null,
      };
      const useModel = await availability.current;
      const result = useModel
        ? await planInterview(
            {
              sources,
              turns: reportItems(interview).map((item, index) => ({
                id: interview.turns[index].id,
                question: item.question,
                reply: item.reply,
              })),
              current,
            },
            signal,
          )
        : undefined;
      const accepted =
        result &&
        canUseQuestionPlan({ sources, turns: [...interview.turns, current] }, result.next);
      if (signal.aborted) return;
      const saved = await run({
        type: "interview_reply",
        jobId,
        answer: latestAnswer.current,
        position: interview.turns.length,
        questionId: question.id,
        displayedPrompt: current.question,
        reply: current.reply,
        analysis:
          result && current.reply && !isSituationalQuestion(current.question)
            ? { evidence: result.evidence }
            : undefined,
        reportNote: current.reply
          ? result?.reportNote === undefined
            ? "unavailable"
            : result.reportNote
          : undefined,
        nextPlan: accepted ? result?.next : undefined,
      });
      if (saved && !signal.aborted) {
        pendingFocus.current = true;
        setReply("");
        setUsedFallback(!!useModel && !accepted);
      }
    });
  }
  const context = active && evidence(sources, question);
  return (
    <section
      className="application-form-section interview-panel"
      aria-labelledby="verification-heading"
    >
      <h3 id="verification-heading" ref={heading} tabIndex={-1}>
        {active ? prompt(sources, question) : "Zweryfikuj się"}
      </h3>
      <p className="application-help" role="status" hidden={!saving && !usedFallback}>
        {saving ? (
          <InterviewWaitIndicator>
            {active
              ? "Zapisujemy odpowiedź i dobieramy następne pytanie."
              : "Przygotowujemy pierwsze pytanie."}
          </InterviewWaitIndicator>
        ) : usedFallback ? (
          "Nie udało się dobrać pytania z pomocą AI. Rozmowa korzysta z lokalnych reguł."
        ) : null}
      </p>
      {active && context ? (
        <>
          <p className="application-help">
            {"Pytanie " + (interview.turns.length + 1) + " z maks. 8 · "}
            {isBasicQuestion(question.id)
              ? "Pytanie podstawowe " +
                (interview.turns.filter((turn) => isBasicQuestion(turn.id)).length + 1) +
                " z 5"
              : "Dopytanie " +
                (interview.turns.filter((turn) => !isBasicQuestion(turn.id)).length + 1) +
                " z maks. 3"}{" "}
            · {question.label}
          </p>
          {context.cv && (
            <p>
              <strong>Fragment CV</strong>
              <br />
              {context.cv}
            </p>
          )}
          <p>
            <strong>{sources.title} · fragment oferty</strong>
            <br />
            {context.role}
          </p>
          <label className="field">
            <span>Twoja odpowiedź</span>
            <Textarea
              rows={4}
              maxLength={2000}
              value={reply}
              readOnly={saving}
              onChange={(e) => setReply(e.target.value)}
            />
          </label>
          <div className="application-actions">
            <Button type="button" disabled={saving || !reply.trim()} onClick={() => record(reply)}>
              Zatwierdź odpowiedź
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={() => record(null)}>
              Pomiń pytanie
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => {
                pendingFocus.current = true;
                setOpen(false);
              }}
            >
              Wróć do formularza
            </Button>
          </div>
        </>
      ) : (
        <>
          <p>
            W dobrowolnej rozmowie opiszesz swoją pracę nad projektem. Asystent zada 5 pytań
            podstawowych. Jeśli wcześniejsza odpowiedź wyjaśni planowany temat, dobierze inne
            pytanie o umiejętności AI. Asystent sam zdecyduje, czy potrzebne są dodatkowe
            wyjaśnienia — może zadać od 0 do 3 dopytań. Łącznie rozmowa obejmie od 5 do 8 pytań. Po
            wysłaniu aplikacji rekruter firmy {company} otrzyma raport, jeśli go dołączysz.
          </p>
          <p className="application-help">
            Używaj wyłącznie fikcyjnych danych. Gdy analiza AI jest włączona, OpenAI otrzyma treść
            CV, ofertę oraz pytania i odpowiedzi z tej rozmowy.
          </p>
          {stale && (
            <p>
              CV lub oferta zmieniły się od rozpoczęcia rozmowy. Możesz zacząć od nowa albo wysłać
              aplikację bez raportu.
            </p>
          )}
          {interview && !question && !stale && !needsBasics ? (
            <>
              <p>
                <strong>Rozmowa zakończona.</strong>{" "}
                {issue
                  ? "Odpowiedzi są dostępne w tej sesji. Sprawdź komunikat o zapisie przed zamknięciem strony."
                  : "Zapisano odpowiedzi i pominięte pytania."}
              </p>
              <details>
                <summary>Przeczytaj zapis rozmowy</summary>
                {reportItems(interview).map((row, index) => (
                  <p key={index}>
                    <strong>{row.question}</strong>
                    <br />
                    {row.reply ?? "Pominięto pytanie."}
                  </p>
                ))}
              </details>
              <label className="application-consent">
                <Checkbox checked={attached} onCheckedChange={(v) => onAttach(v === true)} />
                <span>Dołącz raport z rozmowy do aplikacji</span>
              </label>
            </>
          ) : (
            <Button ref={trigger} type="button" variant="outline" disabled={saving} onClick={start}>
              {stale
                ? "Rozpocznij na aktualnych źródłach"
                : interview
                  ? "Wznów rozmowę"
                  : "Zweryfikuj się"}
            </Button>
          )}
        </>
      )}
    </section>
  );
}

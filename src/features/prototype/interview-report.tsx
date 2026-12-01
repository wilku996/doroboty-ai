import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Application } from "./model";
import { reportItems, reportCoverage, type Interview } from "./interview";
import {
  interviewAnalysisPath,
  interviewAnalysisTimeoutMs,
  reportNoteResultSchema,
} from "./interview-analysis";
import { InterviewWaitIndicator } from "./interview-wait-indicator";
import { OptionalTestPanel } from "./optional-test-panel";
import { usePrototype } from "./store";

function AnswerAnalysis({
  applicationId,
  position,
  turn,
  question,
}: {
  applicationId: string;
  position: number;
  turn: Interview["turns"][number];
  question: string;
}) {
  const { run } = usePrototype();
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const restoreFocus = useRef(false);
  const note = turn.reportNote;
  const unavailable = note === "unavailable";

  useEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (!unavailable && restoreFocus.current) {
      if (document.activeElement === document.body) result.current?.focus();
      restoreFocus.current = false;
    }
  }, [unavailable]);

  async function retry() {
    if (!unavailable || !turn.reply || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    try {
      const response = await fetch(interviewAnalysisPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose: "report", current: { question, reply: turn.reply } }),
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(interviewAnalysisTimeoutMs + 3000),
        ]),
      });
      if (!response.ok) return;
      const { reportNote } = reportNoteResultSchema.parse(await response.json());
      if (controller.signal.aborted) return;
      restoreFocus.current = retryButton.current === document.activeElement;
      const saved = await run({
        type: "report_note",
        applicationId,
        position,
        turn,
        note: reportNote,
      });
      if (!saved) restoreFocus.current = false;
    } catch {
      // The persisted unavailability keeps the action available after a failed attempt.
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <>
      <p role="status" tabIndex={-1} ref={result}>
        <strong>Co odpowiedź pokazuje o umiejętnościach pracy z AI</strong>
        <br />
        {unavailable ? (
          pending ? (
            <InterviewWaitIndicator>AI ponownie analizuje odpowiedź.</InterviewWaitIndicator>
          ) : (
            "Chwilowy problem techniczny. Analiza AI tej odpowiedzi jest niedostępna."
          )
        ) : note ? (
          note.summary + " " + note.limit
        ) : note === null ? (
          "Odpowiedź nie daje wystarczających podstaw do oceny umiejętności pracy z AI."
        ) : (
          "Ta odpowiedź została zapisana bez notatki AI."
        )}
      </p>
      {unavailable && (
        <Button
          className="justify-self-start whitespace-normal aria-disabled:bg-[var(--gui-control-disabled)] aria-disabled:text-[var(--gui-neutral-6)]"
          variant="outline"
          size="sm"
          disabled={pending}
          focusableWhenDisabled
          onClick={retry}
          ref={retryButton}
        >
          Ponowna analiza AI
        </Button>
      )}
    </>
  );
}

export function InterviewReport({
  application,
  report,
}: {
  application: Application;
  report: Interview;
}) {
  const missingHeadingId = useId();
  const rows = reportItems(report);
  const coverage = report.adaptiveFrom === undefined ? [] : reportCoverage(report);
  const incompleteAreas = coverage.filter((area) => !area.covered);
  const missingRows = coverage.length
    ? []
    : rows.filter(
        (row) =>
          !row.reply ||
          /^(?:nie wiem|nie pamiętam|brak (?:danych|informacji)|trudno powiedzieć)[.! ]*$/i.test(
            row.reply,
          ),
      );
  return (
    <div className="interview-report">
      <h3>Raport z rozmowy</h3>
      <p>
        {report.openingPlan ||
        report.turns.some((turn) => turn.analysis || turn.reportNote || turn.nextPlan !== undefined)
          ? "Rozmowa wspierana przez AI"
          : "Lokalna symulacja"}
        {" · "}
        {report.sources.title}
      </p>
      <p>
        Rozmowa dokumentuje to, co osoba aplikująca powiedziała o swojej pracy. Samodzielne
        wykonanie projektu i jego wyniki wymagają niezależnego potwierdzenia.
      </p>
      <h4>Co opisano w rozmowie</h4>
      {rows.map((row, index) =>
        row.reply ? (
          <section key={index}>
            <h5>{row.label}</h5>
            <p>
              <strong>Pytanie</strong>
              <br />
              {row.question}
            </p>
            <strong>Odpowiedź kandydata</strong>
            <blockquote>{row.reply}</blockquote>
            <AnswerAnalysis
              applicationId={application.id}
              position={index}
              turn={report.turns[index]}
              question={row.question}
            />
            <details>
              <summary>Źródła i szczegóły interpretacji</summary>
              <p>
                <strong>CV</strong>
                <br />
                {row.cv || "Nie wskazano konkretnego projektu w CV."}
              </p>
              <p>
                <strong>Oferta</strong>
                <br />
                {row.role}
              </p>
              {row.reportNote && (
                <p>
                  <strong>Fragment odpowiedzi</strong>
                  <br />
                  {row.reportNote.quote}
                </p>
              )}
            </details>
          </section>
        ) : null,
      )}
      {rows.every((row) => !row.reply) && <p>Wszystkie pytania zostały pominięte.</p>}
      <OptionalTestPanel key={application.id} application={application} />
      {rows.some((row) => row.reply === null) && (
        <details>
          <summary>Pominięte pytania</summary>
          {rows
            .filter((row) => row.reply === null)
            .map((row, index) => (
              <p key={index}>{row.question} — pominięto odpowiedź.</p>
            ))}
        </details>
      )}
      {coverage.some((area) => area.facts.length) && (
        <>
          <h4>Obszary opisane w odpowiedziach</h4>
          <p>
            Jedna odpowiedź może dotyczyć kilku obszarów. Osoba znająca rolę może sprawdzić
            znaczenie rozpoznanych fragmentów w pełnym zapisie rozmowy.
          </p>
          {coverage
            .filter((area) => area.facts.length)
            .map((area) => (
              <details key={area.id}>
                <summary>
                  {area.label} · {area.covered ? "rozpoznano opis" : "opis częściowy"}
                </summary>
                {area.facts.map((fact) => (
                  <p key={fact.label}>
                    <strong>
                      {fact.label} · odpowiedź {fact.turn}
                    </strong>
                    <br />
                    {fact.text}
                  </p>
                ))}
              </details>
            ))}
        </>
      )}
      {(incompleteAreas.length > 0 || missingRows.length > 0) && (
        <section aria-labelledby={missingHeadingId}>
          <h4 id={missingHeadingId}>Czego nie ustalono</h4>
          {incompleteAreas.map((area) => (
            <details key={area.id}>
              <summary>{area.label}</summary>
              {area.skipped && !area.facts.length && <p>Pytanie pominięte.</p>}
              <p>
                Do wyjaśnienia lub kontroli: {area.missingLabels.join(", ").toLocaleLowerCase("pl")}
                .
              </p>
            </details>
          ))}
          {missingRows.map((row, index) => (
            <details key={index}>
              <summary>{row.label}</summary>
              <p>{row.reply ? "Osoba nie podała informacji." : "Pytanie pominięte."}</p>
            </details>
          ))}
        </section>
      )}
      <p>
        Na podstawie tej rozmowy nie można ustalić jakości wykonanej pracy. Znaczenie wypowiedzi dla
        stanowiska jest interpretacją symulacji i wymaga sprawdzenia przez osobę znającą rolę.
      </p>
      <details className="interview-report-sources">
        <summary>Pełne źródła z momentu rozmowy</summary>
        <h5>CV</h5>
        <p>{report.sources.cv}</p>
        <h5>{report.sources.title} · oferta</h5>
        <p>{report.sources.summary}</p>
        <p>{report.sources.description}</p>
        <p>Osobistą odpowiedź do formularza znajdziesz w zakładce „Odpowiedź”.</p>
      </details>
    </div>
  );
}

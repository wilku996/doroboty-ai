import { test, expect } from "@playwright/test";
import { initialState, transition } from "../../src/features/prototype/model";
import { nextQuestion } from "../../src/features/prototype/interview";
import { STORAGE_KEY } from "../../src/features/prototype/storage";
import { readScenario } from "./scenario-storage";
import { testProposalFixture } from "../fixtures/ai-test-proposal";

function scenario() {
  let state = transition(initialState(), { type: "select_person", id: "candidate-anna" });
  const jobId = state.jobs[0].id;
  const answer = "Syntetyczny opis mojego projektu AI.";
  state = transition(state, { type: "interview_start", jobId, answer });
  const replies = [
    "Sprawdziłam powtarzalne zadania.",
    "Wysłał sprawę do człowieka.",
    "Model analizował treść.",
    "Dublowaliśmy zgłoszenia, opisywaliśmy przeczące sobie rzeczy.",
    "Źle zinterpretował dane, które przeczyły sobie.",
  ];
  while (nextQuestion(state.drafts[0].interview!)) {
    const i = state.drafts[0].interview!;
    state = transition(state, {
      type: "interview_reply",
      jobId,
      answer,
      questionId: nextQuestion(i)!.id,
      position: i.turns.length,
      reply: replies[i.turns.length] ?? null,
    });
  }
  state = transition(state, {
    type: "submit",
    jobId,
    answer,
    notes: "",
    generated: "",
    consent: true,
    includeReport: true,
  });
  const applicationId = state.applications.at(-1)!.id;
  state = transition(state, { type: "select_person", id: "employer-brightlabs" });
  state = transition(state, {
    type: "stage",
    applicationId,
    stage: "rejected",
    note: "Zakończono proces.",
  });
  return { state, applicationId };
}

for (const width of [1280, 390])
  test(`preview and approve optional test before invitation at ${width}px`, async ({ page }) => {
    const { state, applicationId } = scenario();
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: width === 390 ? "reduce" : "no-preference" });
    const panel = page.getByRole("region", { name: "Dodatkowy test A–D", exact: true });
    const status = panel.locator('[role="status"]').first();
    const hourglass = status.locator("svg");
    let attempts = 0;
    await page.route("**/api/interview-analysis", async (route) => {
      const input = route.request().postDataJSON();
      expect(input.purpose).toBe("test");
      expect(input.sources).not.toHaveProperty("cv");
      expect(
        input.turns.some(
          (turn: { reply: string | null }) => turn.reply === "Wysłał sprawę do człowieka.",
        ),
      ).toBe(true);
      if (++attempts === 1) {
        await route.fulfill({ status: 503 });
      } else {
        await expect(status).toHaveText(
          "AI przygotowuje propozycję pytań do testu. Przewidywany czas oczekiwania: minuta.",
        );
        await expect(hourglass).toBeVisible();
        await expect(hourglass).toHaveCSS("animation-name", width === 390 ? "none" : "spin");
        await expect(status).not.toContainText("To trwa dłużej niż zazwyczaj.");
        await page.clock.fastForward(60_001);
        await expect(status).toHaveText(
          "To trwa dłużej niż zazwyczaj. Model przetwarza odpowiedzi. Dziękujemy za cierpliwość.",
        );
        await expect(hourglass).toBeVisible();
        await route.fulfill({
          json: {
            questions: testProposalFixture.questions.map((question) => ({
              ...question,
              options: question.options.map(
                (option, index) => ["A.", "B)", "(C)", "**D.**"][index] + " " + option,
              ),
            })),
          },
        });
      }
    });
    await page.goto("/");
    await page.evaluate(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), {
      key: STORAGE_KEY,
      state,
    });
    await page.goto("/#/app/kandydaci/" + applicationId);
    await page.reload();
    await page.getByRole("tab", { name: "Raport z rozmowy" }).click();
    await expect(panel.getByRole("heading", { name: "Podgląd pytania 1" })).toHaveCount(0);
    await panel.getByRole("button", { name: "Przygotuj propozycję testu z AI" }).click();
    await expect(panel.getByText(/Chwilowy problem techniczny/)).toBeVisible();
    await expect(hourglass).toHaveCount(0);
    await expect(panel.getByRole("heading", { name: "Podgląd pytania 1" })).toHaveCount(0);
    await page.clock.install();
    await panel.getByRole("button", { name: "Spróbuj ponownie" }).click();
    await expect(panel.getByRole("heading", { name: "Podgląd pytania 1" })).toBeVisible();
    await expect(status).toBeHidden();
    await page.reload();
    await page.getByRole("tab", { name: "Raport z rozmowy" }).click();
    await expect(panel.getByRole("heading", { name: "Podgląd pytania 1" })).toBeVisible();
    expect(attempts).toBe(2);
    await expect(
      panel.getByText("B. Wskaż brak numeru i poproś o jego uzupełnienie.", { exact: true }),
    ).toBeVisible();
    const invite = panel.getByRole("button", { name: "Zaproś do krótkiego testu" });
    await expect(invite).toBeEnabled();
    await expect(panel.getByText("Kontrola przed zaproszeniem", { exact: true })).toHaveCount(0);
    await expect(panel.getByLabel("Osoba znająca rolę, która sprawdziła test")).toHaveCount(0);
    await expect(panel.getByRole("checkbox", { name: /Sprawdzono treść/ })).toHaveCount(0);
    await panel
      .getByText("Klucz i poprawki · tylko rekruter", { exact: true })
      .first()
      .press("Enter");
    const question = panel.getByRole("textbox", { name: "Treść pytania 1", exact: true });
    const revised = (await question.inputValue()) + " Wybierz jedną odpowiedź.";
    await question.fill(revised);
    await panel.getByRole("combobox", { name: "Klucz · pytanie 1", exact: true }).selectOption("B");
    await panel.getByRole("checkbox", { name: "Uwzględnij pytanie 2 w teście" }).uncheck();
    expect(
      (await readScenario(page)).applications.find((item) => item.id === applicationId)
        ?.optionalTest,
    ).toBeUndefined();
    await expect(invite).toBeEnabled();
    await page.screenshot({ path: `artifacts/optional-test-preview-${width}.png`, fullPage: true });
    await invite.click();
    await expect(panel.getByText(/Zaproszenie do testu zapisane/)).toBeVisible();
    await panel.getByText("Pytania i klucz zatwierdzonego testu", { exact: true }).click();
    await expect(
      panel.getByText("B. Wskaż brak numeru i poproś o jego uzupełnienie.", { exact: true }),
    ).toBeVisible();
    await page.reload();
    await page.getByRole("tab", { name: "Raport z rozmowy" }).click();
    await expect(panel.getByText(/Zaproszenie do testu zapisane/)).toBeVisible();
    await page.goto("/#/auth/sign-in");
    await page.getByRole("button", { name: "Wejdź jako Anna Kowalska" }).click();
    await expect(page).toHaveURL(/#\/app$/);
    await page.goto("/#/app/aplikacje/" + applicationId);
    const candidate = page.getByRole("region", { name: "Zaproszenie do krótkiego testu" });
    await expect(candidate.getByRole("group")).toHaveCount(2);
    await expect(candidate.getByText(/Klucz:|Poprawna odpowiedź:/)).toHaveCount(0);
    await expect(candidate.getByRole("group").first()).toContainText(revised);
    const answer = candidate.getByRole("radio", {
      name: "B. Wskaż brak numeru i poproś o jego uzupełnienie.",
    });
    await answer.click();
    await expect(answer).toBeChecked();
    await page.reload();
    await expect(answer).toBeChecked();
    await candidate.getByRole("button", { name: "Prześlij odpowiedzi do testu" }).click();
    await expect(candidate.getByText(/1 poprawna odpowiedź z 1 ocenianej/)).toBeVisible();
    await expect(candidate.getByText(/Wszystkie zadane pytania: 2/)).toBeVisible();
    await page.goto("/#/auth/sign-in");
    await page.getByRole("button", { name: "Wejdź jako Karolina Wiśniewska" }).click();
    await expect(page).toHaveURL(/#\/app\/oferty$/);
    await page.goto("/#/app/kandydaci/" + applicationId);
    await page.getByRole("tab", { name: "Raport z rozmowy" }).click();
    await expect(panel.getByText(/1 poprawna odpowiedź z 1 ocenianej/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });

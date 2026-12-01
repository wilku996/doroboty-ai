import { test, expect } from "@playwright/test";

test("the model reads the CV and offer, adapts to a free reply and resumes the saved plan", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 880 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const instruction = "Ja dopisałam polecenie, by przy pustym polu zwrócić prośbę o uzupełnienie.";
  const context = "Dostawał tylko urywki pasujące do rodzaju sprawy.";
  const measurement =
    "Porównałam medianę czasu obsługi przed wdrożeniem i po nim. Wynik spadł z 10 do 7 minut.";
  const reply = [instruction, context, measurement].join(" ");
  const reportNote = {
    summary:
      "Odpowiedź pokazuje użycie pomiaru przed i po wdrożeniu do oceny zmiany czasu obsługi.",
    quote: "Wynik spadł z 10 do 7 minut.",
    limit: "Odpowiedź nie wyjaśnia, ile zmiany wynikało z wdrożenia asystenta.",
  };
  const firstQuestion =
    "Jak przed wdrożeniem oceniliście przydatność asystenta do obsługi zgłoszeń?";
  const secondQuestion =
    "Jak w gotowej odpowiedzi sprawdzaliście, z którego dokumentu pochodził urywek?";
  const nextReply =
    "Sprawdzaliśmy odpowiedzi modelu, porównując cytat i identyfikator dokumentu źródłowego.";
  const retriedNote = {
    summary:
      "Porównanie cytatu z identyfikatorem źródła pokazuje rozumienie, jak zweryfikować ugruntowanie odpowiedzi modelu.",
    quote: "porównując cytat i identyfikator dokumentu źródłowego.",
    limit: "Z odpowiedzi nie wynika osobista rola kandydatki w tej kontroli.",
  };
  const status = page.locator('.interview-panel [role="status"]');
  const hourglass = status.locator("svg");
  const recruiterReport = page.getByRole("tabpanel", { name: "Raport z rozmowy" });
  const unavailable = recruiterReport.getByText(
    /Chwilowy problem techniczny.*Analiza AI tej odpowiedzi/,
  );
  const retry = recruiterReport.getByRole("button", { name: "Ponowna analiza AI" });
  let submissions = 0;
  let retries = 0;
  await page.route("**/api/interview-analysis", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { enabled: true } });
      return;
    }
    const input = route.request().postDataJSON();
    if (input.purpose === "report") {
      expect(input).toEqual({
        purpose: "report",
        current: { question: secondQuestion, reply: nextReply },
      });
      retries++;
      await expect(retry).toBeDisabled();
      const progress = recruiterReport
        .getByRole("status")
        .filter({ hasText: "AI ponownie analizuje odpowiedź." });
      await expect(progress).toBeVisible();
      await expect(progress.locator("svg")).toHaveCSS("animation-name", "none");
      await route.fulfill(retries === 1 ? { status: 502 } : { json: { reportNote: retriedNote } });
      return;
    }
    expect(input.sources).toMatchObject({
      cv: expect.stringContaining("asystenta"),
      title: "AI Product Manager",
      description: expect.any(String),
    });
    submissions++;
    if (submissions === 1) {
      expect(input.turns).toEqual([]);
      expect(input.current).toBeNull();
      await expect(status).toHaveText("Przygotowujemy pierwsze pytanie.");
      await expect(hourglass).toBeVisible();
      await expect(hourglass).toHaveCSS("animation-name", "spin");
      await route.fulfill({
        json: {
          evidence: [],
          next: { topic: "goal", question: firstQuestion, situational: false },
        },
      });
      return;
    }
    if (submissions > 2) {
      expect(input.turns[0]).toEqual({ id: "goal", question: firstQuestion, reply });
      await route.fulfill({ status: 502 });
      return;
    }
    expect(input.current).toEqual({ id: "goal", question: firstQuestion, reply });
    await expect(status).toHaveText("Zapisujemy odpowiedź i dobieramy następne pytanie.");
    await expect(hourglass).toBeVisible();
    await expect(hourglass).toHaveCSS("animation-name", "none");
    await route.fulfill({
      json: {
        evidence: [
          { detail: "missingInput", quote: instruction },
          { detail: "ownChange", quote: instruction },
          { detail: "contextSelection", quote: context },
        ],
        next: { topic: "ai", question: secondQuestion, situational: false },
        reportNote,
      },
    });
  });
  await page.goto("/#/auth/sign-in");
  await page.getByRole("button", { name: "Wejdź jako Anna Kowalska" }).click();
  await expect(page).toHaveURL(/#\/app$/);
  await page.goto("/#/aplikuj/ai-product-manager");
  await page
    .getByLabel("Dlaczego pasujesz do tej roli?")
    .fill("Opisałam praktyczny projekt wykorzystujący AI.");
  await expect(page.getByText("OpenAI otrzyma treść", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Zweryfikuj się" }).press("Enter");
  await expect(page.getByRole("heading", { name: firstQuestion })).toBeFocused();
  await expect(hourglass).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByLabel("Twoja odpowiedź").fill(reply);
  await page.getByRole("button", { name: "Zatwierdź odpowiedź" }).press("Enter");
  const next = page.getByRole("heading", { name: secondQuestion });
  await expect(next).toBeFocused();
  await expect(hourglass).toHaveCount(0);
  await expect(page.getByText(context, { exact: false })).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Wznów rozmowę" }).press("Enter");
  await expect(next).toBeFocused();
  expect(submissions).toBe(2);
  await expect(page.getByText(context, { exact: false })).toHaveCount(0);
  await page.getByLabel("Twoja odpowiedź").fill(nextReply);
  await page.getByRole("button", { name: "Zatwierdź odpowiedź" }).press("Enter");
  await expect(page.getByText(/Rozmowa korzysta z lokalnych reguł/)).toBeVisible();
  await expect(hourglass).toHaveCount(0);
  for (let index = 3; index <= 5; index++) {
    await expect(page.getByText("Pytanie podstawowe " + index + " z 5")).toBeVisible();
    await page.getByRole("button", { name: "Pomiń pytanie" }).press("Enter");
  }
  await page.getByText("Przeczytaj zapis rozmowy").click();
  await expect(page.getByText(reply, { exact: false })).toBeVisible();
  await expect(page.getByText(nextReply, { exact: false })).toBeVisible();
  expect(submissions).toBe(6);
  await page
    .getByRole("checkbox", { name: "Dołącz raport z rozmowy do aplikacji", exact: true })
    .check();
  await page.getByRole("checkbox", { name: /Zatwierdzam treść/ }).check();
  await page.getByRole("button", { name: "Wyślij aplikację", exact: true }).click();
  await page.getByRole("link", { name: "AI Product Manager", exact: true }).click();
  const applicationId = page.url().split("/").pop();
  await page.goto("/#/auth/sign-in");
  await page.getByRole("button", { name: "Wejdź jako Karolina Wiśniewska" }).click();
  await expect(page).toHaveURL(/#\/app\/oferty$/);
  await page.goto("/#/app/kandydaci/" + applicationId);
  await page.getByRole("tab", { name: "Raport z rozmowy" }).click();
  const note = recruiterReport.getByText(reportNote.summary, { exact: false });
  await expect(note).toBeVisible();
  await expect(note).toContainText("Co odpowiedź pokazuje o umiejętnościach pracy z AI");
  await expect(note).toContainText(reportNote.limit);
  await expect(unavailable).toBeVisible();
  await expect(
    recruiterReport.getByText(/Ta odpowiedź nie daje wystarczających podstaw/),
  ).toHaveCount(0);
  await recruiterReport
    .getByText("Źródła i szczegóły interpretacji", { exact: true })
    .first()
    .click();
  await expect(
    recruiterReport.locator("details").first().getByText(reportNote.quote, { exact: false }),
  ).toBeVisible();
  await retry.press("Enter");
  await expect(unavailable).toBeVisible();
  await expect(retry).toBeEnabled();
  expect(retries).toBe(1);
  await retry.press("Enter");
  const updatedNote = recruiterReport.getByRole("status").filter({ hasText: retriedNote.summary });
  await expect(updatedNote).toContainText(retriedNote.limit);
  await expect(updatedNote).toBeFocused();
  await expect(retry).toHaveCount(0);
  await expect(unavailable).toHaveCount(0);
  expect(retries).toBe(2);
  await page.reload();
  await page.getByRole("tab", { name: "Raport z rozmowy" }).click();
  await expect(note).toBeVisible();
  await expect(updatedNote).toBeVisible();
  const retriedRow = updatedNote.locator("..");
  await retriedRow.getByText("Źródła i szczegóły interpretacji", { exact: true }).click();
  await expect(
    retriedRow.locator("details").getByText(retriedNote.quote, { exact: false }),
  ).toBeVisible();
  const missing = recruiterReport.getByRole("region", { name: "Czego nie ustalono" });
  const area = missing.locator("details").first();
  const trigger = area.locator("summary");
  const reason = area.getByText(/^Do wyjaśnienia lub kontroli:/);
  await expect(reason).toBeHidden();
  await trigger.press("Enter");
  await expect(reason).toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.press("Space");
  await expect(reason).toBeHidden();
});

for (const width of [1280, 390, 320]) {
  test(`candidate interview and recruiter report at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 880 });
    await page.goto("/#/auth/sign-in");
    await page.getByRole("button", { name: "Wejdź jako Anna Kowalska" }).click();
    await expect(page).toHaveURL(/#\/app$/);
    await page.goto("/#/aplikuj/ai-product-manager");
    const applicationAnswer = "Pracowałam przy tworzeniu asystenta do zgłoszeń.";
    await page.getByLabel("Dlaczego pasujesz do tej roli?").fill(applicationAnswer);
    await page.getByRole("button", { name: "Zweryfikuj się" }).press("Enter");
    await expect(
      page.getByRole("heading", {
        name: "Jak przed wdrożeniem sprawdziliście na przykładowych zgłoszeniach, czy model AI nadaje się do wybranego zadania?",
      }),
    ).toBeVisible();
    await page.screenshot({ path: `artifacts/goal-question-${width}.png`, fullPage: true });
    await page.getByLabel("Twoja odpowiedź").fill("Zespół chciał skrócić czas obsługi zgłoszeń.");
    await page.getByRole("button", { name: "Zatwierdź odpowiedź" }).press("Enter");
    await expect(page.getByText(/Pytanie podstawowe 2 z 5/)).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Dlaczego pasujesz do tej roli?")).toHaveValue(applicationAnswer);
    await page.getByRole("button", { name: "Wznów rozmowę" }).press("Enter");
    await expect(
      page.getByRole("heading", { name: /Jaką instrukcję otrzymywał model AI/ }),
    ).toBeFocused();
    await page.getByLabel("Twoja odpowiedź").fill("Przygotowałam formularz przyjmowania zgłoszeń.");
    await page.getByRole("button", { name: "Zatwierdź odpowiedź" }).click();
    for (let question = 3; question <= 5; question++) {
      await expect(page.getByText(`Pytanie podstawowe ${question} z 5`)).toBeVisible();
      await page.getByRole("button", { name: "Pomiń pytanie" }).press("Enter");
    }
    await page
      .getByRole("checkbox", { name: "Dołącz raport z rozmowy do aplikacji", exact: true })
      .check();
    await page.getByRole("checkbox", { name: /Zatwierdzam treść/ }).check();
    await page.getByRole("button", { name: "Wyślij aplikację", exact: true }).click();
    await page.getByRole("link", { name: "AI Product Manager", exact: true }).click();
    await expect(page.getByRole("tab", { name: "Raport z rozmowy" })).toHaveCount(0);
    const id = page.url().split("/").pop();
    await page.goto("/#/auth/sign-in");
    await page.getByRole("button", { name: "Wejdź jako Karolina Wiśniewska" }).click();
    await expect(page).toHaveURL(/#\/app\/oferty$/);
    await page.goto("/#/app/kandydaci/" + id);
    await page.getByRole("tab", { name: "CV", exact: true }).focus();
    await page.keyboard.press("ArrowRight");
    const panel = page.getByRole("tabpanel", { name: "Raport z rozmowy" });
    const question = panel.getByText(
      "Jak przed wdrożeniem sprawdziliście na przykładowych zgłoszeniach, czy model AI nadaje się do wybranego zadania?",
      { exact: false },
    );
    await expect(question).toBeVisible();
    const answer = panel.getByText("Zespół chciał skrócić czas obsługi zgłoszeń.", { exact: true });
    expect((await question.boundingBox())!.y).toBeLessThan((await answer.boundingBox())!.y);
    await expect(
      panel.getByText("Przygotowałam formularz przyjmowania zgłoszeń.", { exact: true }),
    ).toBeVisible();
    const missing = panel.getByRole("region", { name: "Czego nie ustalono" });
    const area = missing.locator("details").filter({ hasText: "Sprawdzanie efektu" });
    const skipped = area.getByText("Pytanie pominięte.", { exact: true });
    await expect(skipped).toBeHidden();
    await area.locator("summary").press("Enter");
    await expect(skipped).toBeVisible();
    const sourceTitle = "Pełne źródła z momentu rozmowy";
    await expect(missing.getByText(sourceTitle, { exact: true })).toHaveCount(0);
    const sources = panel.locator("details.interview-report-sources");
    const cv = sources.getByRole("heading", { name: "CV", exact: true });
    await expect(cv).toBeHidden();
    await sources.getByText(sourceTitle, { exact: true }).press("Enter");
    await expect(cv).toBeVisible();
    await expect(skipped).toBeVisible();
    await sources.getByText(sourceTitle, { exact: true }).press("Space");
    await expect(cv).toBeHidden();
    await expect(skipped).toBeVisible();
    await page.screenshot({ path: `artifacts/report-disclosures-${width}.png`, fullPage: true });
    await expect(
      panel.getByRole("heading", { name: "Kontrola przez osobę znającą rolę" }),
    ).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Zapisz kontrolę" })).toHaveCount(0);
    await page.reload();
    await page.getByRole("tab", { name: "Raport z rozmowy" }).click();
    await expect(
      panel.getByText("Przygotowałam formularz przyjmowania zgłoszeń.", { exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}

for (const width of [1280, 390]) {
  test(`adaptive conversation replaces covered questions, asks five basics and preserves cross-answer evidence at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 880 });
    await page.goto("/#/auth/sign-in");
    await page.getByRole("button", { name: "Wejdź jako Anna Kowalska" }).click();
    await expect(page).toHaveURL(/#\/app$/);
    await page.goto("/#/aplikuj/ai-product-manager");
    await page
      .getByLabel("Dlaczego pasujesz do tej roli?")
      .fill("Mam doświadczenie w badaniach i wdrażaniu asystenta.");
    await page.getByRole("button", { name: "Zweryfikuj się" }).click();
    await page
      .getByLabel("Twoja odpowiedź")
      .fill(
        "Przed wdrożeniem testowaliśmy model na 40 zgłoszeniach i porównaliśmy wyniki z oczekiwanymi odpowiedziami. Dodałam do instrukcji modelu polecenie: przy braku danych poproś o uzupełnienie. Do kontekstu modelu wybieraliśmy fragmenty dokumentów dopasowane do kategorii zgłoszenia.",
      );
    await page.getByRole("button", { name: "Zatwierdź odpowiedź" }).click();
    await expect(
      page.getByRole("heading", {
        name: "Jak sprawdzaliście, z którego materiału źródłowego pochodzi informacja w odpowiedzi modelu AI?",
      }),
    ).toBeFocused();
    await expect(page.getByText("Twoja wcześniejsza odpowiedź", { exact: false })).toHaveCount(0);
    await page.screenshot({ path: `artifacts/adaptive-question-${width}.png`, fullPage: true });
    await page.reload();
    await page.getByRole("button", { name: "Wznów rozmowę" }).click();
    await expect(
      page.getByRole("heading", {
        name: "Jak sprawdzaliście, z którego materiału źródłowego pochodzi informacja w odpowiedzi modelu AI?",
      }),
    ).toBeVisible();
    await page
      .getByLabel("Twoja odpowiedź")
      .fill(
        "Sprawdzaliśmy odpowiedzi modelu, porównując cytat i identyfikator dokumentu źródłowego. Przygotowaliśmy zestaw testowy obejmujący zgłoszenia z brakującymi danymi i nietypowe przypadki. Ocenialiśmy poprawność odpowiedzi przez porównanie z oczekiwanym wzorcem i zapisywaliśmy rozbieżności.",
      );
    await page.getByRole("button", { name: "Zatwierdź odpowiedź" }).click();
    await expect(
      page.getByRole("heading", {
        name: "Opisz konkretny błąd modelu wykryty podczas pracy nad asystentem do zgłoszeń.",
      }),
    ).toBeVisible();
    await page
      .getByLabel("Twoja odpowiedź")
      .fill(
        "Model zmyślał daty. Po wykryciu błędu zmieniliśmy prompt, dodając zakaz dopisywania dat bez źródła.",
      );
    await page.getByRole("button", { name: "Zatwierdź odpowiedź" }).click();
    await expect(page.getByText(/Pytanie podstawowe 4 z 5/)).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Jak sprawdzono wpływ Twojej zmiany instrukcji na odpowiedzi modelu AI?",
      }),
    ).toBeFocused();
    await expect(page.getByText("Rozmowa zakończona.", { exact: true })).toHaveCount(0);
    await page.reload();
    await page.getByRole("button", { name: "Wznów rozmowę" }).click();
    await expect(page.getByText(/Pytanie podstawowe 4 z 5/)).toBeVisible();
    await page.getByRole("button", { name: "Pomiń pytanie" }).press("Enter");
    await expect(page.getByText(/Pytanie podstawowe 5 z 5/)).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Jak oddzielaliście przykłady używane do poprawiania AI od przykładów do końcowej oceny?",
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Pomiń pytanie" }).press("Enter");
    await expect(page.getByText("Rozmowa zakończona.", { exact: true })).toBeVisible();
    await page
      .getByRole("checkbox", { name: "Dołącz raport z rozmowy do aplikacji", exact: true })
      .check();
    await page.getByRole("checkbox", { name: /Zatwierdzam treść/ }).check();
    await page.getByRole("button", { name: "Wyślij aplikację", exact: true }).click();
    await page.getByRole("link", { name: "AI Product Manager", exact: true }).click();
    const id = page.url().split("/").pop();
    await page.goto("/#/auth/sign-in");
    await page.getByRole("button", { name: "Wejdź jako Karolina Wiśniewska" }).click();
    await expect(page).toHaveURL(/#\/app\/oferty$/);
    await page.goto("/#/app/kandydaci/" + id);
    await page.getByRole("tab", { name: "Raport z rozmowy" }).click();
    await expect(
      page.getByText(/Chwilowy problem techniczny.*Analiza AI tej odpowiedzi/),
    ).toHaveCount(3);
    await expect(page.getByText("Znaczenie w pracy", { exact: true })).toHaveCount(0);
    await expect(
      page.getByText("Według odpowiedzi model miał poprosić o uzupełnienie brakujących danych.", {
        exact: true,
      }),
    ).toHaveCount(0);
    await page.getByText("Deklarowany własny wkład · rozpoznano opis", { exact: true }).click();
    await expect(
      page.getByText("Własna zmiana instrukcji lub konfiguracji modelu · odpowiedź 1", {
        exact: true,
      }),
    ).toBeVisible();
    await page.getByText("Sprawdzanie efektu · rozpoznano opis", { exact: true }).click();
    await expect(
      page.getByText("Przygotowanie przykładów do testowania AI · odpowiedź 2", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/Do wyjaśnienia lub kontroli:/)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Czego nie ustalono" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: `artifacts/adaptive-report-${width}.png`, fullPage: true });
  });
}

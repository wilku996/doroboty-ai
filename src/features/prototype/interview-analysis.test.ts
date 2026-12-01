import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../../../api/interview-analysis";
import { testProposalFixture } from "../../../tests/fixtures/ai-test-proposal";

const reply = "Dostawał tylko urywki pasujące do rodzaju sprawy.";
const payload = {
  sources: {
    cv: "Fikcyjne CV. Pracowałam nad asystentem do zgłoszeń.",
    title: "AI Product Manager",
    summary: "Rozwijanie fikcyjnego asystenta.",
    description: "Dobieranie materiałów i sprawdzanie źródeł.",
  },
  turns: [
    { id: "goal", question: "Jak oceniono przydatność asystenta?", reply: "Zrobiliśmy pilotaż." },
  ],
  current: { id: "ai", question: "Jak wybieraliście informacje?", reply },
};
const basedOnReply = {
  topic: "own",
  question: "Jaką własną zmianę w instrukcji wprowadziłaś po pilotażu?",
  situational: false,
};
const endpoint = "https://prototype.example/api/interview-analysis";
const request = (body: unknown) =>
  new Request(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: new URL(endpoint).origin },
    body: JSON.stringify(body),
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Vercel interview analysis", () => {
  it("does not call the provider when the feature is disabled or the payload is invalid", async () => {
    vi.stubEnv("INTERVIEW_AI_ENABLED", "0");
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const provider = vi.fn();
    vi.stubGlobal("fetch", provider);
    expect(await GET().json()).toEqual({ enabled: false });
    expect((await POST(request(payload))).status).toBe(503);
    vi.stubEnv("INTERVIEW_AI_ENABLED", "1");
    expect(
      (await POST(request({ ...payload, current: { ...payload.current, reply: "" } }))).status,
    ).toBe(400);
    expect(provider).not.toHaveBeenCalled();
  });

  it("sends the sources and transcript, validates the plan shape and rejects invented excerpts", async () => {
    vi.stubEnv("INTERVIEW_AI_ENABLED", "1");
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    let quote = reply;
    const reportNote = {
      summary: "Osoba opisała dobór fragmentów według rodzaju sprawy.",
      quote: reply,
      limit: "Wypowiedź nie określa sposobu kontroli źródeł.",
    };
    const provider = vi.fn((_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(JSON.parse(body.input)).toEqual(payload);
      expect(body.model).toBe("gpt-6.1-sol");
      expect(body.reasoning).toEqual({ effort: "medium" });
      expect(body.store).toBe(false);
      expect(body.text.format.strict).toBe(true);
      return Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  evidence: [{ detail: "contextSelection", quote }],
                  next: basedOnReply,
                  reportNote,
                }),
              },
            ],
          },
        ],
      });
    });
    vi.stubGlobal("fetch", provider);
    expect(await GET().json()).toEqual({ enabled: true });
    const result = await POST(request({ ...payload, applicationDraft: "do not send" }));
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({
      evidence: [{ detail: "contextSelection", quote }],
      next: basedOnReply,
      reportNote,
    });
    quote = "Wymyślony cytat.";
    expect((await POST(request(payload))).status).toBe(502);
    quote = reply;
    reportNote.quote = "Wymyślony cytat z notatki.";
    const fallback = await POST(request(payload));
    expect(fallback.status).toBe(200);
    const resultWithoutNote = await fallback.json();
    expect(resultWithoutNote).toMatchObject({ next: basedOnReply });
    expect(resultWithoutNote).not.toHaveProperty("reportNote");
    expect(provider).toHaveBeenCalledTimes(3);
  });

  it("retries only the selected reply and requires a grounded skill note or an explicit null", async () => {
    vi.stubEnv("INTERVIEW_AI_ENABLED", "1");
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const current = { question: payload.current.question, reply };
    const input = { purpose: "report", current };
    const note = {
      summary:
        "Dobór kontekstu według typu sprawy pokazuje świadomość, jak ograniczyć szum dla modelu.",
      quote: reply,
      limit: "Opis nie wskazuje, jak sprawdzano trafność wyboru fragmentów.",
    };
    let output: { reportNote?: typeof note | null } = { reportNote: note };
    const provider = vi.fn((_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(JSON.parse(body.input)).toEqual(input);
      expect(body.text.format.name).toBe("report_note");
      expect(body.instructions).toContain("specific AI skill");
      return Response.json({
        status: "completed",
        output: [
          { type: "message", content: [{ type: "output_text", text: JSON.stringify(output) }] },
        ],
      });
    });
    vi.stubGlobal("fetch", provider);
    const result = await POST(request({ ...payload, ...input }));
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual(output);
    output = { reportNote: { ...note, quote: "Nie ma tego w odpowiedzi." } };
    expect((await POST(request(input))).status).toBe(502);
    output = {};
    expect((await POST(request(input))).status).toBe(502);
    output = { reportNote: null };
    expect(await (await POST(request(input))).json()).toEqual(output);
    expect((await POST(request({ ...payload, purpose: "report", current: null }))).status).toBe(
      400,
    );
    expect(provider).toHaveBeenCalledTimes(4);
  });

  it("requests A–D questions from the model and rejects unsupported source quotes", async () => {
    vi.stubEnv("INTERVIEW_AI_ENABLED", "1");
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const question = { ...testProposalFixture.questions[0] };
    const testInput = {
      purpose: "test",
      sources: { ...payload.sources },
      turns: [{ id: "own", question: "Co robił asystent?", reply: question.sourceQuote }],
    };
    const provider = vi.fn((_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(body.text.format.name).toBe("test_proposal");
      expect(JSON.parse(body.input).sources).not.toHaveProperty("cv");
      return Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  questions: [
                    {
                      ...question,
                      options: question.options.map(
                        (option, index) => ["A.", "B)", "(C)", "**D.**"][index] + " " + option,
                      ),
                    },
                  ],
                }),
              },
            ],
          },
        ],
      });
    });
    vi.stubGlobal("fetch", provider);
    const response = await POST(request(testInput));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ questions: [question] });
    question.sourceQuote = "Cytat spoza rozmowy.";
    expect((await POST(request(testInput))).status).toBe(502);
  });
});

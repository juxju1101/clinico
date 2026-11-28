import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildConversationPrompt, formatTranscript, InterviewSession } from "../../src/modules/patient-agent";
import { LlmError, type ChatClient, type ChatMessage, type LlmResponse } from "../../src/modules/llm";
import { validatePatientCase } from "../../src/modules/patient-case/validate";
import { loadFixture } from "../helpers/fixtures";

// The chat client is mocked: no request leaves the machine.

function scriptedChat(replies: (string | LlmError)[]) {
  const calls: ChatMessage[][] = [];
  let i = 0;
  const chat: ChatClient = {
    async chat(messages: ChatMessage[]): Promise<LlmResponse> {
      calls.push(messages.map((m) => ({ ...m })));
      const next = replies[Math.min(i++, replies.length - 1)];
      if (next instanceof LlmError) throw next;
      return { content: next, model: "mock-chat", finishReason: "STOP", usage: { promptTokens: 1000 + i, cachedTokens: 900, outputTokens: 20, thinkingTokens: 0 } };
    },
  };
  return { chat, calls };
}

const caseDoc = () => {
  const r = validatePatientCase(loadFixture("chest-tightness-acs.json"));
  assert.ok(r.ok);
  return r.patientCase;
};
const FIXED = () => new Date("2026-11-28T12:00:00Z");

describe("interview session", () => {
  test("the system prompt is the conversation prompt for the chosen personality", () => {
    const { chat } = scriptedChat(["ok"]);
    const s = new InterviewSession(caseDoc(), { chat, personalityId: "frank-anxious-talkative" });
    assert.equal(s.systemPrompt, buildConversationPrompt(caseDoc(), { personalityId: "frank-anxious-talkative" }));
    assert.equal(s.personalityId, "frank-anxious-talkative");
  });

  test("defaults to the case's default personality; an unknown one is refused", () => {
    const { chat } = scriptedChat(["ok"]);
    assert.equal(new InterviewSession(caseDoc(), { chat }).personalityId, "frank-downplaying");
    assert.throws(() => new InterviewSession(caseDoc(), { chat, personalityId: "nobody" }), /No personality/);
  });

  test("the complete history is sent on every turn, in order", async () => {
    const { chat, calls } = scriptedChat(["Just a bit of tightness.", "Since this morning."]);
    const s = new InterviewSession(caseDoc(), { chat });
    await s.ask("What brings you in?");
    await s.ask("When did it start?");
    assert.deepEqual(
      calls[1].map((m) => m.role),
      ["system", "user", "assistant", "user"]
    );
    assert.deepEqual(calls[1].slice(1).map((m) => m.content), ["What brings you in?", "Just a bit of tightness.", "When did it start?"]);
    assert.equal(calls[1][0].content, s.systemPrompt);
  });

  test("each patient turn keeps latency and tokens apart from the text", async () => {
    const { chat } = scriptedChat(["  Since this morning.  "]);
    const s = new InterviewSession(caseDoc(), { chat });
    const turn = await s.ask("When did it start?");
    assert.equal(turn.text, "Since this morning.");
    assert.equal(turn.speaker, "patient");
    assert.ok((turn.latencyMs ?? -1) >= 0);
    assert.equal(turn.usage?.cachedTokens, 900);
    assert.equal(turn.model, "mock-chat");
    assert.ok(!turn.text.includes("900"), "stats are not mixed into the reply");
  });

  test("a failed call removes the unanswered question, so the history stays consistent", async () => {
    const { chat } = scriptedChat([new LlmError("bad key", false, 401)]);
    const s = new InterviewSession(caseDoc(), { chat, sleep: async () => {} });
    await assert.rejects(s.ask("Hello?"), LlmError);
    assert.deepEqual(s.history(), []);
  });

  test("a transient failure is retried with the shared policy", async () => {
    const { chat, calls } = scriptedChat([new LlmError("busy", true, 503), "Hello."]);
    const s = new InterviewSession(caseDoc(), { chat, sleep: async () => {} });
    assert.equal((await s.ask("Hello?")).text, "Hello.");
    assert.equal(calls.length, 2);
  });

  test("empty questions are refused without calling the model", async () => {
    const { chat, calls } = scriptedChat(["x"]);
    await assert.rejects(new InterviewSession(caseDoc(), { chat }).ask("   "), /empty/);
    assert.equal(calls.length, 0);
  });

  test("restart clears the conversation but keeps the patient and personality", async () => {
    const { chat, calls } = scriptedChat(["Hi.", "Hi again."]);
    const s = new InterviewSession(caseDoc(), { chat, personalityId: "frank-anxious-talkative" });
    await s.ask("Hello");
    s.restart();
    assert.deepEqual(s.history(), []);
    await s.ask("Hello again");
    assert.deepEqual(calls[1].map((m) => m.role), ["system", "user"]);
    assert.equal(s.personalityId, "frank-anxious-talkative");
  });

  test("the transcript holds the case, personality, prompt, every turn and totals", async () => {
    const { chat } = scriptedChat(["One.", "Two."]);
    const s = new InterviewSession(caseDoc(), { chat, now: FIXED });
    await s.ask("Q1");
    await s.ask("Q2");
    const t = s.transcript();
    assert.equal(t.caseId, "avelios-er-chest-tightness-001");
    assert.equal(t.personalityId, "frank-downplaying");
    assert.equal(t.systemPrompt, s.systemPrompt);
    assert.deepEqual(t.turns.map((x) => `${x.speaker}:${x.text}`), ["student:Q1", "patient:One.", "student:Q2", "patient:Two."]);
    assert.equal(t.totals.patientTurns, 2);
    assert.equal(t.totals.cachedTokens, 1800);
    const text = formatTranscript(t);
    assert.ok(text.includes("STUDENT: Q1\nPATIENT: One."));
    assert.ok(text.includes("2 patient turns"));
  });

  test("history() returns a copy, so callers cannot alter the conversation", async () => {
    const { chat } = scriptedChat(["Hi."]);
    const s = new InterviewSession(caseDoc(), { chat });
    await s.ask("Hello");
    const h = s.history();
    h[0].text = "tampered";
    assert.equal(s.history()[0].text, "Hello");
  });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { geminiProvider } from "../src/gemini-provider.mjs";

test("provider sends x-goog-api-key, sanitizes schema, parses tool call + usage", async () => {
  process.env.GOOGLE_API_KEY = "test-key-not-real";
  let seen;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    seen = { url, init };
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: "checking" },
                  { functionCall: { name: "lookup", args: { event_id: "evt_1" } } },
                ],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 10,
            candidatesTokenCount: 5,
            thoughtsTokenCount: 2,
            totalTokenCount: 17,
          },
        }),
    };
  };
  try {
    const provider = geminiProvider();
    const response = await provider.generate({
      messages: [
        { role: "system", content: "be brief" },
        { role: "user", content: "look up evt_1" },
      ],
      tools: [
        {
          name: "lookup",
          description: "look up an event",
          inputSchema: {
            type: "object",
            additionalProperties: false,
            properties: {
              event_id: { type: "string", additionalProperties: false },
            },
            required: ["event_id"],
          },
        },
      ],
    });
    assert.equal(seen.init.headers["x-goog-api-key"], "test-key-not-real");
    assert.equal(seen.init.headers.authorization, undefined);
    const payload = JSON.parse(seen.init.body);
    const params = payload.tools[0].functionDeclarations[0].parameters;
    assert.equal(params.additionalProperties, undefined);
    assert.equal(params.properties.event_id.additionalProperties, undefined);
    assert.equal(payload.systemInstruction.parts[0].text, "be brief");
    assert.equal(response.content, "checking");
    assert.deepEqual(response.toolCalls[0].arguments, { event_id: "evt_1" });
    assert.equal(response.usage.totalTokens, 17);
    assert.equal(response.usage.reasoningTokens, 2);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.GOOGLE_API_KEY;
  }
});

test("provider refuses to run without a key in env", async () => {
  delete process.env.GOOGLE_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  await assert.rejects(
    () => geminiProvider().generate({ messages: [], tools: [] }),
    /missing from environment/,
  );
});

// Custom Omega ModelProvider for Google Gemini.
//
// Why custom: Omega's built-in google route sends the API key as
// `Authorization: Bearer`, but the registered custom.gemini credential is
// bound to the `x-goog-api-key` header (the surrogate is only swapped in
// that header). This provider calls the Gemini API directly with
// `x-goog-api-key`, reading the key from the environment at call time.
// The key itself is never stored in code, logs, or run artifacts.

const HOST = "generativelanguage.googleapis.com";
const MODEL = process.env.NIGHTLEDGER_GEMINI_MODEL || "gemini-3-flash-preview";

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (part && typeof part.text === "string" ? part.text : ""))
    .filter(Boolean)
    .join("\n");
}

function toGeminiContents(messages) {
  const system = [];
  const contents = [];
  for (const message of messages) {
    const text = textOf(message.content);
    if (message.role === "system" || message.role === "developer") {
      if (text) system.push(text);
      continue;
    }
    if (message.role === "assistant") {
      const parts = [];
      if (text) parts.push({ text });
      for (const call of message.toolCalls || []) {
        parts.push({ functionCall: { name: call.name, args: call.arguments || {} } });
      }
      if (parts.length) contents.push({ role: "model", parts });
      continue;
    }
    if (message.role === "tool") {
      contents.push({
        role: "user",
        parts: [
          {
            functionResponse: {
              name: message.name || message.toolCallId || "tool",
              response: { result: text },
            },
          },
        ],
      });
      continue;
    }
    if (text) contents.push({ role: "user", parts: [{ text }] });
  }
  return { system, contents };
}

// Gemini functionDeclarations accept an OpenAPI subset, not full JSON
// Schema: unknown keywords (additionalProperties, $schema, ...) are a 400.
const SCHEMA_KEYS = new Set([
  "type",
  "format",
  "description",
  "nullable",
  "enum",
  "items",
  "properties",
  "required",
  "propertyOrdering",
  "minimum",
  "maximum",
  "minItems",
  "maxItems",
  "minLength",
  "maxLength",
  "pattern",
  "example",
  "default",
]);

function sanitizeSchema(schema) {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return schema;
  const out = {};
  for (const [key, value] of Object.entries(schema)) {
    if (!SCHEMA_KEYS.has(key)) continue;
    if (key === "properties" && value && typeof value === "object") {
      out.properties = Object.fromEntries(
        Object.entries(value).map(([name, sub]) => [name, sanitizeSchema(sub)]),
      );
    } else if (key === "items") {
      out.items = sanitizeSchema(value);
    } else {
      out[key] = value;
    }
  }
  if (!out.type) out.type = "object";
  return out;
}

export function geminiProvider() {
  return {
    id: "nightledger-gemini",
    supports: ["text"],
    requestModel: MODEL,
    async generate(request) {
      const apiKey =
        process.env.GOOGLE_API_KEY ||
        process.env.GEMINI_API_KEY ||
        process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      if (!apiKey) {
        throw new Error(
          "Gemini API key missing from environment (GOOGLE_API_KEY). Run via bin/node-gemini.",
        );
      }
      const { system, contents } = toGeminiContents(request.messages);
      const payload = { contents };
      if (system.length) {
        payload.systemInstruction = { parts: [{ text: system.join("\n\n") }] };
      }
      if (Array.isArray(request.tools) && request.tools.length) {
        payload.tools = [
          {
            functionDeclarations: request.tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              parameters: sanitizeSchema(tool.inputSchema),
            })),
          },
        ];
      }
      const generationConfig = {};
      if (typeof request.temperature === "number") {
        generationConfig.temperature = request.temperature;
      }
      if (typeof request.maxOutputTokens === "number") {
        generationConfig.maxOutputTokens = request.maxOutputTokens;
      }
      if (Object.keys(generationConfig).length) payload.generationConfig = generationConfig;

      const url = `https://${HOST}/v1beta/models/${MODEL}:generateContent`;
      const response = await fetch(url, {
        method: "POST",
        redirect: "manual",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(90_000),
      });
      const body = await response.text();
      if (!response.ok) {
        // Status + truncated body only; never echo the key or headers.
        throw new Error(`Gemini API ${response.status}: ${body.slice(0, 400)}`);
      }
      const data = JSON.parse(body);
      const candidate = (data.candidates || [])[0] || {};
      const parts = candidate.content?.parts || [];
      const content = parts
        .map((part) => (typeof part.text === "string" ? part.text : ""))
        .join("");
      const toolCalls = parts
        .filter((part) => part.functionCall)
        .map((part, index) => ({
          id: `gemini-call-${index}`,
          name: part.functionCall.name,
          arguments: part.functionCall.args || {},
        }));
      const usage = data.usageMetadata
        ? {
            inputTokens: data.usageMetadata.promptTokenCount || 0,
            outputTokens: data.usageMetadata.candidatesTokenCount || 0,
            reasoningTokens: data.usageMetadata.thoughtsTokenCount || 0,
            totalTokens: data.usageMetadata.totalTokenCount || 0,
          }
        : undefined;
      return { content, toolCalls, usage };
    },
  };
}

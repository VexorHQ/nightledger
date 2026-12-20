// src/investigate.mjs
// F3 — evidence-bound exception investigation

export async function investigateExceptions(store, provider, { maxCalls = 12 } = {}) {
  const openExceptions = store
    .prepare("SELECT * FROM exceptions WHERE status = 'open' ORDER BY id ASC LIMIT ?")
    .all(maxCalls);

  let investigated = 0;
  let explained = 0;
  let needsReview = 0;
  let callsUsed = 0;

  const ledgerCountPre = store.prepare("SELECT count(*) as count FROM ledger").get().count;

  for (const exc of openExceptions) {
    investigated++;
    const citations = JSON.parse(exc.citations_json);

    try {
      // Build evidence ONLY from cited eventIds in citations_json
      const evidenceEvents = [];
      for (const eventId of citations) {
        const row = store.prepare("SELECT payload_json FROM events WHERE event_id = ?").get(eventId);
        if (row) {
          evidenceEvents.push(JSON.parse(row.payload_json));
        } else {
          throw new Error(`Cited event ${eventId} not found in events table`);
        }
      }

      const prompt = `Investigate this exception:\nKind: ${exc.kind}\nDetail: ${exc.detail}\nBusiness ID: ${exc.business_id}\nAmount: ${exc.amount_minor}\n\nEvidence events:\n${JSON.stringify(evidenceEvents, null, 2)}`;

      callsUsed++;
      const response = await provider.generate({
        messages: [{ role: "user", content: prompt }],
        tools: [
          {
            name: "record_investigation",
            description: "Record the results of the exception investigation",
            inputSchema: {
              type: "object",
              properties: {
                classification: { type: "string" },
                citedEventIds: { type: "array", items: { type: "string" } },
                suggestedAction: { type: "string" },
                explanation: { type: "string" },
              },
              required: ["classification", "citedEventIds", "suggestedAction", "explanation"],
            },
          },
        ],
      });

      const toolCall = response.toolCalls?.find((tc) => tc.name === "record_investigation");
      if (!toolCall) {
        throw new Error("Provider did not return a structured investigation record");
      }

      const result = toolCall.arguments;

      // Auditor gate (deterministic, in code)
      const responseCitations = result.citedEventIds || [];
      const isValidCitations =
        responseCitations.length > 0 && responseCitations.every((id) => citations.includes(id));

      const hasClassification =
        typeof result.classification === "string" && result.classification.trim().length > 0;
      const hasAction = typeof result.suggestedAction === "string" && result.suggestedAction.trim().length > 0;
      const hasExplanation =
        typeof result.explanation === "string" && result.explanation.trim().length > 0;

      if (isValidCitations && hasClassification && hasAction && hasExplanation) {
        // On pass: status stays 'open' with explanation attached
        store
          .prepare("UPDATE exceptions SET detail = ?, citations_json = ?, status = 'open' WHERE id = ?")
          .run(result.explanation, JSON.stringify(responseCitations), exc.id);
        explained++;
      } else {
        let reason = "Auditor gate failed: ";
        if (!isValidCitations) reason += "Invalid/missing citations. ";
        if (!hasClassification) reason += "Missing classification. ";
        if (!hasAction) reason += "Missing action. ";
        if (!hasExplanation) reason += "Missing explanation. ";

        store
          .prepare("UPDATE exceptions SET status = 'needs_review', detail = ? WHERE id = ?")
          .run(`${exc.detail} | ${reason}`, exc.id);
        needsReview++;
      }
    } catch (err) {
      store
        .prepare("UPDATE exceptions SET status = 'needs_review', detail = ? WHERE id = ?")
        .run(`${exc.detail} | Investigation failed: ${err.message}`, exc.id);
      needsReview++;
    }
  }

  const ledgerCountPost = store.prepare("SELECT count(*) as count FROM ledger").get().count;
  if (ledgerCountPre !== ledgerCountPost) {
    throw new Error("Safety violation: Ledger count changed during investigation");
  }

  return { investigated, explained, needsReview, callsUsed };
}

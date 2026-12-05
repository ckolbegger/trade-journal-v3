import { plannedTradeSummary } from '../../domain/trade-summary.ts';
import type { ConfirmPlanResult, EntryDefinitionRecord, NarrativeAnswer, PlannedTradeDetail } from '../../app/types.ts';

// Builds the Trade Detail view of a just-confirmed Plan from the command's post-commit result,
// so presenting the success needs no read back (AC-RESP-001).
export function confirmedDetail(
  success: Extract<ConfirmPlanResult, { readonly kind: 'Confirmed' }>,
  definition: EntryDefinitionRecord,
  labels: PlannedTradeDetail['labels'],
): PlannedTradeDetail {
  const { trade, derivation, entry, payoff, holdings, contractExpiration } = success.postCommit;
  const prompts = new Map(definition.prompts.map((p) => [p.id, p]));
  return {
    tradeId: trade.tradeId,
    factRevision: trade.factRevision,
    plan: {
      underlying: trade.plan.underlying,
      planTime: trade.plan.economicTime,
      thesis: trade.plan.thesis,
      invalidation: trade.plan.invalidation,
      ...(trade.plan.exerciseIntent && { exerciseIntent: trade.plan.exerciseIntent }),
      legs: trade.plan.legs,
      stops: trade.plan.stops,
      targets: trade.plan.targets,
    },
    holdings,
    lifecycle: { stored: trade.storedLifecycle, agreement: derivation.agreement },
    baseline: derivation.baseline,
    // As Trade Views gives a Planned Detail: the Plan's total quantity at its first leg's intended entry.
    summary: plannedTradeSummary(trade.plan.legs),
    ...(contractExpiration && { contractExpiration }),
    payoff,
    labels,
    journal: [
      {
        id: entry.id,
        entryType: 'Plan Reflection',
        entryTypeKey: 'entry-type.plan-reflection',
        source: 'Plan Confirmation',
        anchor: entry.anchor,
        momentTime: entry.momentTime,
        authoredTime: entry.authoredTime,
        responses: entry.responses.map(({ promptId, value }) => {
          const prompt = prompts.get(promptId);
          const answer: NarrativeAnswer =
            value.kind === 'Option'
              ? {
                  kind: 'Option',
                  label: (prompt?.kind === 'SingleSelect' ? prompt.options.find((o) => o.id === value.optionId)?.label : undefined) ?? value.optionId,
                }
              : value;
          return { prompt: prompt?.text ?? promptId, answer };
        }),
      },
    ],
  };
}

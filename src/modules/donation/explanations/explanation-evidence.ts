import type { DonationRecommendationService } from '../services/donation-recommendation.service';

type Suggestion = Awaited<
  ReturnType<DonationRecommendationService['find']>
>['suggestions'][number];
type Phrase = [string, string];

export type Evidence = {
  id: number;
  code: string;
  kind: 'reason' | 'check';
  phrases: Phrase;
};

export const evidenceVersion = '1';

export function collectEvidence(suggestion: Suggestion): Evidence[] {
  const dimension =
    suggestion.attribute === 'seat_width_cm'
      ? 'largura do assento'
      : 'numeração';
  const value = `${suggestion.offered}${suggestion.attribute === 'seat_width_cm' ? ' cm' : ''}`;
  const reasons: Record<string, Phrase> = {
    SEMANTIC_MATCH: [
      'A descrição do pedido se parece com a descrição do item doado.',
      'A busca encontrou o pedido pela semelhança entre as descrições.',
    ],
    MEASUREMENT_MATCH: [
      `A ${dimension} registrada nos dois cadastros coincide: ${value}.`,
      `O pedido e a doação têm a mesma ${dimension} registrada: ${value}.`,
    ],
    TYPE_MATCH: [
      'A busca encontrou uma correspondência de tipo entre a doação e o pedido.',
      'A doação apareceu porque o tipo do item foi associado ao pedido.',
    ],
  };
  const checks: Record<string, Phrase> = {
    DONATION_TYPE_INFERRED: [
      'Confira o tipo sugerido pelo nome da doação.',
      'Confirme o tipo do item doado.',
    ],
    NEED_TYPE_INFERRED: [
      'Confira o tipo sugerido pelo texto do pedido.',
      'Confirme qual tipo de item foi solicitado.',
    ],
    SEMANTIC_TYPE_CONFIRMATION: [
      'Confirme se o tipo do item atende ao pedido.',
      'Confira se o item doado é o tipo que a pessoa precisa.',
    ],
    GENERIC_ITEM_CONFIRMATION: [
      'Confira se o produto específico atende ao pedido.',
      'Confirme qual produto da categoria foi solicitado.',
    ],
    DONATION_MEASUREMENT_MISSING: [
      `Confira a ${dimension} da doação.`,
      `Verifique a ${dimension} do item doado.`,
    ],
    NEED_MEASUREMENT_MISSING: [
      `Confira a ${dimension} do pedido.`,
      `Verifique a ${dimension} que a pessoa precisa.`,
    ],
    QUANTITY_UNKNOWN: [
      'Confirme a quantidade necessária.',
      'Confira quantas unidades foram solicitadas.',
    ],
  };

  const reason =
    Object.prototype.hasOwnProperty.call(reasons, suggestion.reason) &&
    (suggestion.reason !== 'MEASUREMENT_MATCH' ||
      Boolean(
        suggestion.attribute &&
          Number.isFinite(suggestion.offered) &&
          suggestion.offered === suggestion.requested
      ))
      ? suggestion.reason
      : 'TYPE_MATCH';
  const evidence: Evidence[] = [
    {
      id: 1,
      kind: 'reason',
      code: reason,
      phrases: reasons[reason],
    },
  ];
  for (const code of new Set(suggestion.checks as string[])) {
    evidence.push({
      id: evidence.length + 1,
      kind: 'check',
      code: Object.prototype.hasOwnProperty.call(checks, code)
        ? code
        : 'CHECK_RECORDED_DATA',
      phrases: (Object.prototype.hasOwnProperty.call(checks, code)
        ? checks[code]
        : undefined) ?? [
        'Confira os dados do pedido antes da destinação.',
        'Verifique os dados do pedido com a família.',
      ],
    });
  }
  return evidence;
}

export function groundedPlan(value: unknown, evidence: Evidence[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { order, style } = value as Record<string, unknown>;
  if (
    Object.keys(value).length !== 2 ||
    (style !== 0 && style !== 1) ||
    !Array.isArray(order) ||
    order.length !== evidence.length ||
    new Set(order).size !== evidence.length
  )
    return null;
  const byId = new Map(evidence.map((item) => [item.id, item]));
  if (order.some((id) => !Number.isInteger(id) || !byId.has(id))) return null;
  return { order: order.map((id) => byId.get(id)), style } as {
    order: Evidence[];
    style: 0 | 1;
  };
}

export function renderEvidence(evidence: Evidence[], style: 0 | 1 = 0) {
  return {
    reason: evidence.find((item) => item.kind === 'reason').phrases[style],
    checks: evidence
      .filter((item) => item.kind === 'check')
      .map((item) => item.phrases[style]),
  };
}

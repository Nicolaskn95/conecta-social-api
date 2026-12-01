import { DonationRecommendationService } from './donation-recommendation.service';
import { SemanticUnavailable } from '../semantic/semantic-recommendation.service';
import { NeedStatus } from '@/domain/enums';
import { RecommendationNeed } from '@/domain/repositories/need.repository';

describe('DonationRecommendationService', () => {
  it('prioriza pedidos compatíveis de lotes posteriores e exclui medidas diferentes e pedidos cobertos', async () => {
    const type = {
      id: 'type',
      code: 'SNEAKERS',
      name: 'Tênis',
      aliases: ['tênis'],
      category_id: 'category',
    };
    const date = new Date('2026-01-01T00:00:00Z');
    const need = (id: string, size?: number): RecommendationNeed => ({
      id,
      id_family: 'family',
      id_beneficiary: null,
      item_type_id: type.id,
      description: null,
      requested_quantity: 1,
      specifications: size ? { shoe_size_br: size } : null,
      status: NeedStatus.OPEN,
      created_by: null,
      created_at: date,
      updated_at: date,
      version: 0,
      family: { name: 'Família', active: true },
      beneficiary: null,
    });
    const first = Array.from({ length: 100 }, (_, index) =>
      need('review-' + String(index).padStart(3, '0'))
    );
    const service = new DonationRecommendationService(
      {
        findById: jest.fn().mockResolvedValue({
          name: 'Tênis',
          item_type_id: type.id,
          available: true,
          current_quantity: 2,
          category: { measure_unity: 'UN' },
          specifications: { shoe_size_br: 37 },
        }),
      } as never,
      { findActive: jest.fn().mockResolvedValue([type]) } as never,
      {
        listForRecommendation: jest
          .fn()
          .mockResolvedValueOnce(first)
          .mockResolvedValueOnce([
            need('b', 37),
            need('a', 37),
            need('wrong', 38),
            need('covered', 37),
          ]),
      } as never,
      {
        needQuantitiesFor: jest
          .fn()
          .mockResolvedValue(
            new Map([
              ['covered', { separated_quantity: 1, received_quantity: 0 }],
            ])
          ),
      } as never,
      {} as never
    );

    const result = await service.find('donation');
    expect(result.suggestions.map((item) => item.id_need)).toEqual([
      'a',
      'b',
      'review-000',
      'review-001',
      'review-002',
    ]);
    expect(result.suggestions[0]).toMatchObject({
      classification: 'COMPATIBLE',
      max_separable_quantity: 1,
    });
    expect(result.suggestions[2]).toMatchObject({
      classification: 'REVIEW',
      checks: ['NEED_MEASUREMENT_MISSING'],
    });
  });

  it('recupera uma paráfrase para conferência, exclui dimensão incompatível e volta às regras se o modelo falhar', async () => {
    const type = {
      id: 'wheel',
      code: 'WHEELCHAIR',
      name: 'Cadeira de rodas',
      aliases: [],
    };
    const candidate = {
      id_family: 'family',
      id_beneficiary: null,
      item_type_id: null,
      description:
        'Equipamento com rodas e assento para se deslocar dentro de casa.',
      requested_quantity: 1,
      created_at: new Date('2026-01-01T00:00:00Z'),
      family: { name: 'Família', active: true },
    };
    const rows = [
      { ...candidate, id: 'relevant', specifications: { seat_width_cm: 44 } },
      { ...candidate, id: 'wrong', specifications: { seat_width_cm: 46 } },
      {
        ...candidate,
        id: 'different-kind',
        specifications: { shoe_size_br: 44 },
      },
      { ...candidate, id: 'covered', specifications: { seat_width_cm: 44 } },
    ];
    const score = jest
      .fn()
      .mockResolvedValue(new Map(rows.map((row) => [row.id, 0.95])));
    const query = jest.fn().mockResolvedValue([1]);
    const service = new DonationRecommendationService(
      {
        findById: jest.fn().mockResolvedValue({
          name: type.name,
          item_type_id: type.id,
          available: true,
          current_quantity: 2,
          specifications: { seat_width_cm: 44 },
        }),
      } as never,
      { findActive: jest.fn().mockResolvedValue([type]) } as never,
      { listForRecommendation: jest.fn().mockResolvedValue(rows) } as never,
      {
        needQuantitiesFor: jest
          .fn()
          .mockResolvedValue(
            new Map([
              ['covered', { separated_quantity: 1, received_quantity: 0 }],
            ])
          ),
      } as never,
      { query, score, model: 'test-model' } as never
    );

    const rules = await service.find('donation');
    expect(rules).toMatchObject({ served_mode: 'rules', status: 'NO_MATCHES' });
    expect(query).not.toHaveBeenCalled();

    const hybrid = await service.find('donation', 'hybrid');
    expect(hybrid).toMatchObject({
      served_mode: 'hybrid',
      suggestions: [
        {
          id_need: 'relevant',
          reason: 'SEMANTIC_MATCH',
          classification: 'REVIEW',
          checks: ['SEMANTIC_TYPE_CONFIRMATION'],
        },
      ],
    });
    expect(
      score.mock.calls[0][1].map((row: { id: string }) => row.id)
    ).not.toContain('wrong');

    query.mockRejectedValueOnce(new SemanticUnavailable('TIMEOUT'));
    const fallback = await service.find('donation', 'hybrid');
    expect(fallback).toMatchObject({
      requested_mode: 'hybrid',
      served_mode: 'rules',
      fallback_reason: 'TIMEOUT',
      suggestions: rules.suggestions,
    });
  });
});

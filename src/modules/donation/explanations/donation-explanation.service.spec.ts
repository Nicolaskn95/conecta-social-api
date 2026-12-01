import { NotFoundException } from '@nestjs/common';
import { DonationExplanationService } from './donation-explanation.service';

const suggestion = {
  id_need: 'need',
  need_label: 'Descrição com texto livre',
  family_name: 'Nome da família',
  beneficiary_name: 'Nome da pessoa',
  type_name: 'Nome livre',
  reason: 'SEMANTIC_MATCH',
  classification: 'REVIEW',
  attribute: 'seat_width_cm',
  offered: 44,
  requested: 44,
  checks: ['SEMANTIC_TYPE_CONFIRMATION', 'QUANTITY_UNKNOWN'],
};

describe('DonationExplanationService', () => {
  const find = jest.fn();
  const generate = jest.fn();
  const service = new DonationExplanationService(
    { find } as never,
    { generate } as never
  );
  const environment = process.env;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = {
      ...environment,
      RECOMMENDATION_RAG_ENABLED: 'true',
      DATABASE_PROVIDER: 'postgres',
      DATABASE_URL: 'postgresql://localhost/conecta_synthetic_demo',
    };
    find.mockResolvedValue({
      suggestions: [suggestion],
      served_mode: 'hybrid',
    });
  });

  afterEach(() => {
    process.env = environment;
    jest.useRealTimers();
  });

  it('reconsulta a sugestão e leva apenas evidências aprovadas ao modelo', async () => {
    generate.mockResolvedValue({ order: [1, 3, 2], style: 1 });
    const result = await service.explain('donation', 'need', 'hybrid');
    expect(find).toHaveBeenCalledWith('donation', 'hybrid');
    expect(generate).toHaveBeenCalledWith([
      { id: 1, kind: 'reason', code: 'SEMANTIC_MATCH' },
      { id: 2, kind: 'check', code: 'SEMANTIC_TYPE_CONFIRMATION' },
      { id: 3, kind: 'check', code: 'QUANTITY_UNKNOWN' },
    ]);
    expect(result).toMatchObject({
      source: 'generated',
      reason: 'A busca encontrou o pedido pela semelhança entre as descrições.',
      checks: [
        'Confira quantas unidades foram solicitadas.',
        'Confira se o item doado é o tipo que a pessoa precisa.',
      ],
    });
  });

  it.each([
    { order: [1, 2], style: 0 },
    { order: [1, 2, 90], style: 0 },
    { order: [1, 2, 2], style: 0 },
    { order: [1, 2, 3], style: '48 cm' },
    {
      order: [1, 2, 3],
      style: 0,
      statement: 'Tem certeza da compatibilidade.',
    },
    null,
  ])(
    'preserva as pendências se a resposta for inválida: %j',
    async (output) => {
      generate.mockResolvedValue(output);
      expect(await service.explain('donation', 'need', 'hybrid')).toMatchObject(
        {
          source: 'rules',
          fallback_reason: 'INVALID_OUTPUT',
          checks: [
            'Confirme se o tipo do item atende ao pedido.',
            'Confirme a quantidade necessária.',
          ],
        }
      );
    }
  );

  it('rejeita uma sugestão ausente da lista atual', async () => {
    await expect(
      service.explain('donation', 'outdated', 'hybrid')
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(generate).not.toHaveBeenCalled();
  });

  it('usa as regras em bases operacionais mesmo com a flag ligada', async () => {
    process.env.DATABASE_URL = 'postgresql://localhost/operacional';
    expect(await service.explain('donation', 'need', 'hybrid')).toMatchObject({
      source: 'rules',
      fallback_reason: 'DISABLED',
    });
    expect(generate).not.toHaveBeenCalled();
  });

  it('continua por regras se o modelo falhar', async () => {
    generate.mockRejectedValue(new Error('serviço indisponível'));
    expect(await service.explain('donation', 'need', 'hybrid')).toMatchObject({
      source: 'rules',
      fallback_reason: 'GENERATION_ERROR',
    });
  });

  it('continua por regras ao exceder o tempo limite', async () => {
    jest.useFakeTimers();
    generate.mockReturnValue(new Promise(() => {}));
    const result = service.explain('donation', 'need', 'hybrid');
    await jest.advanceTimersByTimeAsync(3500);
    await expect(result).resolves.toMatchObject({
      source: 'rules',
      fallback_reason: 'TIMEOUT',
    });
  });
});

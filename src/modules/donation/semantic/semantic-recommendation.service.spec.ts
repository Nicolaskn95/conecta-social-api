import { createHash } from 'node:crypto';
import { SemanticRecommendationService } from './semantic-recommendation.service';

describe('SemanticRecommendationService', () => {
  it('ignora vetores quando a descrição viva mudou após a indexação', async () => {
    const vector = [1, ...Array<number>(383).fill(0)];
    const text = 'Equipamento com rodas para circular dentro de casa.';
    const rows = {
      find: jest.fn().mockResolvedValue([
        {
          need_id: 'restored',
          text_hash: createHash('sha256').update(text).digest('hex'),
          vector,
        },
        {
          need_id: 'stale',
          text_hash: createHash('sha256').update(text).digest('hex'),
          vector,
        },
      ]),
    };
    const service = new SemanticRecommendationService(
      {} as never,
      rows as never,
      {} as never,
      {} as never
    );
    const scores = await service.score(
      vector,
      [
        { id: 'restored', description: text },
        { id: 'stale', description: 'Materiais para reforma do telhado.' },
      ] as never,
      {} as never
    );
    expect([...scores.keys()]).toEqual(['restored']);
  });
});

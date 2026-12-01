import { Injectable, NotFoundException } from '@nestjs/common';
import { DonationRecommendationService } from '../services/donation-recommendation.service';
import {
  isSyntheticRecommendationDatabase,
  RecommendationMode,
} from '../semantic/semantic-recommendation.service';
import {
  collectEvidence,
  evidenceVersion,
  groundedPlan,
  renderEvidence,
} from './explanation-evidence';
import {
  explanationModel,
  ExplanationGeneratorService,
} from './explanation-generator.service';

const timeout = 3500;
const expired = Symbol('timeout');

@Injectable()
export class DonationExplanationService {
  constructor(
    private readonly recommendations: DonationRecommendationService,
    private readonly generator: ExplanationGeneratorService
  ) {}

  async explain(donationId: string, needId: string, mode: RecommendationMode) {
    const list = await this.recommendations.find(donationId, mode);
    const suggestion = list.suggestions.find((item) => item.id_need === needId);
    if (!suggestion)
      throw new NotFoundException(
        'A sugestão mudou. Atualize a lista para continuar.'
      );

    const evidence = collectEvidence(suggestion);
    const metadata = {
      evidence_version: evidenceVersion,
      served_mode: list.served_mode,
    };
    const fallback = (fallback_reason: string) => ({
      ...metadata,
      source: 'rules' as const,
      fallback_reason,
      ...renderEvidence(evidence),
    });
    if (
      process.env.RECOMMENDATION_RAG_ENABLED !== 'true' ||
      !isSyntheticRecommendationDatabase()
    ) {
      return fallback('DISABLED');
    }

    let timer: NodeJS.Timeout;
    try {
      const result = await Promise.race([
        this.generator.generate(
          evidence.map(({ id, code, kind }) => ({ id, code, kind }))
        ),
        new Promise<typeof expired>((resolve) => {
          timer = setTimeout(() => resolve(expired), timeout);
        }),
      ]);
      if (result === expired) return fallback('TIMEOUT');
      const plan = groundedPlan(result, evidence);
      if (!plan) return fallback('INVALID_OUTPUT');
      return {
        ...metadata,
        source: 'generated' as const,
        model: explanationModel,
        ...renderEvidence(plan.order, plan.style),
      };
    } catch {
      return fallback('GENERATION_ERROR');
    } finally {
      clearTimeout(timer);
    }
  }
}

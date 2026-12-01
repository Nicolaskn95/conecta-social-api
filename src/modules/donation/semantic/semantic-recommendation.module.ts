import { Module } from '@nestjs/common';
import { EmbeddingsService } from './embeddings.service';
import { SemanticRecommendationService } from './semantic-recommendation.service';

@Module({
  providers: [EmbeddingsService, SemanticRecommendationService],
  exports: [SemanticRecommendationService],
})
export class SemanticRecommendationModule {}

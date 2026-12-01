import { IsIn, IsOptional } from 'class-validator';
import type { RecommendationMode } from '../semantic/semantic-recommendation.service';

export class ExplainRecommendationDto {
  @IsOptional()
  @IsIn(['rules', 'hybrid'])
  mode?: RecommendationMode;
}

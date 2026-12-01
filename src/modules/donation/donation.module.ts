import { DonationExplanationService } from './explanations/donation-explanation.service';
import { ExplanationGeneratorService } from './explanations/explanation-generator.service';
import { Module } from '@nestjs/common';
import { DonationController } from './controllers/donation.controller';
import { DonationService } from './services/donation.service';
import { DonationImageService } from './services/donation-image.service';
import { DonationRecommendationService } from './services/donation-recommendation.service';
import { SemanticRecommendationModule } from './semantic/semantic-recommendation.module';
import { AuditLogModule } from '@/modules/audit-log/audit-log.module';

@Module({
  imports: [AuditLogModule, SemanticRecommendationModule],
  controllers: [DonationController],
  providers: [
    DonationService,
    DonationImageService,
    DonationRecommendationService,
    DonationExplanationService,
    ExplanationGeneratorService,
  ],
  exports: [DonationService],
})
export class DonationModule {}

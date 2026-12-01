import 'dotenv/config';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { parseArgs } from 'node:util';
import { DatabaseModule } from '@/infra/database/database.module';
import { SemanticRecommendationModule } from '@/modules/donation/semantic/semantic-recommendation.module';
import { SemanticRecommendationService } from '@/modules/donation/semantic/semantic-recommendation.service';
import { dedicatedUrl } from './storage';

async function main() {
  const {
    values: { provider, watch },
  } = parseArgs({
    options: { provider: { type: 'string' }, watch: { type: 'boolean' } },
  });
  if (provider !== 'postgres' && provider !== 'mongo') {
    throw new Error('Informe --provider postgres ou mongo.');
  }
  const uri = dedicatedUrl(provider);
  process.env.DATABASE_PROVIDER = provider;
  process.env[provider === 'postgres' ? 'DATABASE_URL' : 'MONGODB_URI'] = uri;

  @Module({ imports: [DatabaseModule.forRoot(), SemanticRecommendationModule] })
  class IndexModule {}

  const app = await NestFactory.createApplicationContext(IndexModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const index = app.get(SemanticRecommendationService);
    do {
      try {
        console.log(JSON.stringify(await index.rebuild()));
      } catch (error) {
        if (!watch) throw error;
        console.error(
          'Falha na atualização do índice. Nova tentativa em 60 segundos.'
        );
      }
      if (watch) await new Promise((resolve) => setTimeout(resolve, 60_000));
    } while (watch);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(
    String(error?.message ?? error).replace(
      /(?:postgres(?:ql)?|mongodb(?:\+srv)?):\/\/[^\s\x22]+/gi,
      '[conexão omitida]'
    )
  );
  process.exitCode = 1;
});

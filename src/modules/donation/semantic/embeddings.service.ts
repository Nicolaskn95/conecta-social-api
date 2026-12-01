import { Injectable } from '@nestjs/common';
import type { FeatureExtractionPipeline } from '@huggingface/transformers';

const source = 'Xenova/multilingual-e5-small';
const revision = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
export const embeddingModel = `${source}@${revision}/q8/text-v1`;
const dimension = 384;

@Injectable()
export class EmbeddingsService {
  private model?: Promise<FeatureExtractionPipeline>;

  async encode(
    kind: 'query' | 'passage',
    texts: string[]
  ): Promise<number[][]> {
    const extractor = await this.getModel();
    const output = await extractor(
      texts.map((text) => `${kind}: ${text}`),
      {
        pooling: 'mean',
        normalize: true,
      }
    );
    const vectors: number[][] = output.tolist();
    if (
      vectors.length !== texts.length ||
      vectors.some((v) => !validVector(v))
    ) {
      throw new Error('O modelo retornou um vetor inválido.');
    }
    return vectors;
  }

  private getModel() {
    if (!this.model) {
      this.model = this.loadModel().catch((error) => {
        this.model = undefined;
        throw error;
      });
    }
    return this.model;
  }

  private async loadModel(): Promise<FeatureExtractionPipeline> {
    const { env, pipeline } = await import('@huggingface/transformers');
    if (process.env.RECOMMENDATION_MODEL_CACHE) {
      env.cacheDir = process.env.RECOMMENDATION_MODEL_CACHE;
    }
    return pipeline<'feature-extraction'>('feature-extraction', source, {
      revision,
      dtype: 'q8',
      device: 'cpu',
      session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
    });
  }
}

export function validVector(vector: number[]) {
  return vector.length === dimension && vector.every(Number.isFinite);
}

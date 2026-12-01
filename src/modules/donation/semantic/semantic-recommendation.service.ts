import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  Donation,
  ItemSpecifications,
  ItemType,
  Need,
} from '@/domain/entities';
import { NeedStatus } from '@/domain/enums';
import { NeedEmbeddingRepository } from '@/domain/repositories/need-embedding.repository';
import { NeedRepository } from '@/domain/repositories/need.repository';
import { ItemTypeRepository } from '@/domain/repositories/item-type.repository';
import {
  EmbeddingsService,
  embeddingModel,
  validVector,
} from './embeddings.service';

export type RecommendationMode = 'rules' | 'hybrid';

export class SemanticUnavailable extends Error {
  constructor(
    readonly reason:
      | 'DISABLED'
      | 'INDEX_UNAVAILABLE'
      | 'TIMEOUT'
      | 'MODEL_ERROR'
      | 'INDEX_ERROR'
  ) {
    super(reason);
  }
}

const size = 64;
const encoderBatchSize = 16;
const minimumScore = 0.88;

export function isSyntheticRecommendationDatabase() {
  const provider = process.env.DATABASE_PROVIDER?.toLowerCase();
  const connection =
    provider === 'mongo' || provider === 'mongodb'
      ? process.env.MONGODB_URI
      : process.env.DATABASE_URL;
  if (!connection) return false;
  try {
    const url = new URL(connection);
    return (
      /^\/conecta_synthetic_[a-z0-9_]+$/.test(url.pathname) &&
      !url.searchParams.has('dbName')
    );
  } catch {
    return false;
  }
}

export function semanticEnabled() {
  return process.env.RECOMMENDATION_SEMANTIC_ENABLED === 'true' && isSyntheticRecommendationDatabase();
}

function operationalText(
  type: ItemType | undefined,
  text: string | null,
  specs: ItemSpecifications | null
) {
  const parts = [type?.name, text?.trim()];
  if (specs?.seat_width_cm != null)
    parts.push(`largura do assento ${specs.seat_width_cm} cm`);
  if (specs?.shoe_size_br != null)
    parts.push(`numeração ${specs.shoe_size_br}`);
  return [...new Set(parts.filter(Boolean))]
    .join('. ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hash(text: string) {
  return createHash('sha256').update(text).digest('hex');
}

function cosine(a: number[], b: number[]) {
  return a.reduce((sum, value, index) => sum + value * b[index], 0);
}

@Injectable()
export class SemanticRecommendationService {
  readonly model = embeddingModel;

  constructor(
    private readonly embeddings: EmbeddingsService,
    private readonly index: NeedEmbeddingRepository,
    private readonly needs: NeedRepository,
    private readonly types: ItemTypeRepository
  ) {}

  async query(donation: Donation, type: ItemType) {
    if (!semanticEnabled()) throw new SemanticUnavailable('DISABLED');
    if (
      !(await this.index.hasModel(this.model).catch(() => {
        throw new SemanticUnavailable('INDEX_ERROR');
      }))
    )
      throw new SemanticUnavailable('INDEX_UNAVAILABLE');

    let timer: NodeJS.Timeout;
    try {
      const [vector] = await Promise.race([
        this.embeddings.encode('query', [
          operationalText(type, donation.name, donation.specifications),
        ]),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new SemanticUnavailable('TIMEOUT')),
            1800
          );
        }),
      ]);
      return vector;
    } catch (error) {
      if (error instanceof SemanticUnavailable) throw error;
      throw new SemanticUnavailable('MODEL_ERROR');
    } finally {
      clearTimeout(timer);
    }
  }

  async score(query: number[], needs: Need[], type: ItemType) {
    if (!needs.length) return new Map<string, number>();
    const rows = await this.index
      .find(
        this.model,
        needs.map((need) => need.id)
      )
      .catch(() => {
        throw new SemanticUnavailable('INDEX_ERROR');
      });
    const byId = new Map(rows.map((row) => [row.need_id, row]));
    const scores = new Map<string, number>();
    for (const need of needs) {
      const row = byId.get(need.id);
      const liveText = operationalText(
        need.item_type_id ? type : undefined,
        need.description,
        need.specifications
      );
      if (
        row &&
        liveText &&
        row.text_hash === hash(liveText) &&
        validVector(row.vector)
      ) {
        const score = cosine(query, row.vector);
        if (score >= minimumScore) scores.set(need.id, score);
      }
    }
    return scores;
  }

  async rebuild() {
    const started = new Date();
    const catalog = new Map(
      (await this.types.findActive()).map((type) => [type.id, type])
    );
    const retained: string[] = [];
    let indexed = 0;
    for (let skip = 0; ; skip += size) {
      const needs = await this.needs.list(
        { status: NeedStatus.OPEN },
        skip,
        size
      );
      const existing = new Map(
        (
          await this.index.find(
            this.model,
            needs.map((need) => need.id)
          )
        ).map((row) => [row.need_id, row])
      );
      const changed = needs.flatMap((need) => {
        const type = catalog.get(need.item_type_id);
        if (need.item_type_id && !type) return [];
        if (!type && !need.description?.trim()) return [];
        const text = operationalText(
          type,
          need.description,
          need.specifications
        );
        const text_hash = hash(text);
        retained.push(need.id);
        if (
          existing.get(need.id)?.text_hash === text_hash &&
          validVector(existing.get(need.id).vector)
        )
          return [];
        return [{ need, text, text_hash }];
      });

      for (let start = 0; start < changed.length; start += encoderBatchSize) {
        const batch = changed.slice(start, start + encoderBatchSize);
        const unique = [...new Set(batch.map((row) => row.text))];
        const vectors = await this.embeddings.encode('passage', unique);
        const byText = new Map(
          unique.map((text, index) => [text, vectors[index]])
        );
        await this.index.upsert(
          batch.map((row) => ({
            need_id: row.need.id,
            model: this.model,
            text_hash: row.text_hash,
            vector: byText.get(row.text),
            indexed_at: started,
          }))
        );
        indexed += batch.length;
      }
      if (needs.length < size) break;
    }

    const removed = await this.index.removeExcept(
      this.model,
      retained,
      started
    );
    return {
      model: this.model,
      indexed,
      unchanged: retained.length - indexed,
      removed,
    };
  }
}

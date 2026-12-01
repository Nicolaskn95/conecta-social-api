export interface NeedEmbedding {
  need_id: string;
  model: string;
  text_hash: string;
  vector: number[];
  indexed_at: Date;
}

export abstract class NeedEmbeddingRepository {
  abstract hasModel(model: string): Promise<boolean>;
  abstract find(model: string, ids: string[]): Promise<NeedEmbedding[]>;
  abstract upsert(entries: NeedEmbedding[]): Promise<void>;
  abstract removeExcept(
    model: string,
    retained: string[],
    before: Date
  ): Promise<number>;
}

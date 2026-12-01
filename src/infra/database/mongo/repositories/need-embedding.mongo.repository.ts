import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  NeedEmbedding,
  NeedEmbeddingRepository,
} from '@/domain/repositories/need-embedding.repository';
import { NeedEmbeddingDoc } from '../schemas/need-embedding.schema';

@Injectable()
export class NeedEmbeddingMongoRepository extends NeedEmbeddingRepository {
  constructor(
    @InjectModel(NeedEmbeddingDoc.name)
    private readonly rows: Model<NeedEmbeddingDoc>
  ) {
    super();
  }

  async hasModel(model: string) {
    return !!(await this.rows.exists({ model }));
  }

  find(model: string, ids: string[]) {
    return this.rows
      .find({ model, need_id: { $in: ids } }, { _id: 0 })
      .lean()
      .exec();
  }

  async upsert(entries: NeedEmbedding[]) {
    await this.rows.init();
    await this.rows.bulkWrite(
      entries.map((entry) => ({
        updateOne: {
          filter: { model: entry.model, need_id: entry.need_id },
          update: { $set: entry },
          upsert: true,
        },
      }))
    );
  }

  async removeExcept(model: string, retained: string[], before: Date) {
    const result = await this.rows
      .deleteMany({
        model,
        need_id: { $nin: retained },
        indexed_at: { $lt: before },
      })
      .exec();
    return result.deletedCount;
  }
}

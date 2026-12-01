import { Injectable } from '@nestjs/common';
import {
  NeedEmbedding,
  NeedEmbeddingRepository,
} from '@/domain/repositories/need-embedding.repository';
import { PrismaService } from '../prisma.service';

@Injectable()
export class NeedEmbeddingPrismaRepository extends NeedEmbeddingRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hasModel(model: string) {
    return !!(await this.prisma.needEmbedding.findFirst({
      where: { model },
      select: { need_id: true },
    }));
  }

  find(model: string, ids: string[]) {
    return this.prisma.needEmbedding.findMany({
      where: { model, need_id: { in: ids } },
    });
  }

  async upsert(entries: NeedEmbedding[]) {
    await this.prisma.$transaction(
      entries.map((entry) =>
        this.prisma.needEmbedding.upsert({
          where: {
            model_need_id: { model: entry.model, need_id: entry.need_id },
          },
          create: entry,
          update: {
            text_hash: entry.text_hash,
            vector: entry.vector,
            indexed_at: entry.indexed_at,
          },
        })
      )
    );
  }

  async removeExcept(model: string, retained: string[], before: Date) {
    const result = await this.prisma.needEmbedding.deleteMany({
      where: {
        model,
        need_id: { notIn: retained },
        indexed_at: { lt: before },
      },
    });
    return result.count;
  }
}

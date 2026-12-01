import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLog } from '@/domain/entities';
import {
  AuditLogEntry,
  AuditLogFilters,
  AuditLogRepository,
  CreateAuditLogData,
} from '@/domain/repositories';
import { TransactionContext } from '@/domain/transaction/transaction-manager';
import { PrismaService } from '../prisma.service';
import { resolvePrismaClient, toDomain } from '../prisma-transaction-manager';

const auditFields = {
  id: true,
  entity_type: true,
  entity_id: true,
  action_type: true,
  actor_employee_id: true,
  actor_role: true,
  message: true,
  created_at: true,
  actor_employee: { select: { name: true, surname: true } },
} satisfies Prisma.AuditLogSelect;

function toEntry({
  actor_employee,
  ...entry
}: Prisma.AuditLogGetPayload<{ select: typeof auditFields }>): AuditLogEntry {
  return {
    ...toDomain<Omit<AuditLogEntry, 'actor_name'>>(entry),
    actor_name: actor_employee
      ? [actor_employee.name, actor_employee.surname]
          .filter(Boolean)
          .join(' ') || null
      : null,
  };
}

@Injectable()
export class AuditLogPrismaRepository extends AuditLogRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(filters: AuditLogFilters, skip: number, take: number) {
    const rows = await this.prisma.auditLog.findMany({
      where: {
        actor_employee_id: filters.actorId,
        action_type: filters.actionType,
        entity_type: filters.entityType,
        created_at: { gte: filters.from, lt: filters.before },
      },
      select: auditFields,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      skip,
      take,
    });
    return rows.map(toEntry);
  }

  async findById(id: string) {
    const row = await this.prisma.auditLog.findUnique({
      where: { id },
      select: auditFields,
    });
    return row ? toEntry(row) : null;
  }

  async create(
    data: CreateAuditLogData,
    ctx?: TransactionContext
  ): Promise<AuditLog> {
    const client = resolvePrismaClient(this.prisma, ctx);
    return toDomain(
      await client.auditLog.create({
        data: {
          ...data,
          metadata: data.metadata as Prisma.InputJsonValue | undefined,
        },
      })
    );
  }
}

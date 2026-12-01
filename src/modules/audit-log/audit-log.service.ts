import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditActionType, AuditEntityType, EmployeeRole } from '@/domain/enums';
import { Employee, JsonValue } from '@/domain/entities';
import { AuditLogRepository } from '@/domain/repositories';
import { TransactionContext } from '@/domain/transaction/transaction-manager';

import { AuditLogQueryDto } from './audit-log-query.dto';

export interface AuditLogInput {
  entityType: AuditEntityType;
  entityId: string;
  actionType: AuditActionType;
  message: string;
  metadata?: JsonValue;
  actor?: Pick<Employee, 'id' | 'role'> | null;
  ctx?: TransactionContext;
  tx?: any; // Compatibilidade com código legado que passa tx
}

@Injectable()
export class AuditLogService {
  constructor(private readonly auditLogRepository: AuditLogRepository) {}

  async list(query: AuditLogQueryDto) {
    const { page, limit, actorId, actionType, entityType } = query;
    const from = query.from ? new Date(query.from) : undefined;
    const before = query.before ? new Date(query.before) : undefined;

    if (
      (from && !Number.isFinite(from.getTime())) ||
      (before && !Number.isFinite(before.getTime())) ||
      (from && before && from >= before)
    ) {
      throw new BadRequestException('Período inválido.');
    }

    const entries = await this.auditLogRepository.list(
      { actorId, actionType, entityType, from, before },
      (page - 1) * limit,
      limit + 1
    );

    return {
      items: entries.slice(0, limit),
      page,
      hasNextPage: entries.length > limit,
    };
  }

  async findById(id: string) {
    const entry = await this.auditLogRepository.findById(id);
    if (!entry) throw new NotFoundException('Atividade não encontrada.');
    return entry;
  }

  async write(input: AuditLogInput) {
    const ctx = input.ctx ?? (input.tx ? (input.tx as any) : undefined);

    return this.auditLogRepository.create(
      {
        entity_type: input.entityType,
        entity_id: input.entityId,
        action_type: input.actionType,
        actor_employee_id: input.actor?.id,
        actor_role: (input.actor?.role as EmployeeRole | undefined) ?? null,
        message: input.message,
        metadata: input.metadata,
      },
      ctx
    );
  }
}

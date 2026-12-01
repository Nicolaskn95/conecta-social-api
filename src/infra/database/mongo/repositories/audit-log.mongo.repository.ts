import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { AuditLog } from '@/domain/entities';
import {
  AuditLogEntry,
  AuditLogFilters,
  AuditLogRepository,
  CreateAuditLogData,
} from '@/domain/repositories';
import { TransactionContext } from '@/domain/transaction/transaction-manager';
import { AuditLogDoc, EmployeeDoc } from '../schemas';
import { toEntity } from '../mappers/to-entity';
import { resolveMongoSession } from '../mongo-transaction-manager';

const auditFields =
  '_id entity_type entity_id action_type actor_employee_id actor_role message created_at';

@Injectable()
export class AuditLogMongoRepository extends AuditLogRepository {
  constructor(
    @InjectModel(AuditLogDoc.name)
    private readonly auditLogModel: Model<AuditLogDoc>,
    @InjectModel(EmployeeDoc.name)
    private readonly employeeModel: Model<EmployeeDoc>
  ) {
    super();
  }

  async list(filters: AuditLogFilters, skip: number, take: number) {
    const query: FilterQuery<AuditLogDoc> = {};
    if (filters.actorId) query.actor_employee_id = filters.actorId;
    if (filters.actionType) query.action_type = filters.actionType;
    if (filters.entityType) query.entity_type = filters.entityType;
    if (filters.from || filters.before) {
      query.created_at = {
        ...(filters.from && { $gte: filters.from }),
        ...(filters.before && { $lt: filters.before }),
      };
    }

    const rows = await this.auditLogModel
      .find(query, auditFields)
      .sort({ created_at: -1, _id: -1 })
      .skip(skip)
      .limit(take)
      .lean()
      .exec();
    return this.withActorNames(rows);
  }

  async findById(id: string) {
    const row = await this.auditLogModel
      .findById(id, auditFields)
      .lean()
      .exec();
    if (!row) return null;
    const [entry] = await this.withActorNames([row]);
    return entry;
  }

  private async withActorNames(rows: AuditLogDoc[]): Promise<AuditLogEntry[]> {
    const ids = Array.from(
      new Set(
        rows.flatMap((row) =>
          row.actor_employee_id ? [row.actor_employee_id] : []
        )
      )
    );
    const actors = ids.length
      ? await this.employeeModel
          .find({ _id: { $in: ids } }, '_id name surname')
          .lean()
          .exec()
      : [];
    const names = new Map(
      actors.map((actor) => [
        actor._id,
        [actor.name, actor.surname].filter(Boolean).join(' '),
      ])
    );

    return rows.map((row) => ({
      ...toEntity<Omit<AuditLogEntry, 'actor_name'>>(row),
      actor_employee_id: row.actor_employee_id ?? null,
      actor_role: row.actor_role ?? null,
      actor_name: names.get(row.actor_employee_id) || null,
    }));
  }

  async create(
    data: CreateAuditLogData,
    ctx?: TransactionContext
  ): Promise<AuditLog> {
    const session = resolveMongoSession(ctx);
    const [created] = await this.auditLogModel.create([data], { session });
    return toEntity<AuditLog>(created);
  }
}

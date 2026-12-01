import { AuditLog, JsonValue } from '../entities';
import { AuditActionType, AuditEntityType, EmployeeRole } from '../enums';
import { TransactionContext } from '../transaction/transaction-manager';

export interface CreateAuditLogData {
  entity_type: AuditEntityType;
  entity_id: string;
  action_type: AuditActionType;
  actor_employee_id?: string | null;
  actor_role?: EmployeeRole | null;
  message: string;
  metadata?: JsonValue;
}

export type AuditLogEntry = Omit<AuditLog, 'metadata'> & {
  actor_name: string | null;
};

export interface AuditLogFilters {
  actorId?: string;
  actionType?: AuditActionType;
  entityType?: AuditEntityType;
  from?: Date;
  before?: Date;
}

export abstract class AuditLogRepository {
  abstract list(
    filters: AuditLogFilters,
    skip: number,
    take: number
  ): Promise<AuditLogEntry[]>;
  abstract findById(id: string): Promise<AuditLogEntry | null>;

  abstract create(
    data: CreateAuditLogData,
    ctx?: TransactionContext
  ): Promise<AuditLog>;
}

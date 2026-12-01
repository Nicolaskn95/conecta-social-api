import { randomUUID } from 'node:crypto';
import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { AuditActionType, AuditEntityType, EmployeeRole } from '@/domain/enums';
import { AuditLogRepository } from '@/domain/repositories';
import { AuditLogController } from './audit-log.controller';
import { AuditLogService } from './audit-log.service';

describe('AuditLogController', () => {
  const logId = randomUUID();
  const actorId = randomUUID();
  const entry = {
    id: logId,
    entity_type: AuditEntityType.DONATION_TO_FAMILY,
    entity_id: randomUUID(),
    action_type: AuditActionType.UPDATE_STATUS,
    actor_employee_id: actorId,
    actor_name: 'Pessoa de Teste',
    actor_role: EmployeeRole.VOLUNTEER,
    created_at: new Date('2026-01-02T10:00:00Z'),
    message: 'Recebimento confirmado.',
  };
  const repository = { list: jest.fn(), findById: jest.fn() };
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuditLogController],
      providers: [
        AuditLogService,
        { provide: AuditLogRepository, useValue: repository },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context.switchToHttp().getRequest();
          const role = req.headers.authorization;
          if (!role) throw new UnauthorizedException();
          req.user = { role };
          return true;
        },
      })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true })
    );
    await app.init();
  });

  beforeEach(() => jest.clearAllMocks());
  afterAll(() => app.close());

  it.each([
    [undefined, 401],
    [EmployeeRole.MANAGER, 403],
    [EmployeeRole.VOLUNTEER, 403],
  ])('blocks role %s before reading either endpoint', async (role, status) => {
    for (const path of ['/audit-logs', `/audit-logs/${logId}`]) {
      const call = request(app.getHttpServer()).get(path);
      if (role) call.set('Authorization', role);
      await call.expect(status);
    }
    expect(repository.list).not.toHaveBeenCalled();
    expect(repository.findById).not.toHaveBeenCalled();
  });

  it('allows an administrator to filter a page and read one activity', async () => {
    repository.list.mockResolvedValue([entry, { ...entry, id: randomUUID() }]);
    repository.findById.mockResolvedValue(entry);
    const list = await request(app.getHttpServer())
      .get('/audit-logs')
      .query({ actorId, limit: 1, page: 2, entityType: entry.entity_type })
      .set('Authorization', EmployeeRole.ADMIN)
      .expect('Cache-Control', 'no-store')
      .expect(200);

    expect(repository.list).toHaveBeenCalledWith(
      expect.objectContaining({ actorId, entityType: entry.entity_type }),
      1,
      2
    );
    expect(list.body).toEqual({
      page: 2,
      hasNextPage: true,
      items: [{ ...entry, created_at: entry.created_at.toISOString() }],
    });

    const detail = await request(app.getHttpServer())
      .get(`/audit-logs/${logId}`)
      .set('Authorization', EmployeeRole.ADMIN)
      .expect(200);
    expect(detail.body).toEqual(list.body.items[0]);
  });
});

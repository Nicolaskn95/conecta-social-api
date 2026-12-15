import { randomUUID } from 'node:crypto';
import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { DonationExplanationService } from '../explanations/donation-explanation.service';
import { DonationRecommendationService } from '../services/donation-recommendation.service';
import { DonationService } from '../services/donation.service';
import { DonationController } from './donation.controller';

describe('DonationController', () => {
  const donationService = {
    create: jest.fn(),
  };
  const recommendations = {
    find: jest.fn(),
  };
  const explanations = {
    explain: jest.fn(),
  };

  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [DonationController],
      providers: [
        { provide: DonationService, useValue: donationService },
        { provide: DonationRecommendationService, useValue: recommendations },
        { provide: DonationExplanationService, useValue: explanations },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context.switchToHttp().getRequest();
          req.user = { id: randomUUID() };
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      })
    );
    await app.init();
  });

  beforeEach(() => jest.clearAllMocks());
  afterAll(() => app.close());

  it('builds Swagger OpenAPI document cleanly', () => {
    const config = new DocumentBuilder()
      .setTitle('API Conecta Social')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);

    expect(document.paths['/donations']).toBeDefined();
  });

  it('accepts multipart image upload with valid DTO fields', async () => {
    const categoryId = randomUUID();
    const created = { id: randomUUID(), name: 'Arroz' };
    donationService.create.mockResolvedValue(created);

    const response = await request(app.getHttpServer())
      .post('/donations')
      .field('category_id', categoryId)
      .field('name', 'Arroz')
      .field('initial_quantity', '5')
      .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), {
        filename: 'foto.png',
        contentType: 'image/png',
      })
      .expect(201);

    expect(response.body).toEqual(created);
    expect(donationService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        category_id: categoryId,
        name: 'Arroz',
        initial_quantity: 5,
      }),
      expect.objectContaining({
        originalname: 'foto.png',
        mimetype: 'image/png',
      }),
      expect.objectContaining({ id: expect.any(String) })
    );
  });

  it('rejects oversized multipart array index fields via fieldArrayIndexLimit', async () => {
    await request(app.getHttpServer())
      .post('/donations')
      .field('items[4294967294]', 'dos')
      .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), {
        filename: 'foto.png',
        contentType: 'image/png',
      })
      .expect(400);

    expect(donationService.create).not.toHaveBeenCalled();
  });
});

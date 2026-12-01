import {
  Controller,
  Post,
  Body,
  Get,
  Header,
  HttpCode,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginDto } from './dtos/login.dto';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
  ApiBearerAuth,
} from '@nestjs/swagger';

import { LoggedUser } from '@/common/decorator/user.decorator';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { Employee } from '@/domain/entities';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Header('Cache-Control', 'no-store')
  me(@LoggedUser() user: Employee) {
    return { id: user.id, role: user.role };
  }

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Realizar login e gerar token JWT' })
  @ApiBody({
    description: 'Credenciais de login',
    type: LoginDto,
  })
  @ApiResponse({ status: 200, description: 'Login realizado com sucesso' })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas' })
  async login(@Body() loginDto: LoginDto) {
    const user = await this.authService.validateUser(
      loginDto.email,
      loginDto.password
    );
    return this.authService.login(user);
  }
}

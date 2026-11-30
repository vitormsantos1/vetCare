// payments.controller.ts
import {
  Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post,
  Query, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth, ApiExcludeEndpoint, ApiOperation, ApiResponse, ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { createHash, timingSafeEqual } from 'crypto';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { ListPaymentsQueryDto } from './dto/list-payments-query.dto';

import { JwtAuthGuard } from 'src/auth/guards/auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard'; 
import { Roles } from 'src/auth/decorator/roles.decorator';

@ApiTags('Payments')
@ApiBearerAuth()
@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('appointments/:appointmentId/payments')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  @ApiOperation({
    summary: 'Gerar cobrança PIX da consulta' })
  @ApiResponse({ status: 201, description: 'Cobrança gerada' })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  @ApiResponse({ status: 403, description: 'Perfil sem permissão (só Administrador e Recepcionista)' })
  @ApiResponse({ status: 404, description: 'Consulta não encontrada' })
  @ApiResponse({
    status: 409,
    description: 'Consulta não aguarda pagamento, reserva expirada ou pagamento já existente',
  })
  @ApiResponse({ status: 422, description: 'Asaas recusou os dados (por exemplo, CPF do tutor inválido)' })
  @ApiResponse({ status: 502, description: 'Falha na comunicação com o Asaas' })
  create(
    @Param('appointmentId', ParseUUIDPipe) appointmentId: string,
    @Body() dto: CreatePaymentDto,
  ) {
    return this.paymentsService.create(appointmentId, dto);
  }

  @Get('payments')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  @ApiOperation({
    summary: 'Listar pagamentos',
    description: 'Lista paginada, do mais recente para o mais antigo. Filtre por status para ver o que falta receber.',
  })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  @ApiResponse({ status: 403, description: 'Perfil sem permissão' })
  findAll(@Query() query: ListPaymentsQueryDto) {
    return this.paymentsService.findAll(query);
  }

  @Get('payments/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  @ApiOperation({ summary: 'Buscar pagamento por ID' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  @ApiResponse({ status: 403, description: 'Perfil sem permissão' })
  @ApiResponse({ status: 404, description: 'Pagamento não encontrado' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.paymentsService.findOne(id);
  }

  @Patch('payments/:id/cancel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  @ApiOperation({
    summary: 'Cancelar pagamento pendente',
    description: 'Remove a cobrança no Asaas e marca o pagamento como CANCELED. Só vale para pagamentos pendentes.',
  })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  @ApiResponse({ status: 403, description: 'Perfil sem permissão' })
  @ApiResponse({ status: 404, description: 'Pagamento não encontrado' })
  @ApiResponse({ status: 409, description: 'O pagamento não está pendente' })
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.paymentsService.cancel(id);
  }

  @Post('payments/webhooks/asaas')
  @ApiExcludeEndpoint()
  @HttpCode(200)
  async webhook(
    @Headers('asaas-access-token') token: string | undefined,
    @Body() body: { event?: string; payment?: { id?: string } },
  ) {
    const expected = process.env.ASAAS_WEBHOOK_TOKEN;
    if (!expected || !token) throw new UnauthorizedException();

    const a = createHash('sha256').update(token).digest();
    const b = createHash('sha256').update(expected).digest();
    if (!timingSafeEqual(a, b)) throw new UnauthorizedException();

    await this.paymentsService.handleWebhook(body?.event, body?.payment?.id);
    return { received: true };
  }
}
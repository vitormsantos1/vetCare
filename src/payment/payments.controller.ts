// payments.controller.ts
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { createHash, timingSafeEqual } from 'crypto';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { ListPaymentsQueryDto } from './dto/list-payments-query.dto';
import { JwtAuthGuard } from 'src/auth/guards/auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorator/roles.decorator';


@ApiTags('Pagamentos')
@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('appointments/:appointmentId/payments')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  create(
    @Param('appointmentId', ParseUUIDPipe) appointmentId: string,
    @Body() dto: CreatePaymentDto,
  ) {
    return this.paymentsService.create(appointmentId, dto);
  }

  @Get('payments')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  findAll(@Query() query: ListPaymentsQueryDto) {
    return this.paymentsService.findAll(query);
  }

  @Get('payments/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.paymentsService.findOne(id);
  }

  @Patch('payments/:id/cancel')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.RECEPTIONIST)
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
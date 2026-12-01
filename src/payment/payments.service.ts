// payments.service.ts
import {
  BadGatewayException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AppointmentStatus, Payment, PaymentStatus, Prisma } from '@prisma/client';
import { PaymentsRepository } from './payments.repository';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { ListPaymentsQueryDto } from './dto/list-payments-query.dto';
import { AppointmentsService } from '../appointments/appointments.service';
import { GuardiansService } from '../guardians/guardians.service';
import { MailService } from 'src/mail/mail.service';
import { plainToInstance } from 'class-transformer';
import { ResponsePaymentDto } from './dto/response-payment.dto';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly paymentsRepository: PaymentsRepository,
    private readonly appointmentsService: AppointmentsService,
    private readonly guardiansService: GuardiansService,
    private readonly mailService: MailService,
  ) {}

  async create(appointmentId: string, dto: CreatePaymentDto) {
    const appointment = await this.appointmentsService.findOne(appointmentId); // 404

    if (appointment.status !== AppointmentStatus.PENDING_PAYMENT) {
      throw new ConflictException('A consulta não está aguardando pagamento.');
    }
    if (appointment.holdExpiresAt && appointment.holdExpiresAt <= new Date()) {
      throw new ConflictException(
        'A reserva do horário expirou. Faça um novo agendamento.',
      );
    }

    const existing = await this.paymentsRepository.findByAppointmentId(appointmentId);
    if (existing) {
      if (existing.status === PaymentStatus.PENDING) return this.toResponse(existing);
      throw new ConflictException('Já existe um pagamento para esta consulta.');
    }

    const guardian = await this.guardiansService.findOne(appointment.guardianId);
    let customerId = guardian.asaasCustomerId;
    if (!customerId) {
      const customer = await this.asaas<{ id: string }>('POST', '/customers', {
        name: guardian.name,
        cpfCnpj: guardian.cpf,
      });
      customerId = customer.id;
      await this.guardiansService.setAsaasCustomerId(guardian.id, customerId);
    }

    const charge = await this.asaas<{ id: string; invoiceUrl: string }>(
      'POST',
      '/payments',
      {
        customer: customerId,
        billingType: 'PIX',
        value: dto.amount,
        dueDate: this.today(),
        description: dto.description ?? 'Consulta veterinária',
        externalReference: appointmentId,
      },
    );

    let payment: Payment;
    try {
      payment = await this.paymentsRepository.create({
        appointmentId,
        amount: dto.amount,
        description: dto.description,
        asaasPaymentId: charge.id,
        invoiceUrl: charge.invoiceUrl,
      });
    } catch (error) {
      await this.asaas('DELETE', `/payments/${charge.id}`).catch(() => undefined);
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Já existe um pagamento para esta consulta.');
      }
      throw error;
    }

    this.notifyPaymentLink({
      appointmentId,
      to: guardian.email,
      guardianName: guardian.name,
      petName: appointment.pet.name,
      veterinarianName: appointment.veterinarian.user.name,
      scheduledAt: appointment.scheduledAt,
      holdExpiresAt: appointment.holdExpiresAt,
      amount: dto.amount,
      invoiceUrl: charge.invoiceUrl,
    });

    return this.toResponse(payment);
  }

  async findAll(query: ListPaymentsQueryDto) {
    const { page, limit, status } = query;
    const { items, total } = await this.paymentsRepository.findAll(
      (page - 1) * limit,
      limit,
      status,
    );
    return {
      data: items.map((item) => this.toResponse(item)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string) {
    return this.toResponse(await this.getPayment(id));
  }

  async cancel(id: string) {
    const payment = await this.getPayment(id);
    if (payment.status !== PaymentStatus.PENDING) {
      throw new ConflictException('Só é possível cancelar pagamentos pendentes.');
    }
    if (payment.asaasPaymentId) {
      await this.asaas('DELETE', `/payments/${payment.asaasPaymentId}`);
    }
    await this.paymentsRepository.cancelPending({ id });
    return this.findOne(id);
  }

  async handleWebhook(event?: string, asaasPaymentId?: string) {
    if (!event || !asaasPaymentId) return;

    if (event === 'PAYMENT_CONFIRMED' || event === 'PAYMENT_RECEIVED') {
      await this.paymentsRepository.markPaid(asaasPaymentId);
      const payment = await this.paymentsRepository.findByAsaasId(asaasPaymentId);

      if (payment?.status === PaymentStatus.PAID) {
        const confirmed = await this.appointmentsService.confirmPayment(
          payment.appointmentId,
        );
        if (!confirmed) {
          this.logger.warn(
            `Pagamento ${payment.id} recebido, mas a consulta ${payment.appointmentId} ` +
              'não pôde ser confirmada (cancelada ou horário ocupado). Estorno manual no painel do Asaas.',
          );
        }
      }
      return;
    }

    if (event === 'PAYMENT_DELETED') {
      await this.paymentsRepository.cancelPending({ asaasPaymentId });
    }
  }

  private async asaas<T = unknown>(
    method: 'POST' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const baseUrl = process.env.ASAAS_BASE_URL ?? 'https://api-sandbox.asaas.com/v3';
    const apiKey = process.env.ASAAS_API_KEY;
    if (!apiKey) throw new Error('ASAAS_API_KEY não configurada');

    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          access_token: apiKey,
          'User-Agent': 'vetcare',
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      this.logger.error(`Asaas ${method} ${path}: ${String(error)}`);
      throw new BadGatewayException('Falha ao comunicar com o Asaas.');
    }

    const data = (await response.json().catch(() => ({}))) as {
      errors?: { description?: string }[];
    };

    if (!response.ok) {
      const message = data.errors?.[0]?.description ?? `Erro ${response.status} no Asaas`;
      this.logger.warn(`Asaas ${method} ${path}: ${response.status} ${message}`);
      if (response.status === 400) throw new UnprocessableEntityException(message);
      throw new BadGatewayException('Falha ao comunicar com o Asaas.');
    }
    return data as T;
  }

  private notifyPaymentLink(data: {
    appointmentId: string;
    to: string;
    guardianName: string;
    petName: string;
    veterinarianName: string;
    scheduledAt: Date;
    holdExpiresAt: Date | null;
    amount: number;
    invoiceUrl: string;
  }) {
    const { appointmentId, to, ...mail } = data;

    void this.mailService.sendPaymentLink(to, mail).catch((error) =>
      this.logger.error(
        `Falha ao enviar o link de pagamento da consulta ${appointmentId}: ${String(error)}`,
      ),
    );
  }

  private toResponse(payment: Payment) {
    return plainToInstance(
      ResponsePaymentDto,
      { ...payment, amount: Number(payment.amount) },
      { excludeExtraneousValues: true },
    );
  }

  private async getPayment(id: string) {
    const payment = await this.paymentsRepository.findOne(id);
    if (!payment) throw new NotFoundException('Pagamento não encontrado.');
    return payment;
  }

  // Dia no fuso da clínica (UTC-3)
  private today(): string {
    return new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  }
}

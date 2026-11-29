import { Injectable } from '@nestjs/common';
import { PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class PaymentsRepository {
  constructor(private prisma: PrismaService) {}

  create(data: {
    appointmentId: string;
    amount: number;
    description?: string;
    asaasPaymentId: string;
    invoiceUrl: string;
  }) {
    return this.prisma.payment.create({
      data: { ...data, method: PaymentMethod.PIX },
    });
  }

  findOne(id: string) {
    return this.prisma.payment.findUnique({ where: { id } });
  }

  findByAppointmentId(appointmentId: string) {
    return this.prisma.payment.findUnique({ where: { appointmentId } });
  }

  findByAsaasId(asaasPaymentId: string) {
    return this.prisma.payment.findUnique({ where: { asaasPaymentId } });
  }

  async findAll(skip: number, take: number, status?: PaymentStatus) {
    const where: Prisma.PaymentWhereInput = status ? { status } : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.payment.count({ where }),
    ]);
    return { items, total };
  }

  markPaid(asaasPaymentId: string) {
    return this.prisma.payment.updateMany({
      where: { asaasPaymentId, status: PaymentStatus.PENDING },
      data: { status: PaymentStatus.PAID, paidAt: new Date() },
    });
  }

  cancelPending(where: Prisma.PaymentWhereInput) {
    return this.prisma.payment.updateMany({
      where: { ...where, status: PaymentStatus.PENDING },
      data: { status: PaymentStatus.CANCELED },
    });
  }
}
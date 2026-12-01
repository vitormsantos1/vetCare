import { Injectable } from '@nestjs/common';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';

export interface FindAppointmentsFilters {
  skip: number;
  take: number;
  start: Date;
  end?: Date;
  veterinarianId?: string;
  status?: AppointmentStatus;
}

const appointmentInclude = {
  pet: {
    select: {
      id: true,
      name: true,
      species: true,
      breed: true,
    },
  },
  guardian: {
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
    },
  },
  veterinarian: {
    select: {
      id: true,
      crmv: true,
      specialty: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  },
} satisfies Prisma.AppointmentInclude;

const HOLD_MINUTES = 10;

export const blockingAppointments = (): Prisma.AppointmentWhereInput => ({
  OR: [
    { status: AppointmentStatus.SCHEDULED },
    {
      status: AppointmentStatus.PENDING_PAYMENT,
      holdExpiresAt: { gt: new Date() },
    },
  ],
});

@Injectable()
export class AppointmentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createIfSlotFree(data: {
    scheduledAt: Date;
    petId: string;
    guardianId: string;
    veterinarianId: string;
    reason?: string;
  }) {
    return this.prisma.$transaction(
      async (tx) => {
        const conflict = await tx.appointment.findFirst({
          where: {
            scheduledAt: data.scheduledAt,
            OR: [{ veterinarianId: data.veterinarianId }, { petId: data.petId }],
            AND: [blockingAppointments()],
          },
          select: { veterinarianId: true },
        });

        if (conflict) {
          return {
            conflict:
              conflict.veterinarianId === data.veterinarianId
                ? ('VETERINARIAN' as const)
                : ('PET' as const),
          };
        }

        const appointment = await tx.appointment.create({
          data: {
            ...data,
            status: AppointmentStatus.PENDING_PAYMENT,
            holdExpiresAt: new Date(Date.now() + HOLD_MINUTES * 60_000),
          },
          include: appointmentInclude,
        });
        return { appointment };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async confirmIfSlotFree(appointment: {
    id: string;
    petId: string;
    veterinarianId: string;
    scheduledAt: Date;
  }) {
    return this.prisma.$transaction(
      async (tx) => {
        const conflict = await tx.appointment.findFirst({
          where: {
            id: { not: appointment.id },
            scheduledAt: appointment.scheduledAt,
            OR: [
              { veterinarianId: appointment.veterinarianId },
              { petId: appointment.petId },
            ],
            AND: [blockingAppointments()],
          },
          select: { id: true },
        });
        if (conflict) return false;

        const result = await tx.appointment.updateMany({
          where: { id: appointment.id, status: AppointmentStatus.PENDING_PAYMENT },
          data: { status: AppointmentStatus.SCHEDULED, holdExpiresAt: null },
        });
        return result.count === 1;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async findAll(filters: FindAppointmentsFilters) {
    const { skip, take, start, end, veterinarianId, status } = filters;

    const where: Prisma.AppointmentWhereInput = {
      scheduledAt: { gte: start, ...(end && { lt: end }) },
      ...(veterinarianId && { veterinarianId }),
      ...(status && { status }),
      NOT: {
        status: AppointmentStatus.PENDING_PAYMENT,
        holdExpiresAt: { lte: new Date() },
      },
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.appointment.findMany({
        where,
        skip,
        take,
        orderBy: { scheduledAt: 'asc' },
        include: appointmentInclude,
      }),
      this.prisma.appointment.count({ where }),
    ]);

    return { items, total };
  }

  findOne(id: string) {
    return this.prisma.appointment.findUnique({
      where: { id },
      include: {
        ...appointmentInclude,
        medicalRecord: { select: { id: true } },
      },
    });
  }

  async cancel(id: string, cancellationReason?: string) {
    const result = await this.prisma.appointment.updateMany({
      where: {
        id,
        status: {
          in: [AppointmentStatus.SCHEDULED, AppointmentStatus.PENDING_PAYMENT],
        },
      },
      data: {
        status: AppointmentStatus.CANCELED,
        canceledAt: new Date(),
        holdExpiresAt: null,
        ...(cancellationReason !== undefined && { cancellationReason }),
      },
    });
    return result.count === 1;
  }
}
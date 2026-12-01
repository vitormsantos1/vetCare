import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus, Prisma, Role } from '@prisma/client';
import { GuardiansService } from '../guardians/guardians.service';
import { PetsService } from '../pets/pets.service';
import { VeterinariansService } from '../veterinarians/veterinarians.service';
import { AppointmentsRepository } from './appointments.repository';
import { CancelAppointmentDto } from './dto/cancel-appointment.dto';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { ListVeterinarianAppointmentsQueryDto } from './dto/list-veterinarian-appointments-query.dto';
import { Logger } from '@nestjs/common';
import { MailService } from '../mail/mail.service';

type AppointmentDetails = NonNullable<
  Awaited<ReturnType<AppointmentsRepository['findOne']>>
>;

const SLOT_MINUTES = 30;
const MAX_LIMIT = 100;
const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface ListAppointmentsParams {
  page: number;
  limit: number;
  date?: string;
  weekStart?: string;
  veterinarianId?: string;
  status?: AppointmentStatus;
}

interface ListFilters {
  page: number;
  limit: number;
  from?: string;
  to?: string;
  veterinarianId?: string;
  status?: AppointmentStatus;
}

@Injectable()
export class AppointmentsService {
  private readonly logger = new Logger(AppointmentsService.name);
  constructor(
    private readonly appointmentsRepository: AppointmentsRepository,
    private readonly petsService: PetsService,
    private readonly guardiansService: GuardiansService,
    private readonly veterinariansService: VeterinariansService,
    private readonly mailService: MailService
  ) {}

  async create(dto: CreateAppointmentDto) {
    const scheduledDate = new Date(dto.scheduledAt);
    if (Number.isNaN(scheduledDate.getTime()) || scheduledDate <= new Date()) {
      throw new BadRequestException(
        'A data e horário da consulta devem estar no futuro.',
      );
    }
    this.assertSlotAligned(scheduledDate);

    const pet = await this.petsService.findOne(dto.petId); 
    await this.guardiansService.findOne(pet.guardianId); 
    await this.veterinariansService.findOne(dto.veterinarianId); 

    try {
      const result = await this.appointmentsRepository.createIfSlotFree({
        scheduledAt: scheduledDate,
        petId: dto.petId,
        guardianId: pet.guardianId,
        veterinarianId: dto.veterinarianId,
        reason: dto.reason?.trim(),
      });

      if ('conflict' in result) {
        throw new ConflictException(
          result.conflict === 'VETERINARIAN'
            ? 'O veterinário já possui consulta neste horário.'
            : 'O animal já possui consulta neste horário.',
        );
      }
      return result.appointment;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034' 
      ) {
        throw new ConflictException(
          'Horário disputado por outro agendamento. Tente novamente.',
        );
      }
      throw error;
    }
  }

  async findAll(params: ListAppointmentsParams) {
    const { from, to } = this.toRange(params.date, params.weekStart);
    return this.list({
      page: params.page,
      limit: params.limit,
      from,
      to,
      veterinarianId: params.veterinarianId,
      status: params.status,
    });
  }

  async findByVeterinarian(
    veterinarianId: string,
    query: ListVeterinarianAppointmentsQueryDto,
    user: { id: string; role: Role },
  ) {
    const veterinarian = await this.veterinariansService.findOne(veterinarianId); // 404
    if (user.role === Role.VET && veterinarian.user.id !== user.id) {
      throw new ForbiddenException('Você só pode ver a sua própria agenda.');
    }
    return this.list({ ...query, veterinarianId });
  }

  async findMine(query: ListVeterinarianAppointmentsQueryDto, userId: string) {
    const veterinarian = await this.veterinariansService.findByUserId(userId);
    return this.list({ ...query, veterinarianId: veterinarian.id });
  }

  async findOne(id: string) {
    const appointment = await this.appointmentsRepository.findOne(id);
    if (!appointment) {
      throw new NotFoundException('Consulta não encontrada.');
    }
    return appointment;
  }

  async cancel(id: string, dto: CancelAppointmentDto) {
    const appointment = await this.findOne(id);

    if (appointment.status === AppointmentStatus.CANCELED) {
      throw new ConflictException('Esta consulta já está cancelada.');
    }
    if (appointment.status === AppointmentStatus.COMPLETED) {
      throw new ConflictException(
        'Não é possível cancelar uma consulta já concluída.',
      );
    }

    const canceled = await this.appointmentsRepository.cancel(
      id,
      dto.cancellationReason?.trim(),
    );
    if (!canceled) {
      throw new ConflictException('A consulta não pode mais ser cancelada.');
    }
    return this.findOne(id);
  }

  async confirmPayment(id: string): Promise<boolean> {
    const appointment = await this.appointmentsRepository.findOne(id);
    if (!appointment) return false;

    if (
      appointment.status === AppointmentStatus.SCHEDULED ||
      appointment.status === AppointmentStatus.COMPLETED
    ) {
      return true;
    }
    if (appointment.status !== AppointmentStatus.PENDING_PAYMENT) return false; // cancelada

    const confirmed = await this.appointmentsRepository.confirmIfSlotFree(appointment);
    if (confirmed) this.notifyConfirmation(appointment);
    return confirmed;
  }

  private async list(filters: ListFilters) {
    const page = Math.max(filters.page, 1);
    const limit = Math.min(Math.max(filters.limit, 1), MAX_LIMIT);
    const { start, end } = this.period(filters.from, filters.to);

    const { items, total } = await this.appointmentsRepository.findAll({
      skip: (page - 1) * limit,
      take: limit,
      start,
      end,
      veterinarianId: filters.veterinarianId,
      status: filters.status,
    });

    return {
      data: items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  private toRange(date?: string, weekStart?: string) {
    if (date && weekStart) {
      throw new BadRequestException(
        'Informe apenas "date" ou "weekStart" para filtrar a agenda.',
      );
    }

    const day = date ?? weekStart;
    if (!day) return { from: undefined, to: undefined };

    if (!ISO_DATE_ONLY_REGEX.test(day)) {
      throw new BadRequestException(
        `O parâmetro "${date ? 'date' : 'weekStart'}" deve estar no formato YYYY-MM-DD.`,
      );
    }
    if (date) return { from: date, to: date };

    const last = new Date(`${day}T00:00:00-03:00`);
    if (Number.isNaN(last.getTime())) {
      throw new BadRequestException('Data inválida informada em "weekStart".');
    }
    last.setUTCDate(last.getUTCDate() + 6);
    return { from: day, to: last.toISOString().slice(0, 10) };
  }

  private notifyConfirmation(appointment: AppointmentDetails) {
    const email = appointment.guardian.email;
    if (!email) return; 

    void this.mailService
      .sendAppointmentConfirmation(email, {
        guardianName: appointment.guardian.name,
        petName: appointment.pet.name,
        veterinarianName: appointment.veterinarian.user.name,
        scheduledAt: appointment.scheduledAt,
      })
      .catch((error) =>
        this.logger.error(
          `Falha ao enviar a confirmação da consulta ${appointment.id}: ${String(error)}`,
        ),
      );
  }  

  private period(from?: string, to?: string) {
    const today = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
    const start = new Date(`${from ?? today}T00:00:00-03:00`);

    let end: Date | undefined;
    if (to) {
      end = new Date(`${to}T00:00:00-03:00`);
      end.setUTCDate(end.getUTCDate() + 1);
    }

    if (
      Number.isNaN(start.getTime()) ||
      (end && (Number.isNaN(end.getTime()) || end <= start))
    ) {
      throw new BadRequestException('Período inválido.');
    }
    return { start, end };
  }

  private assertSlotAligned(date: Date) {
    const aligned =
      date.getUTCMinutes() % SLOT_MINUTES === 0 &&
      date.getUTCSeconds() === 0 &&
      date.getUTCMilliseconds() === 0;

    if (!aligned) {
      throw new BadRequestException(
        'Os horários começam de 30 em 30 minutos (por exemplo, 14:00 ou 14:30).',
      );
    }
  }
}
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus } from '@prisma/client';
import { AppointmentsService } from '../appointments/appointments.service';
import { PetsService } from '../pets/pets.service';
import { CreatePrescriptionDto } from './dto/create-prescription.dto';
import { UpdatePrescriptionDto } from './dto/update-prescription.dto';
import { PrescriptionsRepository } from './prescriptions.repository';

const MAX_LIMIT = 100;

@Injectable()
export class PrescriptionsService {
  constructor(
    private readonly prescriptionsRepository: PrescriptionsRepository,
    private readonly appointmentsService: AppointmentsService,
    private readonly petsService: PetsService,
  ) {}

  async create(
    appointmentId: string,
    dto: CreatePrescriptionDto,
    user: { id: string },
  ) {
    const appointment = await this.appointmentsService.findOne(appointmentId);

    // Só o veterinário da consulta prescreve
    if (appointment.veterinarian.user.id !== user.id) {
      throw new ForbiddenException(
        'Apenas o veterinário da consulta pode emitir a prescrição.',
      );
    }

    // Só consultas pagas e não canceladas
    if (
      appointment.status !== AppointmentStatus.SCHEDULED &&
      appointment.status !== AppointmentStatus.COMPLETED
    ) {
      throw new BadRequestException(
        'Só é possível prescrever em consultas pagas e não canceladas.',
      );
    }

    const validUntil = dto.validUntil
      ? this.parseFutureDate(dto.validUntil, 'validUntil')
      : undefined;

    return this.prescriptionsRepository.create({
      appointmentId: appointment.id,
      petId: appointment.petId,
      veterinarianId: appointment.veterinarianId,
      medications: dto.medications.trim(),
      ...(dto.instructions !== undefined && {
        instructions: dto.instructions.trim(),
      }),
      ...(validUntil !== undefined && { validUntil }),
    });
  }

  async findByAppointment(appointmentId: string) {
    await this.appointmentsService.findOne(appointmentId);
    return this.prescriptionsRepository.findAllByAppointment(appointmentId);
  }

  async findByPet(petId: string, page: number, limit: number) {
    await this.petsService.findOneForHistory(petId); // o histórico de pet inativo continua legível

    const safePage = Math.max(page, 1);
    const safeLimit = Math.min(Math.max(limit, 1), MAX_LIMIT);

    const { items, total } = await this.prescriptionsRepository.findAllByPet(
      petId,
      (safePage - 1) * safeLimit,
      safeLimit,
    );

    return {
      data: items,
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  }

  async findOne(id: string) {
    const prescription = await this.prescriptionsRepository.findOne(id);
    if (!prescription) {
      throw new NotFoundException('Prescrição não encontrada.');
    }
    return prescription;
  }

  async update(id: string, dto: UpdatePrescriptionDto, user: { id: string }) {
    const prescription = await this.findOne(id);

    // Só o veterinário autor altera a prescrição
    if (prescription.veterinarian.user.id !== user.id) {
      throw new ForbiddenException(
        'Apenas o veterinário que emitiu a prescrição pode alterá-la.',
      );
    }

    const validUntil = dto.validUntil
      ? this.parseFutureDate(dto.validUntil, 'validUntil')
      : undefined;

    return this.prescriptionsRepository.update(id, {
      ...(dto.medications !== undefined && {
        medications: dto.medications.trim(),
      }),
      ...(dto.instructions !== undefined && {
        instructions: dto.instructions.trim(),
      }),
      ...(validUntil !== undefined && { validUntil }),
    });
  }

  private parseFutureDate(value: string, fieldName: string): Date {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime()) || parsed <= new Date()) {
      throw new BadRequestException(
        `A data informada em "${fieldName}" deve estar no futuro.`,
      );
    }
    return parsed;
  }
}
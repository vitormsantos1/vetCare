import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus } from '@prisma/client';
import { AppointmentsService } from '../appointments/appointments.service';
import { PetsService } from '../pets/pets.service';
import { CreateMedicalRecordDto } from './dto/create-medical-record.dto';
import { UpdateMedicalRecordDto } from './dto/update-medical-record.dto';
import { MedicalRecordsRepository } from './medical-records.repository';

const MAX_LIMIT = 100;

@Injectable()
export class MedicalRecordsService {
  constructor(
    private readonly medicalRecordsRepository: MedicalRecordsRepository,
    private readonly appointmentsService: AppointmentsService,
    private readonly petsService: PetsService,
  ) {}

  async create(
    appointmentId: string,
    dto: CreateMedicalRecordDto,
    user: { id: string },
  ) {
    const appointment = await this.appointmentsService.findOne(appointmentId);

    if (appointment.veterinarian.user.id !== user.id) {
      throw new ForbiddenException(
        'Apenas o veterinário da consulta pode registrar o atendimento.',
      );
    }

    if (appointment.status === AppointmentStatus.CANCELED) {
      throw new BadRequestException(
        'Não é possível registrar atendimento para uma consulta cancelada.',
      );
    }
    if (appointment.status === AppointmentStatus.PENDING_PAYMENT) {
      throw new BadRequestException('A consulta ainda não foi paga.');
    }
    if (
      appointment.status === AppointmentStatus.COMPLETED ||
      appointment.medicalRecord
    ) {
      throw new ConflictException(
        'Esta consulta já possui um atendimento registrado.',
      );
    }

    const record =
      await this.medicalRecordsRepository.createAndCompleteAppointment({
        appointmentId: appointment.id,
        petId: appointment.petId,
        veterinarianId: appointment.veterinarianId,
        diagnosis: dto.diagnosis.trim(),
        observations: dto.observations?.trim(),
        procedures: dto.procedures?.trim(),
      });

    if (!record) {
      throw new ConflictException(
        'A consulta não está disponível para atendimento.',
      );
    }
    return record;
  }

  async findByPet(petId: string, page: number, limit: number) {
    await this.petsService.findOneForHistory(petId); // o histórico de pet inativo continua legível

    const safePage = Math.max(page, 1);
    const safeLimit = Math.min(Math.max(limit, 1), MAX_LIMIT);

    const { items, total } = await this.medicalRecordsRepository.findAllByPet(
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
    const record = await this.medicalRecordsRepository.findOne(id);
    if (!record) {
      throw new NotFoundException('Prontuário não encontrado.');
    }
    return record;
  }

  async update(id: string, dto: UpdateMedicalRecordDto, user: { id: string }) {
    const record = await this.findOne(id);

    if (record.veterinarian.user.id !== user.id) {
      throw new ForbiddenException(
        'Apenas o veterinário que registrou o atendimento pode alterá-lo.',
      );
    }

    return this.medicalRecordsRepository.update(id, {
      ...(dto.diagnosis !== undefined && { diagnosis: dto.diagnosis.trim() }),
      ...(dto.observations !== undefined && {
        observations: dto.observations.trim(),
      }),
      ...(dto.procedures !== undefined && {
        procedures: dto.procedures.trim(),
      }),
    });
  }
}
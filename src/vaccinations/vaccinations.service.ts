import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AppointmentStatus } from '@prisma/client';
import { AppointmentsService } from '../appointments/appointments.service';
import { MailService } from '../mail/mail.service';
import { PetsService } from '../pets/pets.service';
import { VeterinariansService } from '../veterinarians/veterinarians.service';
import { CreateVaccinationDto } from './dto/create-vaccination.dto';
import { UpdateVaccinationDto } from './dto/update-vaccination.dto';
import { VaccinationsRepository } from './vaccinations.repository';

const MAX_LIMIT = 100;
const REMINDER_DAYS_AHEAD = 7;

@Injectable()
export class VaccinationsService {
  private readonly logger = new Logger(VaccinationsService.name);

  constructor(
    private readonly vaccinationsRepository: VaccinationsRepository,
    private readonly petsService: PetsService,
    private readonly veterinariansService: VeterinariansService,
    private readonly appointmentsService: AppointmentsService,
    private readonly mailService: MailService,
  ) {}

  async create(petId: string, dto: CreateVaccinationDto, user: { id: string }) {
    await this.petsService.findOne(petId); 

    const veterinarian = await this.veterinariansService.findByUserId(user.id);

    if (dto.appointmentId) {
      const appointment = await this.appointmentsService.findOne(
        dto.appointmentId,
      );
      if (appointment.petId !== petId) {
        throw new BadRequestException(
          'A consulta informada pertence a outro animal.',
        );
      }
      if (
        appointment.status !== AppointmentStatus.SCHEDULED &&
        appointment.status !== AppointmentStatus.COMPLETED
      ) {
        throw new BadRequestException(
          'Só é possível vincular a vacinação a consultas pagas e não canceladas.',
        );
      }
    }

    const appliedAt = dto.appliedAt
      ? this.parseValidDate(dto.appliedAt, 'appliedAt')
      : new Date();
    if (appliedAt > new Date()) {
      throw new BadRequestException(
        'A data de aplicação não pode estar no futuro.',
      );
    }

    const nextDoseAt = dto.nextDoseAt
      ? this.parseValidDate(dto.nextDoseAt, 'nextDoseAt')
      : undefined;
    if (nextDoseAt && nextDoseAt <= appliedAt) {
      throw new BadRequestException(
        'A previsão da próxima dose deve ser posterior à data de aplicação.',
      );
    }

    return this.vaccinationsRepository.create({
      vaccineName: dto.vaccineName.trim(),
      petId,
      veterinarianId: veterinarian.id,
      ...(dto.appointmentId !== undefined && {
        appointmentId: dto.appointmentId,
      }),
      ...(dto.batch !== undefined && { batch: dto.batch.trim() }),
      appliedAt,
      ...(nextDoseAt !== undefined && { nextDoseAt }),
      ...(dto.notes !== undefined && { notes: dto.notes.trim() }),
    });
  }

  async findByPet(petId: string, page: number, limit: number) {
    await this.petsService.findOneForHistory(petId); 

    const safePage = Math.max(page, 1);
    const safeLimit = Math.min(Math.max(limit, 1), MAX_LIMIT);

    const { items, total } = await this.vaccinationsRepository.findAllByPet(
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
    const vaccination = await this.vaccinationsRepository.findOne(id);
    if (!vaccination) {
      throw new NotFoundException('Registro de vacinação não encontrado.');
    }
    return vaccination;
  }

  async update(id: string, dto: UpdateVaccinationDto, user: { id: string }) {
    const existing = await this.findOne(id);

    if (existing.veterinarian.user.id !== user.id) {
      throw new ForbiddenException(
        'Apenas o veterinário que registrou a vacinação pode alterá-la.',
      );
    }

    const appliedAt = dto.appliedAt
      ? this.parseValidDate(dto.appliedAt, 'appliedAt')
      : existing.appliedAt;
    if (appliedAt > new Date()) {
      throw new BadRequestException(
        'A data de aplicação não pode estar no futuro.',
      );
    }

    const nextDoseAt = dto.nextDoseAt
      ? this.parseValidDate(dto.nextDoseAt, 'nextDoseAt')
      : undefined;

    const effectiveNextDose = nextDoseAt ?? existing.nextDoseAt;
    if (effectiveNextDose && effectiveNextDose <= appliedAt) {
      throw new BadRequestException(
        'A previsão da próxima dose deve ser posterior à data de aplicação.',
      );
    }

    return this.vaccinationsRepository.update(id, {
      ...(dto.vaccineName !== undefined && {
        vaccineName: dto.vaccineName.trim(),
      }),
      ...(dto.batch !== undefined && { batch: dto.batch.trim() }),
      ...(dto.appliedAt !== undefined && { appliedAt }),
      ...(nextDoseAt !== undefined && { nextDoseAt, reminderSentAt: null }),
      ...(dto.notes !== undefined && { notes: dto.notes.trim() }),
    });
  }

  @Cron('0 12 * * *', { name: 'vaccine-reminders', timeZone: 'America/Bahia' })
  async sendDueReminders() {
    const now = new Date();
    const until = new Date(now.getTime() + REMINDER_DAYS_AHEAD * 24 * 3_600_000);
    const due = await this.vaccinationsRepository.findDueForReminder(now, until);

    let sent = 0;
    for (const vaccination of due) {
      if (!vaccination.nextDoseAt) continue;

      if (!(await this.vaccinationsRepository.claimReminder(vaccination.id))) {
        continue;
      }

      const alreadyDone = await this.vaccinationsRepository.hasNewerApplication(
        vaccination.petId,
        vaccination.vaccineName,
        vaccination.appliedAt,
      );
      if (alreadyDone) continue;

      try {
        await this.mailService.sendVaccineReminder(
          vaccination.pet.guardian.email,
          {
            guardianName: vaccination.pet.guardian.name,
            petName: vaccination.pet.name,
            vaccineName: vaccination.vaccineName,
            nextDoseAt: vaccination.nextDoseAt,
          },
        );
        sent++;
      } catch (error) {
        await this.vaccinationsRepository.releaseReminder(vaccination.id);
        this.logger.error(
          `Falha ao enviar o lembrete da vacinação ${vaccination.id}: ${String(error)}`,
        );
      }
    }

    this.logger.log(`Lembretes de vacina enviados: ${sent} de ${due.length}`);
  }

  private parseValidDate(value: string, fieldName: string): Date {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`Data inválida informada em "${fieldName}".`);
    }
    return parsed;
  }
}
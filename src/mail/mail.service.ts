import { Injectable, Logger } from '@nestjs/common';
import Mailjet from 'node-mailjet';

const CLINIC_TIMEZONE = 'America/Bahia';

const BRAND = {
  name: 'VetCare',
  tagline: 'Tecnologia com carinho, de verdade.',
  dark: '#0f5a44',
  main: '#1b8a63',
  soft: '#e8f4ee',
  softBorder: '#cfe8dc',
  text: '#1f2937',
  muted: '#6b7280',
  border: '#e5e7eb',
  page: '#f3f6f4',
};

const FONT =
  "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  async sendPasswordRecoveryEmail(to: string, code: string): Promise<void> {
    const html = this.layout({
      preheader: 'Use o código para redefinir sua senha. Ele expira em 15 minutos.',
      title: 'Recuperação de senha',
      content:
        this.heading('Recuperação de senha') +
        this.paragraph(
          'Recebemos um pedido para redefinir a senha da sua conta. Use o código abaixo:',
        ) +
        this.highlight('Seu código', code, 34, 8) +
        this.paragraph(`Ele expira em ${this.strong('15 minutos')}.`) +
        this.note(
          'Se você não solicitou essa recuperação, ignore este e-mail. Sua senha continua a mesma.',
        ),
    });

    await this.send(
      to,
      'Recuperação de senha - VetCare',
      `Seu código de recuperação é ${code}. Ele expira em 15 minutos.`,
      html,
    );
  }

  async sendAppointmentConfirmation(
    to: string,
    data: {
      guardianName: string;
      petName: string;
      veterinarianName: string;
      scheduledAt: Date;
    },
  ): Promise<void> {
    const when = this.formatDateTime(data.scheduledAt);

    const html = this.layout({
      preheader: `A consulta de ${data.petName} está confirmada para ${when}.`,
      title: 'Consulta confirmada',
      content:
        this.heading('Consulta confirmada') +
        this.paragraph(
          `Olá, ${escapeHtml(data.guardianName)}! A consulta de ${this.strong(data.petName)} está confirmada.`,
        ) +
        this.highlight('Data e horário', when, 18, 0) +
        this.details([
          ['Paciente', data.petName],
          ['Veterinário(a)', data.veterinarianName],
        ]) +
        this.note('Em caso de imprevisto, entre em contato com a clínica.'),
    });

    await this.send(
      to,
      'Consulta confirmada - VetCare',
      `Olá, ${data.guardianName}! A consulta de ${data.petName} com ${data.veterinarianName} está confirmada para ${when}.`,
      html,
    );
  }

  async sendVaccineReminder(
    to: string,
    data: {
      guardianName: string;
      petName: string;
      vaccineName: string;
      nextDoseAt: Date;
    },
  ): Promise<void> {
    const date = this.formatDate(data.nextDoseAt);

    const html = this.layout({
      preheader: `A próxima dose da vacina de ${data.petName} está prevista para ${date}.`,
      title: 'Lembrete de vacina',
      content:
        this.heading('Lembrete de vacina') +
        this.paragraph(
          `Olá, ${escapeHtml(data.guardianName)}! A próxima dose da vacina de ${this.strong(data.petName)} está chegando.`,
        ) +
        this.highlight('Data prevista', date, 18, 0) +
        this.details([
          ['Paciente', data.petName],
          ['Vacina', data.vaccineName],
        ]) +
        this.note('Entre em contato com a clínica para agendar o reforço.'),
    });

    await this.send(
      to,
      `Lembrete de vacina - ${data.petName}`,
      `Olá, ${data.guardianName}! A próxima dose da vacina ${data.vaccineName} de ${data.petName} está prevista para ${date}. Entre em contato com a clínica para agendar.`,
      html,
    );
  }

  async sendPaymentLink(
    to: string,
    data: {
      guardianName: string;
      petName: string;
      veterinarianName: string;
      scheduledAt: Date;
      amount: number;
      invoiceUrl: string;
      holdExpiresAt: Date | null;
    },
  ): Promise<void> {
    const when = this.formatDateTime(data.scheduledAt);
    const value = data.amount.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
    const holdUntil = data.holdExpiresAt
      ? data.holdExpiresAt.toLocaleTimeString('pt-BR', {
          timeZone: CLINIC_TIMEZONE,
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;

    const html = this.layout({
      preheader: `Pague ${value} via Pix para confirmar a consulta de ${data.petName}.`,
      title: 'Pagamento da consulta',
      content:
        this.heading('Pagamento da consulta') +
        this.paragraph(
          `Olá, ${escapeHtml(data.guardianName)}! Para confirmar a consulta de ${this.strong(data.petName)}, faça o pagamento via Pix.`,
        ) +
        this.highlight('Valor', value, 28, 0) +
        this.details([
          ['Paciente', data.petName],
          ['Veterinário(a)', data.veterinarianName],
          ['Data e horário', when],
        ]) +
        this.button('Pagar com Pix', data.invoiceUrl) +
        this.note(
          holdUntil
            ? `O horário está reservado até as ${holdUntil}. Depois disso, ele volta a ficar disponível.`
            : 'O horário só é garantido após a confirmação do pagamento.',
        ),
    });

    await this.send(
      to,
      'Pagamento da consulta - VetCare',
      `Olá, ${data.guardianName}! Para confirmar a consulta de ${data.petName} (${when}), pague ${value} via Pix: ${data.invoiceUrl}` +
        (holdUntil ? ` O horário está reservado até as ${holdUntil}.` : ''),
      html,
    );
  }

  private async send(
    to: string,
    subject: string,
    text: string,
    html: string,
  ): Promise<void> {
    const mailjet = new Mailjet({
      apiKey: process.env.MJ_APIKEY_PUBLIC!,
      apiSecret: process.env.MJ_APIKEY_PRIVATE!,
    });

    await mailjet.post('send', { version: 'v3.1' }).request({
      Messages: [
        {
          From: {
            Email: process.env.MAIL_FROM_EMAIL!,
            Name: process.env.MAIL_FROM_NAME || BRAND.name,
          },
          To: [{ Email: to }],
          Subject: subject,
          TextPart: text,
          HTMLPart: html,
        },
      ],
    });

    this.logger.log(`E-mail enviado: ${subject}`); 
  }


  private layout(params: {
    preheader: string;
    title: string;
    content: string;
  }): string {
    const { preheader, title, content } = params;

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.page};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.page};">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${BRAND.border};border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:${BRAND.dark};padding:24px 32px;font-family:${FONT};">
              <div style="font-size:22px;font-weight:700;color:#ffffff;">🐾 ${BRAND.name}</div>
              <div style="margin-top:4px;font-size:13px;color:#bfe3d2;">${BRAND.tagline}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;font-family:${FONT};color:${BRAND.text};">
              ${content}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background:#fafafa;border-top:1px solid ${BRAND.border};font-family:${FONT};font-size:12px;line-height:1.5;color:${BRAND.muted};">
              Este é um e-mail automático do ${BRAND.name}. Por favor, não responda a esta mensagem.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  }

  private heading(text: string): string {
    return `<h1 style="margin:0 0 16px;font-family:${FONT};font-size:22px;line-height:1.3;color:${BRAND.dark};">${escapeHtml(text)}</h1>`;
  }

  private paragraph(html: string): string {
    return `<p style="margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:1.6;color:${BRAND.text};">${html}</p>`;
  }

  private strong(text: string): string {
    return `<strong style="color:${BRAND.dark};">${escapeHtml(text)}</strong>`;
  }

  private note(text: string): string {
    return `<p style="margin:0;font-family:${FONT};font-size:13px;line-height:1.5;color:${BRAND.muted};">${escapeHtml(text)}</p>`;
  }

  private button(label: string, url: string): string {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
    <tr>
      <td align="center">
        <a href="${escapeHtml(url)}" style="display:inline-block;background:${BRAND.main};color:#ffffff;font-family:${FONT};font-size:16px;font-weight:700;text-decoration:none;padding:14px 32px;border-radius:10px;">${escapeHtml(label)}</a>
      </td>
    </tr>
  </table>`;
  }

  private highlight(
    label: string,
    value: string,
    fontSize: number,
    letterSpacing: number,
  ): string {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">
  <tr>
    <td align="center" style="background:${BRAND.soft};border:1px solid ${BRAND.softBorder};border-radius:12px;padding:20px 16px;font-family:${FONT};">
      <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${BRAND.muted};">${escapeHtml(label)}</div>
      <div style="margin-top:8px;font-size:${fontSize}px;font-weight:700;letter-spacing:${letterSpacing}px;color:${BRAND.dark};">${escapeHtml(value)}</div>
    </td>
  </tr>
</table>`;
  }

  private details(rows: Array<[string, string]>): string {
    const lines = rows
      .map(
        ([label, value]) => `<tr>
    <td style="padding:12px 0;border-bottom:1px solid ${BRAND.border};font-family:${FONT};font-size:13px;color:${BRAND.muted};">${escapeHtml(label)}</td>
    <td align="right" style="padding:12px 0;border-bottom:1px solid ${BRAND.border};font-family:${FONT};font-size:15px;font-weight:600;color:${BRAND.text};">${escapeHtml(value)}</td>
  </tr>`,
      )
      .join('');

    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border-top:1px solid ${BRAND.border};">${lines}</table>`;
  }

  private formatDateTime(date: Date): string {
    return date.toLocaleString('pt-BR', {
      timeZone: CLINIC_TIMEZONE,
      dateStyle: 'full',
      timeStyle: 'short',
    });
  }

  private formatDate(date: Date): string {
    return date.toLocaleDateString('pt-BR', {
      timeZone: CLINIC_TIMEZONE,
      dateStyle: 'long',
    });
  }
}
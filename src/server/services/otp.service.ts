import crypto from "crypto";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";

export interface OtpDispatchResult {
  sent: boolean;
  channel: "EMAIL" | "SMS";
  devCode?: string;
}

function createSmtpTransport() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;

  return nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT || 587) === 465,
    auth: { user, pass },
  });
}

export function generateSixDigitOtp(): string {
  return crypto.randomInt(100000, 999999).toString();
}

export async function requestOtp(params: {
  target: string;
  channel: "EMAIL" | "SMS";
  purpose?: string;
  userId?: string;
}): Promise<OtpDispatchResult> {
  const code = generateSixDigitOtp();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  await prisma.otpCode.create({
    data: {
      userId: params.userId ?? null,
      target: params.target.trim().toLowerCase(),
      channel: params.channel,
      code,
      purpose: params.purpose ?? "VERIFY",
      expiresAt,
    },
  });

  if (params.channel === "EMAIL") {
    const transporter = createSmtpTransport();
    if (transporter) {
      try {
        await transporter.sendMail({
          from: process.env.SMTP_FROM || "GAUGE Fuel <noreply@gauge.sz>",
          to: params.target,
          subject: "Your GAUGE Verification Code",
          text: `Your GAUGE one-time verification code is: ${code}. It expires in 10 minutes.`,
          html: `<p>Your <strong>GAUGE</strong> one-time verification code is:</p>
                 <h2 style="letter-spacing:4px;color:#0B2545;">${code}</h2>
                 <p>This code expires in 10 minutes.</p>`,
        });
        return { sent: true, channel: "EMAIL" };
      } catch (err) {
        console.warn("[OTP:EMAIL] SMTP send failed, falling back to console/dev preview:", err);
      }
    }
  }

  // Dev/fallback logger when SMTP or SMS gateway is not configured
  console.log(`[OTP:${params.channel}] target=${params.target} code=${code}`);
  return {
    sent: true,
    channel: params.channel,
    devCode: process.env.NODE_ENV !== "production" ? code : undefined,
  };
}

export async function verifyOtp(params: {
  target: string;
  code: string;
  purpose?: string;
}): Promise<{ valid: boolean; userId?: string | null; reason?: string }> {
  const normalizedTarget = params.target.trim().toLowerCase();
  const record = await prisma.otpCode.findFirst({
    where: {
      target: normalizedTarget,
      code: params.code.trim(),
      purpose: params.purpose ?? "VERIFY",
      usedAt: null,
    },
    orderBy: { createdAt: "desc" },
  });

  if (!record) {
    return { valid: false, reason: "Invalid verification code." };
  }
  if (record.expiresAt < new Date()) {
    return { valid: false, reason: "Verification code has expired." };
  }

  await prisma.otpCode.update({
    where: { id: record.id },
    data: { usedAt: new Date() },
  });

  return { valid: true, userId: record.userId };
}

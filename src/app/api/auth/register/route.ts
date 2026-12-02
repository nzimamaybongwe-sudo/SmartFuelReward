import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, setSessionCookie } from "@/server/services/auth.service";
import { requestOtp } from "@/server/services/otp.service";
import { logAudit } from "@/server/services/audit.service";

const registerSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  phone: z.string().min(7, "Valid phone number is required"),
  email: z.string().email("Valid email is required").optional().or(z.literal("")),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const { name, phone, password } = parsed.data;
    const email = parsed.data.email ? parsed.data.email.trim().toLowerCase() : null;
    const normalizedPhone = phone.trim();

    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ phone: normalizedPhone }, ...(email ? [{ email }] : [])],
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: "An account with that phone or email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const memberCode = `GAUGE-${Math.floor(1000 + Math.random() * 9000)}`;

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: name.trim(),
          phone: normalizedPhone,
          email,
          passwordHash,
          role: "CUSTOMER",
          status: "ACTIVE",
        },
      });
      await tx.customer.create({
        data: {
          userId: created.id,
          memberCode,
        },
      });
      await logAudit(
        {
          actorId: created.id,
          action: "CUSTOMER_REGISTERED",
          entity: "User",
          entityId: created.id,
          metadata: { phone: normalizedPhone, email },
        },
        tx
      );
      return created;
    });

    await setSessionCookie({
      userId: user.id,
      role: user.role,
      stationId: user.stationId,
      name: user.name,
    });

    let otpResult = null;
    if (email) {
      otpResult = await requestOtp({
        target: email,
        channel: "EMAIL",
        purpose: "VERIFY",
        userId: user.id,
      });
    }

    return NextResponse.json(
      {
        user: { id: user.id, name: user.name, phone: user.phone, email: user.email, role: user.role },
        memberCode,
        otpSent: Boolean(otpResult),
        devOtpCode: otpResult?.devCode,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json({ error: "Registration failed." }, { status: 500 });
  }
}

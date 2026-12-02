import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requestOtp } from "@/server/services/otp.service";

const reqOtpSchema = z.object({
  target: z.string().min(3),
  channel: z.enum(["EMAIL", "SMS"]).default("EMAIL"),
  purpose: z.enum(["VERIFY", "LOGIN", "TX_CONFIRM"]).default("VERIFY"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = reqOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid OTP request." }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: parsed.data.target.trim().toLowerCase() },
          { phone: parsed.data.target.trim() },
        ],
      },
    });

    const result = await requestOtp({
      target: parsed.data.target,
      channel: parsed.data.channel,
      purpose: parsed.data.purpose,
      userId: user?.id,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("OTP request error:", err);
    return NextResponse.json({ error: "Failed to send OTP." }, { status: 500 });
  }
}

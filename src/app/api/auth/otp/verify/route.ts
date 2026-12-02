import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyOtp } from "@/server/services/otp.service";
import { setSessionCookie } from "@/server/services/auth.service";

const verifySchema = z.object({
  target: z.string().min(3),
  code: z.string().length(6, "OTP must be 6 digits"),
  purpose: z.enum(["VERIFY", "LOGIN", "TX_CONFIRM"]).default("VERIFY"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const result = await verifyOtp(parsed.data);
    if (!result.valid) {
      return NextResponse.json({ error: result.reason }, { status: 400 });
    }

    if (result.userId) {
      const user = await prisma.user.update({
        where: { id: result.userId },
        data: parsed.data.target.includes("@")
          ? { emailVerified: true }
          : { phoneVerified: true },
      });

      await setSessionCookie({
        userId: user.id,
        role: user.role,
        stationId: user.stationId,
        name: user.name,
      });
    }

    return NextResponse.json({ verified: true });
  } catch (err) {
    console.error("OTP verify error:", err);
    return NextResponse.json({ error: "Verification failed." }, { status: 500 });
  }
}

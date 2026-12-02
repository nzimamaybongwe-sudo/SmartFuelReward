import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, hasRole } from "@/server/services/auth.service";
import { confirmTransaction } from "@/server/services/transaction.service";

const confirmSchema = z.object({
  qrToken: z.string().min(8).optional(),
  manualCode: z.string().length(6).optional(),
  customerId: z.string().uuid().optional(),
  method: z.enum(["QR_SCAN", "OTP_FALLBACK", "MANUAL_CODE"]).default("QR_SCAN"),
});

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = confirmSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid confirmation payload" },
        { status: 400 }
      );
    }

    let targetCustomerId = user.customerProfile?.id;
    if (hasRole(user.role, ["ATTENDANT", "MANAGER", "ADMIN"]) && parsed.data.customerId) {
      targetCustomerId = parsed.data.customerId;
    }

    if (!targetCustomerId) {
      return NextResponse.json(
        { error: "Customer profile is required to confirm a purchase." },
        { status: 400 }
      );
    }

    const result = await confirmTransaction({
      qrToken: parsed.data.qrToken,
      manualCode: parsed.data.manualCode,
      customerId: targetCustomerId,
      method: parsed.data.method,
      actorId: user.id,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Confirmation failed." },
      { status: 400 }
    );
  }
}

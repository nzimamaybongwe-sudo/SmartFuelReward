import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { getSessionUser, hasRole } from "@/server/services/auth.service";
import { createPendingTransaction } from "@/server/services/transaction.service";

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const stationId = req.nextUrl.searchParams.get("stationId");
  const where =
    user.role === "CUSTOMER"
      ? { customerId: user.customerProfile?.id }
      : stationId
      ? { stationId }
      : user.stationId
      ? { stationId: user.stationId }
      : {};

  const transactions = await prisma.transaction.findMany({
    where,
    include: {
      fuelType: true,
      station: true,
      customer: { include: { user: { select: { name: true, phone: true } } } },
      attendant: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({ transactions });
}

const createTxSchema = z.object({
  stationId: z.string().uuid().optional(),
  fuelTypeId: z.string().uuid(),
  litres: z.number().positive().max(2000),
  customerId: z.string().uuid().nullable().optional(),
  redemptionCode: z.string().max(30).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !hasRole(user.role, ["ATTENDANT", "MANAGER", "ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = createTxSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid sale input" },
        { status: 400 }
      );
    }

    const stationId = parsed.data.stationId || user.stationId;
    if (!stationId) {
      return NextResponse.json({ error: "Station ID is required." }, { status: 400 });
    }

    const tx = await createPendingTransaction({
      stationId,
      attendantId: user.id,
      fuelTypeId: parsed.data.fuelTypeId,
      litres: parsed.data.litres,
      customerId: parsed.data.customerId ?? null,
      redemptionCode: parsed.data.redemptionCode ?? null,
    });

    const qrDataUrl = await QRCode.toDataURL(tx.qrToken, { width: 260, margin: 2 });

    return NextResponse.json({ transaction: tx, qrDataUrl }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create transaction." },
      { status: 400 }
    );
  }
}

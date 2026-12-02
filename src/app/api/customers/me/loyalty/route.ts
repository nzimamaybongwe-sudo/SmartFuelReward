import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/server/services/auth.service";

export async function GET() {
  const user = await getSessionUser();
  if (!user || !user.customerProfile) {
    return NextResponse.json({ error: "Customer profile required." }, { status: 403 });
  }

  const [customer, ledger, redemptions, transactions] = await Promise.all([
    prisma.customer.findUnique({ where: { id: user.customerProfile.id } }),
    prisma.loyaltyLedger.findMany({
      where: { customerId: user.customerProfile.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.redemption.findMany({
      where: { customerId: user.customerProfile.id },
      include: { reward: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.transaction.findMany({
      where: { customerId: user.customerProfile.id, status: "CONFIRMED" },
      include: { fuelType: true, station: true },
      orderBy: { confirmedAt: "desc" },
      take: 20,
    }),
  ]);

  return NextResponse.json({ customer, ledger, redemptions, transactions });
}

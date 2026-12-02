import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/server/services/auth.service";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rewards = await prisma.reward.findMany({
    where: { isActive: true },
    orderBy: { pointsCost: "asc" },
  });
  return NextResponse.json({ rewards });
}

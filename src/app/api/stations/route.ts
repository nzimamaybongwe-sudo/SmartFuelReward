import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/server/services/auth.service";
import { getStationTanks } from "@/server/services/inventory.service";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const stations = await prisma.station.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
  });

  const enriched = await Promise.all(
    stations.map(async (st) => ({
      ...st,
      tanks: await getStationTanks(st.id),
    }))
  );

  return NextResponse.json({ stations: enriched });
}

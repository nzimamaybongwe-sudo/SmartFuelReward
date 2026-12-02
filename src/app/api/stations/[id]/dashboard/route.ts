import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasRole } from "@/server/services/auth.service";
import { getStationDashboard } from "@/server/services/analytics.service";
import { getStationTanks } from "@/server/services/inventory.service";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || !hasRole(user.role, ["MANAGER", "ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const stationId = id === "all" && user.role === "ADMIN" ? undefined : id;
  const [dashboard, tanks] = await Promise.all([
    getStationDashboard(stationId),
    stationId ? getStationTanks(stationId) : Promise.resolve([]),
  ]);

  return NextResponse.json({ ...dashboard, tanks });
}

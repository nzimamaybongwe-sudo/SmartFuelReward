import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasRole } from "@/server/services/auth.service";
import { exportReportCsv } from "@/server/services/analytics.service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ type: string }> }
) {
  const user = await getSessionUser();
  if (!user || !hasRole(user.role, ["MANAGER", "ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { type } = await context.params;
  if (!["sales", "inventory", "loyalty"].includes(type)) {
    return NextResponse.json({ error: "Invalid report type" }, { status: 400 });
  }

  const stationId = req.nextUrl.searchParams.get("stationId") || user.stationId || undefined;
  const csv = await exportReportCsv(stationId, type as "sales" | "inventory" | "loyalty");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="gauge-${type}-report.csv"`,
    },
  });
}

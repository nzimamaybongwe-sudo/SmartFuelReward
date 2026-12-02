import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, service: "GAUGE", database: "connected" });
  } catch (err) {
    console.error("Healthcheck failed:", err);
    return NextResponse.json({ ok: false, error: "Database unavailable" }, { status: 500 });
  }
}

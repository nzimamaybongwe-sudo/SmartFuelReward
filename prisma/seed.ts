import { PrismaClient, Role, Tier } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding GAUGE database...");
  const passwordHash = await bcrypt.hash("password123", 10);

  // 1. Station (Mbabane, Eswatini)
  let station = await prisma.station.findFirst({ where: { name: "GAUGE Mbabane Central" } });
  if (!station) {
    station = await prisma.station.create({
      data: {
        name: "GAUGE Mbabane Central",
        location: "Gwamile Street, Mbabane, Eswatini",
        timezone: "Africa/Mbabane",
        currency: "E",
        isActive: true,
      },
    });
  }

  // 2. Fuel Types & Tanks
  const fuels = [
    { name: "Petrol 91", code: "ULP91", price: 2150, capacity: 25000, current: 16500, threshold: 5000 },
    { name: "Diesel 50ppm", code: "DSL50", price: 2240, capacity: 30000, current: 11200, threshold: 6000 },
    { name: "Premium 95", code: "ULP95", price: 2290, capacity: 20000, current: 3600, threshold: 4000 },
  ];

  for (const f of fuels) {
    const fuelType = await prisma.fuelType.upsert({
      where: { code: f.code },
      update: {},
      create: { name: f.name, code: f.code },
    });

    const existingTank = await prisma.tank.findUnique({
      where: { stationId_fuelTypeId: { stationId: station.id, fuelTypeId: fuelType.id } },
    });

    if (!existingTank) {
      await prisma.tank.create({
        data: {
          stationId: station.id,
          fuelTypeId: fuelType.id,
          capacityLitres: f.capacity,
          currentLitres: f.current,
          reorderThresholdLitres: f.threshold,
          pricePerLitreCents: f.price,
        },
      });
    }
  }

  // 3. Default Loyalty Rule (1 point per E10 = 0.1 pts/E1)
  const existingRule = await prisma.loyaltyRule.findFirst({ where: { stationId: null } });
  if (!existingRule) {
    await prisma.loyaltyRule.create({
      data: {
        stationId: null,
        pointsPerCurrencyUnit: 0.1,
        tierThresholds: { BRONZE: 0, SILVER: 200, GOLD: 500 },
        isActive: true,
      },
    });
  }

  // 4. Default Rewards Catalog
  const rewards = [
    { name: "E20 Fuel Discount", pointsCost: 100, valueAmountCents: 2000 },
    { name: "E55 Fuel Discount", pointsCost: 250, valueAmountCents: 5500 },
    { name: "E120 Fuel Discount", pointsCost: 500, valueAmountCents: 12000 },
  ];
  for (const r of rewards) {
    const exists = await prisma.reward.findFirst({ where: { name: r.name } });
    if (!exists) {
      await prisma.reward.create({ data: r });
    }
  }

  // 5. Demo Users (Owner, Manager, Attendant, Customer)
  const staffList: { name: string; phone: string; email: string; role: Role }[] = [
    { name: "Sipho Dlamini (Owner)", phone: "+26876000001", email: "owner@gauge.sz", role: "ADMIN" },
    { name: "Nomsa Nkosi (Manager)", phone: "+26876000002", email: "manager@gauge.sz", role: "MANAGER" },
    { name: "Bongani Simelane (Attendant)", phone: "+26876000003", email: "attendant@gauge.sz", role: "ATTENDANT" },
  ];

  for (const s of staffList) {
    await prisma.user.upsert({
      where: { email: s.email },
      update: {},
      create: {
        name: s.name,
        phone: s.phone,
        email: s.email,
        passwordHash,
        role: s.role,
        stationId: station.id,
        phoneVerified: true,
        emailVerified: true,
      },
    });
  }

  const custUser = await prisma.user.upsert({
    where: { email: "customer@gauge.sz" },
    update: {},
    create: {
      name: "Thabo Mamba",
      phone: "+26876123456",
      email: "customer@gauge.sz",
      passwordHash,
      role: "CUSTOMER",
      phoneVerified: true,
      emailVerified: true,
    },
  });

  await prisma.customer.upsert({
    where: { userId: custUser.id },
    update: {},
    create: {
      userId: custUser.id,
      memberCode: "GAUGE-1001",
      pointsBalance: 145,
      lifetimePoints: 245,
      tier: Tier.SILVER,
    },
  });

  console.log("GAUGE seed completed!");
  console.log("Demo accounts (password: password123):");
  console.log("  Owner:     owner@gauge.sz");
  console.log("  Manager:   manager@gauge.sz");
  console.log("  Attendant: attendant@gauge.sz");
  console.log("  Customer:  customer@gauge.sz (+26876123456)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

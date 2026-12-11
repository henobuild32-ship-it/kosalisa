// Kosalisa - Donnees de demonstration (seed)
// (c) HenoBuild Entreprise - Tous droits reserves.
// NOTE: les comptes de demonstration utilisent des identifiants affichables
// dans l'interface (aucun secret de production ici).
import { PrismaClient } from "@prisma/client";
import crypto from "node:crypto";

const db = new PrismaClient();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt.${salt}.${hash}`;
}

function encryptAtRest(plaintext: string): string {
  const key = process.env.MESSAGE_ENC_KEY && /^[0-9a-f]{64}$/i.test(process.env.MESSAGE_ENC_KEY)
    ? Buffer.from(process.env.MESSAGE_ENC_KEY, "hex")
    : crypto.scryptSync(process.env.MESSAGE_ENC_KEY || "kosalisa-dev-key", "kosalisa-msg-salt", 32, { N: 16384, r: 8, p: 1 });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

const IMG = {
  prado: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/3cb69ff87313.png",
  corolla: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/1f8a97526680.jpg",
  hilux: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/8b4df9b62fa2.jpg",
  xtrail: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/40a2558c5607.jpg",
  tucson: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/72ca0634eff8.jpg",
  ranger: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/7e82a86b7d4e.jpg",
  gle: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/ea92de1679b7.jpg",
  sportage: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/b60edae71b9e.jpg",
  swift: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/45fd97823bb2.jpg",
  rav4: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/2545a932c212.jpg",
  pajero: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/87b4ed6fd156.jpg",
  fortuner: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/43b90a90b50a.jpg",
};

const DOCS_OK = JSON.stringify({ carteGrise: true, controleTechnique: true, historique: true });
const DOCS_PARTIAL = JSON.stringify({ carteGrise: true, controleTechnique: true, historique: false });

async function main() {
  console.log("Seed Kosalisa...");

  // Configuration centrale
  await db.setting.upsert({
    where: { id: "global" },
    update: {},
    create: {
      id: "global",
      data: JSON.stringify({
        currency: "CDF",
        commissionPct: 8,
        depositPct: 20,
        cancellationHours: 24,
        ride: {
          STANDARD: { base: 2000, perKm: 350 },
          CONFORT: { base: 3000, perKm: 500 },
          VAN: { base: 3500, perKm: 600 },
        },
      }),
    },
  });

  const pw = hashPassword("Demo1234!");

  // --- Utilisateurs ---
  const support = await db.user.upsert({
    where: { email: "support@kosalisa.cd" },
    update: {},
    create: {
      email: "support@kosalisa.cd",
      username: "support",
      name: "Support Kosalisa",
      passwordHash: pw,
      role: "CLIENT",
      city: "Kinshasa",
      phone: "+243810000000",
    },
  });

  const client = await db.user.upsert({
    where: { email: "client@demo.cd" },
    update: {},
    create: {
      email: "client@demo.cd",
      name: "Passager Demo",
      passwordHash: pw,
      role: "CLIENT",
      city: "Kinshasa",
      phone: "+243810000001",
    },
  });

  let driver = await db.user.findFirst({
    where: { OR: [{ email: "driver@demo.cd" }, { username: "demo.chauffeur" }] },
  });
  if (driver) {
    driver = await db.user.update({
      where: { id: driver.id },
      data: {
        email: "driver@demo.cd",
        username: "demo.chauffeur",
        name: "Jean-Paul Mwamba",
        passwordHash: pw,
        role: "DRIVER",
        kycStatus: "APPROVED",
        kycDocuments: JSON.stringify([
          { type: "PERMIS", fileName: "permis_jp_mwamba.pdf", uploadedAt: new Date().toISOString() },
          { type: "CARTE_GRISE", fileName: "carte_grise_vehicule.pdf", uploadedAt: new Date().toISOString() },
          { type: "ASSURANCE", fileName: "assurance_2025.pdf", uploadedAt: new Date().toISOString() },
          { type: "IDENTITE", fileName: "photo_identite.jpg", uploadedAt: new Date().toISOString() },
        ]),
        driverOnline: true,
        driverRating: 4.8,
        walletBalance: 48500,
        city: "Kinshasa",
        phone: "+243810000002",
        status: "ACTIVE",
      },
    });
  } else {
    driver = await db.user.create({
      data: {
        email: "driver@demo.cd",
        username: "demo.chauffeur",
        name: "Jean-Paul Mwamba",
        passwordHash: pw,
        role: "DRIVER",
        kycStatus: "APPROVED",
        kycDocuments: JSON.stringify([
          { type: "PERMIS", fileName: "permis_jp_mwamba.pdf", uploadedAt: new Date().toISOString() },
          { type: "CARTE_GRISE", fileName: "carte_grise_vehicule.pdf", uploadedAt: new Date().toISOString() },
          { type: "ASSURANCE", fileName: "assurance_2025.pdf", uploadedAt: new Date().toISOString() },
          { type: "IDENTITE", fileName: "photo_identite.jpg", uploadedAt: new Date().toISOString() },
        ]),
        driverOnline: true,
        driverRating: 4.8,
        walletBalance: 48500,
        city: "Kinshasa",
        phone: "+243810000002",
      },
    });
  }

  // Purge des courses de test restees en recherche (restes de smoke-tests)
  await db.ride.deleteMany({
    where: { status: "SEARCHING", createdAt: { lt: new Date(Date.now() - 30 * 60 * 1000) } },
  });

  const pendingDriver = await db.user.upsert({
    where: { email: "candidat@demo.cd" },
    update: {},
    create: {
      email: "candidat@demo.cd",
      name: "Olivier Mbala",
      passwordHash: pw,
      role: "DRIVER",
      kycStatus: "PENDING",
      kycDocuments: JSON.stringify([
        { type: "PERMIS", fileName: "permis_olivier_mbala.pdf", uploadedAt: new Date().toISOString() },
        { type: "CASIER_JUDICIAIRE", fileName: "casier_olivier.pdf", uploadedAt: new Date().toISOString() },
        { type: "IDENTITE", fileName: "cni_olivier.jpg", uploadedAt: new Date().toISOString() },
      ]),
      city: "Kinshasa",
      phone: "+243810000003",
    },
  });

  const seller1 = await db.user.upsert({
    where: { email: "vendeur1@demo.cd" },
    update: {},
    create: {
      email: "vendeur1@demo.cd",
      name: "Kin Auto Vente",
      passwordHash: pw,
      role: "SELLER",
      city: "Kinshasa",
      phone: "+243810000004",
    },
  });

  const seller2 = await db.user.upsert({
    where: { email: "vendeur2@demo.cd" },
    update: {},
    create: {
      email: "vendeur2@demo.cd",
      name: "Gombe Motors",
      passwordHash: pw,
      role: "SELLER",
      city: "Kinshasa",
      phone: "+243810000005",
    },
  });

  // --- Catalogue ---
  const carData = [
    { seller: seller1, title: "Toyota Land Cruiser Prado TX-L", brand: "Toyota", model: "Land Cruiser Prado", year: 2020, mileage: 38000, fuel: "ESSENCE", transmission: "AUTOMATIQUE", price: 68500000, rentPricePerDay: 250000, condition: "USED", commune: "Gombe", img: IMG.prado, docs: DOCS_OK, desc: "Prado TX-L tres bien entretenu, importe du Japon, entretien Toyota Gombe a jour. Climatisation bi-zone, 7 places, attelage." },
    { seller: seller1, title: "Toyota Corolla 1.8 Confort", brand: "Toyota", model: "Corolla", year: 2021, mileage: 21000, fuel: "ESSENCE", transmission: "AUTOMATIQUE", price: 16500000, rentPricePerDay: 90000, condition: "USED", commune: "Limete", img: IMG.corolla, docs: DOCS_OK, desc: "Corolla impeccable, consommation economique, ideale pour la ville et les longs trajets Kinshasa - Matadi." },
    { seller: seller2, title: "Toyota Hilux Double Cabine 4x4", brand: "Toyota", model: "Hilux", year: 2019, mileage: 61000, fuel: "DIESEL", transmission: "MANUELLE", price: 29500000, rentPricePerDay: 150000, condition: "USED", commune: "Kintambo", img: IMG.hilux, docs: DOCS_PARTIAL, desc: "Hilux robuste pour chantiers et pistes. Benne renforcee, pneus off-road recents." },
    { seller: seller2, title: "Nissan X-Trail 2.5 SV", brand: "Nissan", model: "X-Trail", year: 2020, mileage: 34000, fuel: "ESSENCE", transmission: "AUTOMATIQUE", price: 24500000, rentPricePerDay: 130000, condition: "USED", commune: "Ngaliema", img: IMG.xtrail, docs: DOCS_OK, desc: "SUV familial 5 places, toit ouvrant, camera de recul. Premier proprietaire." },
    { seller: seller1, title: "Hyundai Tucson Executive", brand: "Hyundai", model: "Tucson", year: 2021, mileage: 18000, fuel: "ESSENCE", transmission: "AUTOMATIQUE", price: 26000000, rentPricePerDay: 120000, condition: "USED", commune: "Gombe", img: IMG.tucson, docs: DOCS_OK, desc: "Tucson Executive, garantie constructeur restante, carnet complet." },
    { seller: seller2, title: "Ford Ranger XLT 3.2", brand: "Ford", model: "Ranger", year: 2019, mileage: 66000, fuel: "DIESEL", transmission: "MANUELLE", price: 28500000, rentPricePerDay: null, condition: "USED", commune: "Masina", img: IMG.ranger, docs: DOCS_PARTIAL, desc: "Ranger XLT 4x4, apte aux terrains difficiles, entretien regularise." },
    { seller: seller1, title: "Mercedes-Benz GLE 300d 4Matic", brand: "Mercedes-Benz", model: "GLE", year: 2019, mileage: 45000, fuel: "DIESEL", transmission: "AUTOMATIQUE", price: 55000000, rentPricePerDay: 220000, condition: "USED", commune: "Gombe", img: IMG.gle, docs: DOCS_OK, desc: "GLE 300d premium, interieur cuir, MBUX, historique concessionnaire." },
    { seller: seller2, title: "Kia Sportage 1.6 GT-Line", brand: "Kia", model: "Sportage", year: 2021, mileage: 15000, fuel: "ESSENCE", transmission: "AUTOMATIQUE", price: 23500000, rentPricePerDay: null, condition: "USED", commune: "Bandalungwa", img: IMG.sportage, docs: DOCS_OK, desc: "Sportage GT-Line sportive, ecran tactile 10 pouces, cam 360." },
    { seller: seller1, title: "Suzuki Swift GLX", brand: "Suzuki", model: "Swift", year: 2022, mileage: 8000, fuel: "ESSENCE", transmission: "MANUELLE", price: 11500000, rentPricePerDay: 75000, condition: "NEW", commune: "Limete", img: IMG.swift, docs: DOCS_OK, desc: "Swift quasi neuve, tres economique, parfaite pour debuter." },
    { seller: seller2, title: "Toyota RAV4 Hybrid AWD", brand: "Toyota", model: "RAV4", year: 2020, mileage: 29000, fuel: "HYBRIDE", transmission: "AUTOMATIQUE", price: 27500000, rentPricePerDay: 125000, condition: "USED", commune: "Ngaliema", img: IMG.rav4, docs: DOCS_OK, desc: "RAV4 hybride, faible consommation, ideaux trajets urbains." },
    { seller: seller1, title: "Mitsubishi Pajero 3.2 DI-D", brand: "Mitsubishi", model: "Pajero", year: 2018, mileage: 78000, fuel: "DIESEL", transmission: "AUTOMATIQUE", price: 22000000, rentPricePerDay: null, condition: "USED", commune: "Kintambo", img: IMG.pajero, docs: DOCS_PARTIAL, desc: "Pajero legendaire pour les grands trajets, 4x4 permanent." },
    { seller: seller2, title: "Toyota Fortuner 2.8 GD6", brand: "Toyota", model: "Fortuner", year: 2020, mileage: 26000, fuel: "DIESEL", transmission: "AUTOMATIQUE", price: 38000000, rentPricePerDay: 160000, condition: "USED", commune: "Gombe", img: IMG.fortuner, docs: DOCS_OK, desc: "Fortuner 7 places, suspension confort, ideale familles et missions." },
  ];

  const createdCars: { id: string }[] = [];
  for (const c of carData) {
    const existing = await db.car.findFirst({ where: { title: c.title } });
    if (existing) {
      createdCars.push(existing);
      continue;
    }
    const created = await db.car.create({
      data: {
        sellerId: c.seller.id,
        title: c.title,
        brand: c.brand,
        model: c.model,
        year: c.year,
        mileage: c.mileage,
        fuel: c.fuel,
        transmission: c.transmission,
        price: c.price,
        rentPricePerDay: c.rentPricePerDay,
        condition: c.condition,
        description: c.desc,
        city: "Kinshasa",
        commune: c.commune,
        imageUrl: c.img,
        images: JSON.stringify([c.img]),
        forSale: true,
        forRent: !!c.rentPricePerDay,
        verified: c.docs === DOCS_OK,
        docs: c.docs,
        status: "AVAILABLE",
      },
    });
    createdCars.push(created);
  }

  // Vehicule vendu (historique de commande)
  let soldCar = await db.car.findFirst({ where: { title: "Toyota Alphard 2.5" } });
  if (!soldCar) {
    soldCar = await db.car.create({
      data: {
        sellerId: seller1.id,
        title: "Toyota Alphard 2.5",
        brand: "Toyota",
        model: "Alphard",
        year: 2019,
        mileage: 42000,
        fuel: "ESSENCE",
        transmission: "AUTOMATIQUE",
        price: 42000000,
        condition: "USED",
        description: "Van premium 8 places, livre et happy client.",
        city: "Kinshasa",
        commune: "Gombe",
        imageUrl: IMG.fortuner,
        images: JSON.stringify([IMG.fortuner]),
        forSale: true,
        forRent: false,
        verified: true,
        docs: DOCS_OK,
        status: "SOLD",
      },
    });
  }

  // --- Commande livree (demo suivi) ---
  const existingOrder = await db.order.findFirst({ where: { carId: soldCar.id } });
  if (!existingOrder) {
    await db.order.create({
      data: {
        carId: soldCar.id,
        buyerId: client.id,
        amount: 42000000,
        commission: Math.round(42000000 * 0.08),
        status: "DELIVERED",
        paymentMethod: "MOBILE_MONEY",
        paymentRef: "KSL-DEMO001",
      },
    });
  }

  // --- Course terminee (demo gains) ---
  const existingRide = await db.ride.findFirst({ where: { passengerId: client.id, status: "COMPLETED" } });
  if (!existingRide) {
    await db.ride.create({
      data: {
        passengerId: client.id,
        driverId: driver.id,
        pickupLabel: "Place du 30 Juin (Gombe)",
        destLabel: "Aeroport International de N'djili",
        distanceKm: 20.5,
        vehicleType: "CONFORT",
        price: 13250,
        paymentMethod: "MOBILE_MONEY",
        status: "COMPLETED",
        passengerRating: 5,
        driverRating: 5,
      },
    });
    await db.review.create({
      data: {
        authorId: client.id,
        targetId: driver.id,
        context: "RIDE",
        rating: 5,
        comment: "Chauffeur ponctuel et tres courtois. Voiture propre, conduite prudente jusqu'a l'aeroport.",
      },
    });
  }

  // --- Location confirmee a venir ---
  const existingRental = await db.rental.findFirst({ where: { clientId: client.id } });
  if (!existingRental && createdCars[1]) {
    const start = new Date();
    start.setDate(start.getDate() + 5);
    const end = new Date(start);
    end.setDate(end.getDate() + 3);
    await db.rental.create({
      data: {
        carId: createdCars[1].id,
        ownerId: seller1.id,
        clientId: client.id,
        startDate: start,
        endDate: end,
        days: 3,
        dailyPrice: 90000,
        totalAmount: 270000,
        deposit: Math.round(270000 * 0.2),
        status: "CONFIRMED",
        contractSigned: true,
        signatureName: "Passager Demo",
      },
    });
  }

  // --- Avis vendeurs ---
  const existingReviews = await db.review.count({ where: { targetId: seller1.id } });
  if (existingReviews === 0) {
    await db.review.createMany({
      data: [
        { authorId: client.id, targetId: seller1.id, context: "SALE", rating: 5, comment: "Vendeur serieux, dossier complet, livraison rapide." },
        { authorId: pendingDriver.id, targetId: seller1.id, context: "SALE", rating: 4, comment: "Bon accueil, vehicule conforme a la description." },
        { authorId: seller2.id, targetId: seller1.id, context: "SALE", rating: 5, comment: "Partenaire fiable depuis deux ans." },
        { authorId: client.id, targetId: seller2.id, context: "SALE", rating: 4, comment: "Bon suivi apres-vente." },
      ],
    });
  }

  // --- Messagerie (chiffree) ---
  const threadId = [client.id, seller1.id].sort().join(":");
  const existingMsg = await db.message.findFirst({ where: { threadId } });
  if (!existingMsg) {
    const now = Date.now();
    await db.message.createMany({
      data: [
        { threadId, senderId: client.id, content: encryptAtRest("Bonjour, le Prado TX-L est-il toujours disponible ?"), createdAt: new Date(now - 3600000) },
        { threadId, senderId: seller1.id, content: encryptAtRest("Bonjour ! Oui, il est disponible. Puis-je vous proposer un essai demain matin au showroom de Gombe ?"), createdAt: new Date(now - 3400000), readAt: new Date(now - 3300000) },
        { threadId, senderId: client.id, content: encryptAtRest("Parfait, je serai la vers 10h. Le controle technique est-il a jour ?"), createdAt: new Date(now - 1800000) },
        { threadId, senderId: seller1.id, content: encryptAtRest("Oui, CT valide jusqu'en decembre. Dossier complet : carte grise, carnet d'entretien, factures Toyota."), createdAt: new Date(now - 900000), readAt: new Date(now - 800000) },
      ],
    });
  }

  // --- Notification d'accueil ---
  const existingNotif = await db.notification.findFirst({ where: { userId: client.id } });
  if (!existingNotif) {
    await db.notification.create({
      data: {
        userId: client.id,
        title: "Bienvenue sur Kosalisa",
        body: "Votre compte est pret. Bougez, achetez, vendez en toute securite.",
        type: "INFO",
      },
    });
  }

  // Journal d'audit
  await db.auditLog.create({
    data: { actor: "system", action: "SEED_EXECUTED", details: "Donnees de demonstration Kosalisa initialisees" },
  });

  const counts = {
    users: await db.user.count(),
    cars: await db.car.count(),
    rides: await db.ride.count(),
    rentals: await db.rental.count(),
    orders: await db.order.count(),
    messages: await db.message.count(),
  };
  console.log("Seed termine :", counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });

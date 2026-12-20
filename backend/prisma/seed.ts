// ================================================================
// Données de démonstration — NextCampus / Smart Campus
//
// Remplit la base avec un établissement fictif réaliste (2 classes,
// 3 comptes de démonstration de rôles différents, emplois du temps,
// notes, absences, annonces, ressources, réservations, notifications)
// pour que la plateforme soit immédiatement présentable.
//
//   npm run seed          -> ne fait rien si la démo existe déjà
//   npm run seed:reset    -> supprime puis recrée UNIQUEMENT les données démo
//
// Sécurité : tout ce que ce script crée est repérable (e-mails en
// @nextcampus.demo, classes et ressources nommées explicitement). Le
// reset ne touche jamais aux autres comptes ni aux autres données.
// Les mots de passe de démo sont volontairement publics (ils figurent
// dans le README) : ne jamais les réutiliser ailleurs.
// ================================================================
import "dotenv/config";
import bcrypt from "bcrypt";
import { PrismaClient, DayOfWeek, NotificationType } from "@prisma/client";

const prisma = new PrismaClient();

export const DEMO_PASSWORD = "Demo2026!";
const DEMO_DOMAIN = "@nextcampus.demo";

const CLASS_NAMES = ["B3 Développement Web", "B2 Réseaux et Cybersécurité"];
const RESOURCE_NAMES = [
  "Salle de travail 1",
  "Salle projet",
  "Amphithéâtre",
  "Vidéoprojecteur portable",
  "Ordinateur portable",
];

// Générateur pseudo-aléatoire à graine fixe : les notes et absences sont
// "aléatoires" mais identiques à chaque exécution (démo reproductible).
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(2026);

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000);
function daysAhead(n: number) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + n);
  return d;
}

async function removeDemoData() {
  // 1) Utilisateurs démo : la suppression en cascade emporte leurs notes,
  //    absences, notifications, réservations et annonces.
  const users = await prisma.user.deleteMany({ where: { email: { endsWith: DEMO_DOMAIN } } });
  // 2) Classes démo : emporte matières, emploi du temps, annonces ciblées.
  const classes = await prisma.class.deleteMany({ where: { name: { in: CLASS_NAMES } } });
  // 3) Ressources démo : emporte leurs réservations.
  const resources = await prisma.resource.deleteMany({ where: { name: { in: RESOURCE_NAMES } } });
  console.log(`Supprimé : ${users.count} utilisateurs, ${classes.count} classes, ${resources.count} ressources de démo.`);
}

async function main() {
  const reset = process.argv.includes("--reset");

  const host = (process.env.DATABASE_URL || "").match(/@([^/:?]+)/)?.[1] ?? "base inconnue";
  console.log(`Base ciblée : ${host}`);

  const exists = await prisma.user.findUnique({ where: { email: `admin${DEMO_DOMAIN}` } });
  if (exists && !reset) {
    console.log("Les données de démonstration existent déjà. Utilisez `npm run seed:reset` pour les recréer.");
    return;
  }
  if (reset) await removeDemoData();

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // ---------- Classes ----------
  const b3 = await prisma.class.create({ data: { name: CLASS_NAMES[0], year: 2026 } });
  const b2 = await prisma.class.create({ data: { name: CLASS_NAMES[1], year: 2027 } });

  // ---------- Comptes ----------
  const mk = (first: string, last: string, email: string, role: "STUDENT" | "TEACHER" | "ADMIN", classId?: string) =>
    prisma.user.create({
      data: { firstName: first, lastName: last, email: `${email}${DEMO_DOMAIN}`, password: hash, role, classId },
    });

  const admin = await mk("Camille", "Leroy", "admin", "ADMIN");
  const martin = await mk("Sophie", "Martin", "enseignant", "TEACHER");
  const dubois = await mk("Thomas", "Dubois", "enseignant.reseaux", "TEACHER");

  const b3Students = [
    await mk("Léa", "Bernard", "etudiant", "STUDENT", b3.id), // compte mis en avant
    await mk("Hugo", "Petit", "hugo.petit", "STUDENT", b3.id),
    await mk("Inès", "Moreau", "ines.moreau", "STUDENT", b3.id),
    await mk("Lucas", "Roux", "lucas.roux", "STUDENT", b3.id),
    await mk("Emma", "Fontaine", "emma.fontaine", "STUDENT", b3.id),
  ];
  const b2Students = [
    await mk("Nathan", "Girard", "nathan.girard", "STUDENT", b2.id),
    await mk("Jade", "Lambert", "jade.lambert", "STUDENT", b2.id),
    await mk("Louis", "Garnier", "louis.garnier", "STUDENT", b2.id),
  ];
  const featured = b3Students[0];

  // ---------- Matières ----------
  const sub = (name: string, classId: string, teacherId: string) =>
    prisma.subject.create({ data: { name, classId, teacherId } });

  const web = await sub("Développement Web", b3.id, martin.id);
  const bdd = await sub("Bases de données", b3.id, martin.id);
  const algo = await sub("Algorithmique", b3.id, dubois.id);
  const anglais = await sub("Anglais technique", b3.id, dubois.id);
  const projet = await sub("Gestion de projet", b3.id, martin.id);

  const reseaux = await sub("Réseaux", b2.id, dubois.id);
  const secu = await sub("Cybersécurité", b2.id, dubois.id);
  const systemes = await sub("Systèmes d'exploitation", b2.id, martin.id);

  // ---------- Emploi du temps ----------
  const slot = (classId: string, subjectId: string, dayOfWeek: DayOfWeek, startTime: string, endTime: string, room: string) => ({
    classId, subjectId, dayOfWeek, startTime, endTime, room,
  });
  await prisma.scheduleEntry.createMany({
    data: [
      slot(b3.id, web.id, "MONDAY", "09:00", "12:00", "A101"),
      slot(b3.id, bdd.id, "MONDAY", "13:30", "15:30", "A102"),
      slot(b3.id, algo.id, "TUESDAY", "09:00", "11:00", "A101"),
      slot(b3.id, web.id, "TUESDAY", "14:00", "17:00", "A101"),
      slot(b3.id, bdd.id, "WEDNESDAY", "09:00", "12:00", "A102"),
      slot(b3.id, anglais.id, "THURSDAY", "10:00", "12:00", "B201"),
      slot(b3.id, projet.id, "THURSDAY", "14:00", "16:00", "B201"),
      slot(b3.id, algo.id, "FRIDAY", "09:00", "11:00", "A101"),
      slot(b3.id, web.id, "FRIDAY", "11:00", "12:30", "A101"),

      slot(b2.id, reseaux.id, "MONDAY", "09:00", "12:00", "C301"),
      slot(b2.id, secu.id, "TUESDAY", "10:00", "12:00", "C301"),
      slot(b2.id, systemes.id, "WEDNESDAY", "14:00", "17:00", "C302"),
      slot(b2.id, reseaux.id, "THURSDAY", "09:00", "11:00", "C301"),
      slot(b2.id, secu.id, "FRIDAY", "13:30", "16:30", "C302"),
    ],
  });

  // ---------- Notes ----------
  // Chaque étudiant a un "niveau" (moyenne visée) ; chaque note s'en écarte un peu.
  const level = new Map<string, number>();
  [14.5, 12, 16, 10.5, 13.5].forEach((v, i) => level.set(b3Students[i].id, v));
  [12.5, 15, 9.5].forEach((v, i) => level.set(b2Students[i].id, v));

  const comments = ["Bon travail", "Peut mieux faire", "Très bien", "Projet rendu en retard", "Solide", null, null];
  const grades: { studentId: string; subjectId: string; value: number; maxValue: number; comment: string | null; date: Date }[] = [];
  const addGrades = (students: { id: string }[], subjects: { id: string }[]) => {
    for (const st of students) {
      for (const su of subjects) {
        const n = 3 + Math.floor(rand() * 3); // 3 à 5 notes par matière
        for (let k = 0; k < n; k++) {
          const maxValue = rand() < 0.25 ? 10 : 20;
          const raw = (level.get(st.id) ?? 12) + (rand() - 0.5) * 6;
          const value = Math.max(0, Math.min(maxValue, Math.round(((raw * maxValue) / 20) * 2) / 2));
          grades.push({
            studentId: st.id,
            subjectId: su.id,
            value,
            maxValue,
            comment: comments[Math.floor(rand() * comments.length)],
            date: daysAgo(5 + Math.floor(rand() * 70)),
          });
        }
      }
    }
  };
  addGrades(b3Students, [web, bdd, algo, anglais, projet]);
  addGrades(b2Students, [reseaux, secu, systemes]);
  await prisma.grade.createMany({ data: grades });

  // ---------- Absences ----------
  const absences: { studentId: string; subjectId: string; date: Date; justified: boolean; comment: string | null }[] = [];
  const addAbsences = (students: { id: string }[], subjects: { id: string }[]) => {
    for (const st of students) {
      const n = Math.floor(rand() * 4); // 0 à 3 absences
      for (let k = 0; k < n; k++) {
        const justified = rand() < 0.5;
        absences.push({
          studentId: st.id,
          subjectId: subjects[Math.floor(rand() * subjects.length)].id,
          date: daysAgo(3 + Math.floor(rand() * 60)),
          justified,
          comment: justified ? "Certificat médical" : null,
        });
      }
    }
  };
  addAbsences(b3Students, [web, bdd, algo, anglais, projet]);
  addAbsences(b2Students, [reseaux, secu, systemes]);
  // Le compte mis en avant a toujours un exemple de chaque cas.
  absences.push(
    { studentId: featured.id, subjectId: algo.id, date: daysAgo(9), justified: true, comment: "Rendez-vous médical" },
    { studentId: featured.id, subjectId: anglais.id, date: daysAgo(2), justified: false, comment: null },
  );
  await prisma.absence.createMany({ data: absences });

  // ---------- Annonces ----------
  await prisma.announcement.createMany({
    data: [
      {
        title: "Bienvenue sur NextCampus",
        content:
          "Cette plateforme centralise vos emplois du temps, notes, absences et réservations. Consultez régulièrement vos notifications (la cloche en haut à droite).",
        authorId: admin.id,
        classId: null,
        createdAt: daysAgo(14),
      },
      {
        title: "Soutenances de fin d'année",
        content: "Les soutenances de la promotion B3 auront lieu en juin. Le calendrier détaillé sera publié le mois prochain. Pensez à finaliser vos rapports.",
        authorId: martin.id,
        classId: b3.id,
        createdAt: daysAgo(6),
      },
      {
        title: "TP Réseaux — apportez votre câble console",
        content: "Pour la séance de jeudi, chaque étudiant doit venir avec un câble console. Des câbles de prêt sont disponibles à l'accueil.",
        authorId: dubois.id,
        classId: b2.id,
        createdAt: daysAgo(3),
      },
      {
        title: "Maintenance des salles informatiques",
        content: "Les salles A101 et A102 seront indisponibles vendredi après-midi pour une mise à jour du parc.",
        authorId: admin.id,
        classId: null,
        createdAt: daysAgo(1),
      },
    ],
  });

  // ---------- Ressources et réservations ----------
  const room1 = await prisma.resource.create({ data: { name: RESOURCE_NAMES[0], type: "ROOM", capacity: 6 } });
  const roomProjet = await prisma.resource.create({ data: { name: RESOURCE_NAMES[1], type: "ROOM", capacity: 12 } });
  await prisma.resource.create({ data: { name: RESOURCE_NAMES[2], type: "ROOM", capacity: 120 } });
  const videoproj = await prisma.resource.create({ data: { name: RESOURCE_NAMES[3], type: "EQUIPMENT" } });
  const laptop = await prisma.resource.create({ data: { name: RESOURCE_NAMES[4], type: "EQUIPMENT" } });

  await prisma.booking.createMany({
    data: [
      { resourceId: room1.id, userId: featured.id, date: daysAhead(1), startTime: "14:00", endTime: "16:00", purpose: "Révisions de groupe — Bases de données" },
      { resourceId: room1.id, userId: b3Students[1].id, date: daysAhead(1), startTime: "16:00", endTime: "17:30", purpose: "Travail sur le projet de fin d'année" },
      { resourceId: roomProjet.id, userId: martin.id, date: daysAhead(2), startTime: "09:00", endTime: "12:00", purpose: "Atelier de gestion de projet" },
      { resourceId: videoproj.id, userId: dubois.id, date: daysAhead(3), startTime: "10:00", endTime: "12:00", purpose: "Présentation Réseaux" },
      { resourceId: laptop.id, userId: b2Students[0].id, date: daysAhead(4), startTime: "13:30", endTime: "15:30", purpose: "Démonstration de TP" },
    ],
  });

  // ---------- Notifications (compte mis en avant) ----------
  const notif = (message: string, type: NotificationType, read: boolean, ago: number) => ({
    userId: featured.id, message, type, read, createdAt: daysAgo(ago),
  });
  await prisma.notification.createMany({
    data: [
      notif("Nouvelle annonce : Maintenance des salles informatiques", "ANNOUNCEMENT", false, 1),
      notif("Une absence non justifiée a été enregistrée en Anglais technique.", "ABSENCE", false, 2),
      notif("Nouvelle note en Développement Web.", "GRADE", false, 4),
      notif("Nouvelle annonce : Soutenances de fin d'année", "ANNOUNCEMENT", true, 6),
      notif("Nouvelle note en Bases de données.", "GRADE", true, 11),
    ],
  });

  console.log(`
Données de démonstration créées.
  Classes : 2 · Étudiants : ${b3Students.length + b2Students.length} · Enseignants : 2 · Admin : 1
  Notes : ${grades.length} · Absences : ${absences.length}

Comptes de démonstration (mot de passe : ${DEMO_PASSWORD})
  Administrateur : admin${DEMO_DOMAIN}
  Enseignant     : enseignant${DEMO_DOMAIN}
  Étudiant       : etudiant${DEMO_DOMAIN}
`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
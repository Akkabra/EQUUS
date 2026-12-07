import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  arenas,
  attendance,
  bookings,
  evaluationCriteria,
  evaluations,
  evaluationResults,
  evaluationTemplates,
  guardians,
  horseActivity,
  horseHealthRecords,
  horseRestrictions,
  horses,
  instructorAvailability,
  instructorCertifications,
  instructors,
  lessons,
  lessonTypes,
  notificationPreferences,
  packageTransactions,
  paymentReceipts,
  payments,
  plans,
  profiles,
  schoolUsers,
  studentGuardians,
  studentPackages,
  students,
  userInvitations,
} from '../db/schema.ts';

export interface SeedDemoSummary {
  instructorsCreated: number;
  horsesCreated: number;
  guardiansCreated: number;
  studentsCreated: number;
  usersCreated: number;
  lessonsCreated: number;
  paymentsCreated: number;
  evaluationsCreated: number;
}

export async function seedDemoDataForSchool(
  schoolId: number,
  actorProfileId: number
): Promise<SeedDemoSummary> {
  const summary: SeedDemoSummary = {
    instructorsCreated: 0,
    horsesCreated: 0,
    guardiansCreated: 0,
    studentsCreated: 0,
    usersCreated: 0,
    lessonsCreated: 0,
    paymentsCreated: 0,
    evaluationsCreated: 0,
  };

  await db.transaction(async (tx) => {
    // 1. Ensure Arenas, Lesson Types, Plans, and Evaluation Templates exist
    let schoolArenas = await tx.select().from(arenas).where(eq(arenas.schoolId, schoolId));
    if (schoolArenas.length === 0) {
      schoolArenas = await tx
        .insert(arenas)
        .values([
          {
            schoolId,
            name: 'Pista Principal Cubierta',
            surfaceType: 'Arena sílice geotextil',
            dimensions: '60m x 20m',
            isCovered: true,
            capacityHorses: 8,
          },
          {
            schoolId,
            name: 'Pista de Salto Exterior',
            surfaceType: 'Arena fina drenante',
            dimensions: '70m x 40m',
            isCovered: false,
            capacityHorses: 10,
          },
          {
            schoolId,
            name: 'Picadero de Iniciación',
            surfaceType: 'Arena compactada',
            dimensions: '25m diámetro',
            isCovered: true,
            capacityHorses: 4,
          },
        ])
        .returning();
    }

    let schoolLessonTypes = await tx
      .select()
      .from(lessonTypes)
      .where(eq(lessonTypes.schoolId, schoolId));
    if (schoolLessonTypes.length === 0) {
      schoolLessonTypes = await tx
        .insert(lessonTypes)
        .values([
          {
            schoolId,
            name: 'Iniciación ecuestre',
            modality: 'individual',
            defaultDurationMin: 45,
            defaultCapacity: 2,
            colorHex: '#173C32',
            description: 'Equilibrio, asiento y manejo seguro al paso y trote.',
          },
          {
            schoolId,
            name: 'Doma clásica',
            modality: 'individual',
            defaultDurationMin: 60,
            defaultCapacity: 2,
            colorHex: '#255245',
            description: 'Contacto, impulsión, rectitud y transiciones técnicas.',
          },
          {
            schoolId,
            name: 'Salto formativo',
            modality: 'group',
            defaultDurationMin: 60,
            defaultCapacity: 4,
            colorHex: '#7A5E26',
            description: 'Cavaletti, ritmo en pista y recorridos progresivos.',
          },
          {
            schoolId,
            name: 'Preparación competitiva',
            modality: 'individual',
            defaultDurationMin: 60,
            defaultCapacity: 2,
            colorHex: '#102B25',
            description: 'Entrenamiento orientado a calendario de concursos.',
          },
        ])
        .returning();
    }

    let schoolPlans = await tx.select().from(plans).where(eq(plans.schoolId, schoolId));
    if (schoolPlans.length === 0) {
      schoolPlans = await tx
        .insert(plans)
        .values([
          {
            schoolId,
            name: 'Plan Mensual 4 Clases',
            description: 'Una sesión semanal para jinetes en iniciación o mantenimiento.',
            priceCents: 48000000,
            lessonCount: 4,
            validityDays: 35,
            modality: 'mixto',
            conditions: 'Cancelaciones con 12h de anticipación.',
          },
          {
            schoolId,
            name: 'Plan Mensual 8 Clases',
            description: 'Dos sesiones semanales de progresión técnica continua.',
            priceCents: 88000000,
            lessonCount: 8,
            validityDays: 35,
            modality: 'mixto',
            conditions: 'Incluye evaluación trimestral.',
          },
          {
            schoolId,
            name: 'Plan Competitivo 12 Clases',
            description: 'Tres sesiones semanales enfocadas en doma y salto.',
            priceCents: 124000000,
            lessonCount: 12,
            validityDays: 45,
            modality: 'individual',
            conditions: 'Prioridad en reserva de caballo maestro.',
          },
        ])
        .returning();
    }

    let schoolTemplates = await tx
      .select()
      .from(evaluationTemplates)
      .where(eq(evaluationTemplates.schoolId, schoolId));
    if (schoolTemplates.length === 0) {
      const [tpl] = await tx
        .insert(evaluationTemplates)
        .values({
          schoolId,
          name: 'Rúbrica Técnica Integral EQUUS',
          level: 'General',
          description: 'Evaluación integral de asiento, ayudas, ritmo y seguridad ecuestre.',
        })
        .returning();

      await tx.insert(evaluationCriteria).values([
        { templateId: tpl.id, name: 'Postura y equilibrio en silla', category: 'Asiento', maxScore: 10, sortOrder: 1 },
        { templateId: tpl.id, name: 'Independencia de manos y contacto', category: 'Ayudas', maxScore: 10, sortOrder: 2 },
        { templateId: tpl.id, name: 'Precisión en transiciones y figuras', category: 'Técnica', maxScore: 10, sortOrder: 3 },
        { templateId: tpl.id, name: 'Control de ritmo e impulsión', category: 'Cadencia', maxScore: 10, sortOrder: 4 },
        { templateId: tpl.id, name: 'Cuidado y manejo del caballo', category: 'Horsemanship', maxScore: 10, sortOrder: 5 },
      ]);
      schoolTemplates = [tpl];
    }

    // 2. Seed Instructors (Idempotent by email)
    const existingInstructors = await tx
      .select()
      .from(instructors)
      .where(eq(instructors.schoolId, schoolId));

    const demoInstructorsSpec = [
      {
        firstName: 'Alejandro',
        lastName: 'Mendoza',
        email: 'a.mendoza@equus-escuela.com',
        phone: '+57 311 420 8891',
        yearsExperience: 14,
        specialties: 'Doma Clásica y Adiestramiento',
        bio: 'Maestro ecuestre certificado FEI Nivel II con trayectoria en doma de potros y formación de jinetes juveniles.',
      },
      {
        firstName: 'Camila',
        lastName: 'Valderrama',
        email: 'c.valderrama@equus-escuela.com',
        phone: '+57 315 701 3340',
        yearsExperience: 9,
        specialties: 'Salto de Obstáculos e Iniciación',
        bio: 'Especialista en formación infantil y juvenil, técnica de asiento en salto y seguridad en pista.',
      },
      {
        firstName: 'Mateo',
        lastName: 'Echavarría',
        email: 'm.echavarria@equus-escuela.com',
        phone: '+57 316 832 1044',
        yearsExperience: 11,
        specialties: 'Concurso Completo y Preparación Física',
        bio: 'Entrenador nacional de pruebas combinadas y acondicionamiento progresivo de binomios.',
      },
      {
        firstName: 'Isabella',
        lastName: 'Restrepo',
        email: 'i.restrepo@equus-escuela.com',
        phone: '+57 312 609 7782',
        yearsExperience: 7,
        specialties: 'Iniciación Infantil y Equilibrio',
        bio: 'Pedagogía ecuestre para primeros jinetes, manejo pie a tierra y confianza en pista.',
      },
    ];

    const instRows = [...existingInstructors];
    for (const spec of demoInstructorsSpec) {
      const match = existingInstructors.find(
        (i) => (i.email || '').toLowerCase() === spec.email.toLowerCase()
      );
      if (!match) {
        const [created] = await tx
          .insert(instructors)
          .values({ schoolId, ...spec, status: 'active' })
          .returning();
        instRows.push(created);
        summary.instructorsCreated += 1;

        await tx.insert(instructorCertifications).values({
          instructorId: created.id,
          title: `Certificación ${spec.specialties.split(' y ')[0]}`,
          issuer: 'Federación Ecuestre Nacional',
          issuedDate: '2022-03-15',
          credentialCode: `FEC-${1040 + created.id}`,
        });

        await tx.insert(instructorAvailability).values([
          { instructorId: created.id, dayOfWeek: 2, startTime: '08:00', endTime: '17:00', isAvailable: true },
          { instructorId: created.id, dayOfWeek: 3, startTime: '08:00', endTime: '17:00', isAvailable: true },
          { instructorId: created.id, dayOfWeek: 4, startTime: '08:00', endTime: '17:00', isAvailable: true },
          { instructorId: created.id, dayOfWeek: 5, startTime: '08:00', endTime: '17:00', isAvailable: true },
          { instructorId: created.id, dayOfWeek: 6, startTime: '08:00', endTime: '14:00', isAvailable: true },
        ]);
      }
    }

    // 3. Seed Horses (Idempotent by identificationCode)
    const existingHorses = await tx.select().from(horses).where(eq(horses.schoolId, schoolId));
    const demoHorsesSpec = [
      {
        name: 'Soberano',
        breed: 'Pura Raza Española',
        sex: 'Caballo',
        birthDate: '2017-04-12',
        identificationCode: 'EQ-001',
        microchip: '981020000451289',
        coatColor: 'Tordo',
        status: 'available',
        maxDailyHours: '3.0',
        observations: 'Caballo maestro ideal para doma clásica y nivel intermedio.',
      },
      {
        name: 'Alhambra',
        breed: 'Silla Francés',
        sex: 'Yegua',
        birthDate: '2018-08-22',
        identificationCode: 'EQ-002',
        microchip: '981020000459914',
        coatColor: 'Alazán',
        status: 'available',
        maxDailyHours: '3.0',
        observations: 'Excelente disposición en recorridos de salto formativo.',
      },
      {
        name: 'Bruma',
        breed: 'Lusitano',
        sex: 'Yegua',
        birthDate: '2015-02-19',
        identificationCode: 'EQ-003',
        microchip: '981020000412301',
        coatColor: 'Castaño',
        status: 'available',
        maxDailyHours: '2.5',
        observations: 'Temperamento dócil para iniciación y equilibrio básico.',
      },
      {
        name: 'Centenario',
        breed: 'Holsteiner',
        sex: 'Castrado',
        birthDate: '2016-11-05',
        identificationCode: 'EQ-004',
        microchip: '981020000478810',
        coatColor: 'Negro',
        status: 'resting',
        maxDailyHours: '2.0',
        observations: 'En semana de descanso programado tras concurso regional.',
      },
      {
        name: 'Relámpago',
        breed: 'Hannoveriano',
        sex: 'Castrado',
        birthDate: '2019-06-14',
        identificationCode: 'EQ-005',
        microchip: '981020000490122',
        coatColor: 'Bayo',
        status: 'available',
        maxDailyHours: '3.0',
        observations: 'Gran amplitud de tranco para nivel avanzado y competitivo.',
      },
      {
        name: 'Duquesa',
        breed: 'KWPN',
        sex: 'Yegua',
        birthDate: '2014-01-29',
        identificationCode: 'EQ-006',
        microchip: '981020000401944',
        coatColor: 'Alazán tostado',
        status: 'medical_leave',
        maxDailyHours: '1.5',
        observations: 'En recuperación preventiva de herraje ortopédico; solo caminador.',
      },
    ];

    const horseRows = [...existingHorses];
    const today = new Date();
    const nextWeek = new Date(today);
    nextWeek.setDate(today.getDate() + 7);

    for (const spec of demoHorsesSpec) {
      const match = existingHorses.find((h) => h.identificationCode === spec.identificationCode);
      if (!match) {
        const [created] = await tx.insert(horses).values({ schoolId, ...spec }).returning();
        horseRows.push(created);
        summary.horsesCreated += 1;

        if (spec.identificationCode === 'EQ-001') {
          await tx.insert(horseHealthRecords).values({
            horseId: created.id,
            recordType: 'vaccination',
            title: 'Refuerzo Influenza Equina y Tétanos',
            recordDate: today.toISOString().slice(0, 10),
            nextDueDate: nextWeek.toISOString().slice(0, 10),
            providerName: 'Clínica Equina Sabana',
            notes: 'Registro administrativo al día.',
          });
        } else if (spec.identificationCode === 'EQ-002') {
          await tx.insert(horseHealthRecords).values({
            horseId: created.id,
            recordType: 'farrier',
            title: 'Herraje completo de trabajo',
            recordDate: today.toISOString().slice(0, 10),
            nextDueDate: nextWeek.toISOString().slice(0, 10),
            providerName: 'Herrería Los Nogales',
            notes: 'Sin novedades en aplomos.',
          });
        } else if (spec.identificationCode === 'EQ-003') {
          await tx.insert(horseRestrictions).values({
            horseId: created.id,
            restrictionType: 'Peso y Nivel',
            description: 'Recomendada para jinetes de iniciación hasta 70 kg.',
            maxRiderWeightKg: 70,
            minRiderLevel: 'Iniciación',
            active: true,
          });
        }
      }
    }

    // 4. Seed Guardians (Idempotent by email)
    const existingGuardians = await tx
      .select()
      .from(guardians)
      .where(eq(guardians.schoolId, schoolId));

    const demoGuardiansSpec = [
      {
        firstName: 'María Fernanda',
        lastName: 'Ríos',
        documentId: 'CC 52890123',
        email: 'mf.rios@correo.com',
        phone: '+57 310 223 4411',
        address: 'Conjunto La Pradera Casa 18, Chía',
      },
      {
        firstName: 'Carlos Andrés',
        lastName: 'Ospina',
        documentId: 'CC 79410290',
        email: 'ca.ospina@correo.com',
        phone: '+57 300 912 7734',
        address: 'Calle 116 # 18-45, Bogotá',
      },
      {
        firstName: 'Patricia',
        lastName: 'Salazar',
        documentId: 'CC 41920311',
        email: 'p.salazar@correo.com',
        phone: '+57 313 845 0921',
        address: 'Vereda Yerbabuena Km 3, Chía',
      },
      {
        firstName: 'Rodrigo',
        lastName: 'Caicedo',
        documentId: 'CC 80145672',
        email: 'r.caicedo@correo.com',
        phone: '+57 317 512 9087',
        address: 'Hacienda San Rafael Casa 4, Sopó',
      },
    ];

    const guardianRows = [...existingGuardians];
    for (const spec of demoGuardiansSpec) {
      const match = existingGuardians.find(
        (g) => (g.email || '').toLowerCase() === spec.email.toLowerCase()
      );
      if (!match) {
        const [created] = await tx.insert(guardians).values({ schoolId, ...spec }).returning();
        guardianRows.push(created);
        summary.guardiansCreated += 1;
      }
    }

    // 5. Seed Students (Idempotent by email)
    const existingStudents = await tx
      .select()
      .from(students)
      .where(eq(students.schoolId, schoolId));

    const inst1 = instRows[0];
    const inst2 = instRows[1] || instRows[0];
    const inst3 = instRows[2] || instRows[0];
    const inst4 = instRows[3] || instRows[1] || instRows[0];

    const demoStudentsSpec = [
      {
        firstName: 'Lucía',
        lastName: 'Ospina Ríos',
        documentId: 'TI 1029841201',
        birthDate: '2014-05-18',
        email: 'lucia.ospina@correo.com',
        phone: '+57 310 223 4411',
        level: 'Intermedio',
        status: 'active',
        isMinor: true,
        emergencyContactName: 'María Fernanda Ríos',
        emergencyContactPhone: '+57 310 223 4411',
        primaryInstructorId: inst1.id,
      },
      {
        firstName: 'Mateo',
        lastName: 'Ospina Ríos',
        documentId: 'TI 1031904412',
        birthDate: '2016-09-03',
        email: 'mateo.ospina@correo.com',
        phone: '+57 300 912 7734',
        level: 'Iniciación',
        status: 'active',
        isMinor: true,
        emergencyContactName: 'Carlos Andrés Ospina',
        emergencyContactPhone: '+57 300 912 7734',
        primaryInstructorId: inst4.id,
      },
      {
        firstName: 'Sofía',
        lastName: 'Gutiérrez León',
        documentId: 'CC 1019884210',
        birthDate: '2001-03-27',
        email: 'sofia.gutierrez@correo.com',
        phone: '+57 318 650 1920',
        level: 'Avanzado',
        status: 'active',
        isMinor: false,
        emergencyContactName: 'Jorge Gutiérrez',
        emergencyContactPhone: '+57 312 440 1122',
        primaryInstructorId: inst2.id,
      },
      {
        firstName: 'Valentina',
        lastName: 'Montoya Cruz',
        documentId: 'CC 1015442109',
        birthDate: '1997-11-11',
        email: 'v.montoya@correo.com',
        phone: '+57 314 892 3301',
        level: 'Básico',
        status: 'active',
        isMinor: false,
        emergencyContactName: 'Elena Cruz',
        emergencyContactPhone: '+57 314 550 8821',
        primaryInstructorId: inst1.id,
      },
      {
        firstName: 'Tomás',
        lastName: 'Caicedo Salazar',
        documentId: 'TI 1025610984',
        birthDate: '2013-02-14',
        email: 'tomas.caicedo@correo.com',
        phone: '+57 313 845 0921',
        level: 'Intermedio',
        status: 'active',
        isMinor: true,
        emergencyContactName: 'Patricia Salazar',
        emergencyContactPhone: '+57 313 845 0921',
        primaryInstructorId: inst3.id,
      },
      {
        firstName: 'Emilia',
        lastName: 'Vargas Peña',
        documentId: 'CC 1020773190',
        birthDate: '1999-07-22',
        email: 'emilia.vargas@correo.com',
        phone: '+57 319 411 2088',
        level: 'Competitivo',
        status: 'active',
        isMinor: false,
        emergencyContactName: 'Alberto Vargas',
        emergencyContactPhone: '+57 310 781 0045',
        primaryInstructorId: inst2.id,
      },
      {
        firstName: 'Sebastián',
        lastName: 'Rojas Herrera',
        documentId: 'CC 1014209551',
        birthDate: '2003-10-08',
        email: 'sebastian.rojas@correo.com',
        phone: '+57 320 903 1147',
        level: 'Básico',
        status: 'active',
        isMinor: false,
        emergencyContactName: 'Gloria Herrera',
        emergencyContactPhone: '+57 315 220 9901',
        primaryInstructorId: inst4.id,
      },
      {
        firstName: 'Mariana',
        lastName: 'Torres Nieto',
        documentId: 'TI 1032884012',
        birthDate: '2015-12-01',
        email: 'mariana.torres@correo.com',
        phone: '+57 317 512 9087',
        level: 'Iniciación',
        status: 'active',
        isMinor: true,
        emergencyContactName: 'Rodrigo Caicedo',
        emergencyContactPhone: '+57 317 512 9087',
        primaryInstructorId: inst4.id,
      },
    ];

    const studentByEmail = new Map<string, typeof students.$inferSelect>();
    for (const s of existingStudents) {
      if (s.email) studentByEmail.set(s.email.toLowerCase(), s);
    }

    for (const spec of demoStudentsSpec) {
      const match = studentByEmail.get(spec.email.toLowerCase());
      if (!match) {
        const [created] = await tx.insert(students).values({ schoolId, ...spec }).returning();
        studentByEmail.set(spec.email.toLowerCase(), created);
        summary.studentsCreated += 1;
      }
    }

    // Link guardians to minor students
    const guardMf = guardianRows.find((g) => g.email === 'mf.rios@correo.com');
    const guardCa = guardianRows.find((g) => g.email === 'ca.ospina@correo.com');
    const guardPat = guardianRows.find((g) => g.email === 'p.salazar@correo.com');
    const guardRod = guardianRows.find((g) => g.email === 'r.caicedo@correo.com');

    const stuLucia = studentByEmail.get('lucia.ospina@correo.com');
    const stuMateo = studentByEmail.get('mateo.ospina@correo.com');
    const stuSofia = studentByEmail.get('sofia.gutierrez@correo.com');
    const stuVal = studentByEmail.get('v.montoya@correo.com');
    const stuTomas = studentByEmail.get('tomas.caicedo@correo.com');
    const stuEmilia = studentByEmail.get('emilia.vargas@correo.com');
    const stuSebas = studentByEmail.get('sebastian.rojas@correo.com');
    const stuMariana = studentByEmail.get('mariana.torres@correo.com');

    const guardianPairs: Array<{ studentId: number; guardianId: number; relationship: string; isPrimary: boolean }> = [];
    if (stuLucia && guardMf) guardianPairs.push({ studentId: stuLucia.id, guardianId: guardMf.id, relationship: 'Madre', isPrimary: true });
    if (stuMateo && guardMf) guardianPairs.push({ studentId: stuMateo.id, guardianId: guardMf.id, relationship: 'Madre', isPrimary: true });
    if (stuLucia && guardCa) guardianPairs.push({ studentId: stuLucia.id, guardianId: guardCa.id, relationship: 'Padre', isPrimary: false });
    if (stuTomas && guardPat) guardianPairs.push({ studentId: stuTomas.id, guardianId: guardPat.id, relationship: 'Madre', isPrimary: true });
    if (stuMariana && guardRod) guardianPairs.push({ studentId: stuMariana.id, guardianId: guardRod.id, relationship: 'Acudiente', isPrimary: true });

    for (const pair of guardianPairs) {
      await tx
        .insert(studentGuardians)
        .values({
          ...pair,
          canPickUp: true,
          canManageBilling: true,
        })
        .onConflictDoNothing();
    }

    // 6. Seed Demo User Accounts (profiles + school_users + entity links + invitations)
    const demoUsersSpec: Array<{
      email: string;
      fullName: string;
      phone: string;
      role: 'admin' | 'instructor' | 'guardian' | 'student';
      linkInstructorEmail?: string;
      linkGuardianEmail?: string;
      linkStudentEmail?: string;
    }> = [
      {
        email: 'coord.demo@equus-escuela.com',
        fullName: 'Daniela Arbeláez',
        phone: '+57 310 555 0199',
        role: 'admin',
      },
      {
        email: 'a.mendoza@equus-escuela.com',
        fullName: 'Alejandro Mendoza',
        phone: '+57 311 420 8891',
        role: 'instructor',
        linkInstructorEmail: 'a.mendoza@equus-escuela.com',
      },
      {
        email: 'c.valderrama@equus-escuela.com',
        fullName: 'Camila Valderrama',
        phone: '+57 315 701 3340',
        role: 'instructor',
        linkInstructorEmail: 'c.valderrama@equus-escuela.com',
      },
      {
        email: 'mf.rios@correo.com',
        fullName: 'María Fernanda Ríos',
        phone: '+57 310 223 4411',
        role: 'guardian',
        linkGuardianEmail: 'mf.rios@correo.com',
      },
      {
        email: 'sofia.gutierrez@correo.com',
        fullName: 'Sofía Gutiérrez León',
        phone: '+57 318 650 1920',
        role: 'student',
        linkStudentEmail: 'sofia.gutierrez@correo.com',
      },
    ];

    for (const spec of demoUsersSpec) {
      const normalized = spec.email.toLowerCase();
      let [prof] = await tx
        .select()
        .from(profiles)
        .where(eq(profiles.email, normalized))
        .limit(1);

      if (!prof) {
        const [insertedProf] = await tx
          .insert(profiles)
          .values({
            uid: `demo:${crypto.randomUUID()}`,
            email: normalized,
            fullName: spec.fullName,
            phone: spec.phone,
            avatarUrl: null,
          })
          .returning();
        prof = insertedProf;

        await tx
          .insert(notificationPreferences)
          .values({ profileId: prof.id })
          .onConflictDoNothing();
      }

      const [existingMem] = await tx
        .select({ id: schoolUsers.id })
        .from(schoolUsers)
        .where(and(eq(schoolUsers.schoolId, schoolId), eq(schoolUsers.profileId, prof.id)))
        .limit(1);

      if (!existingMem) {
        await tx.insert(schoolUsers).values({
          schoolId,
          profileId: prof.id,
          role: spec.role,
          status: 'active',
          invitedByProfileId: actorProfileId,
        });
        summary.usersCreated += 1;
      }

      if (spec.linkInstructorEmail) {
        const inst = instRows.find(
          (i) => (i.email || '').toLowerCase() === spec.linkInstructorEmail!.toLowerCase()
        );
        if (inst && !inst.profileId) {
          await tx
            .update(instructors)
            .set({ profileId: prof.id })
            .where(eq(instructors.id, inst.id));
        }
      }
      if (spec.linkGuardianEmail) {
        const g = guardianRows.find(
          (item) => (item.email || '').toLowerCase() === spec.linkGuardianEmail!.toLowerCase()
        );
        if (g && !g.profileId) {
          await tx
            .update(guardians)
            .set({ profileId: prof.id })
            .where(eq(guardians.id, g.id));
        }
      }
      if (spec.linkStudentEmail) {
        const st = studentByEmail.get(spec.linkStudentEmail.toLowerCase());
        if (st && !st.profileId) {
          await tx
            .update(students)
            .set({ profileId: prof.id })
            .where(eq(students.id, st.id));
        }
      }
    }

    // Add 1 pending invitation if no invitations exist
    const existingInv = await tx
      .select({ id: userInvitations.id })
      .from(userInvitations)
      .where(eq(userInvitations.schoolId, schoolId))
      .limit(1);

    if (existingInv.length === 0) {
      await tx.insert(userInvitations).values({
        schoolId,
        email: 'emilia.vargas@correo.com',
        fullName: 'Emilia Vargas Peña',
        role: 'student',
        linkedEntityType: stuEmilia ? 'student' : null,
        linkedEntityId: stuEmilia ? stuEmilia.id : null,
        status: 'pending',
        invitedByProfileId: actorProfileId,
      });
    }

    // 7. Packages, Payments, Lessons, Bookings, Attendance, Evaluations (only if empty)
    const existingPackages = await tx
      .select({ id: studentPackages.id })
      .from(studentPackages)
      .where(eq(studentPackages.schoolId, schoolId))
      .limit(1);

    const in25Days = new Date(today);
    in25Days.setDate(today.getDate() + 25);
    const in5Days = new Date(today);
    in5Days.setDate(today.getDate() + 5);

    let pkgRows: Array<typeof studentPackages.$inferSelect> = [];
    if (existingPackages.length === 0 && stuLucia && stuSofia && stuEmilia) {
      pkgRows = await tx
        .insert(studentPackages)
        .values([
          {
            schoolId,
            studentId: stuLucia.id,
            planId: schoolPlans[1]?.id || schoolPlans[0].id,
            totalSessions: 8,
            usedSessions: 3,
            remainingSessions: 5,
            purchasedAt: today.toISOString().slice(0, 10),
            expiresAt: in25Days.toISOString().slice(0, 10),
            status: 'active',
          },
          {
            schoolId,
            studentId: stuSofia.id,
            planId: schoolPlans[0].id,
            totalSessions: 4,
            usedSessions: 3,
            remainingSessions: 1,
            purchasedAt: today.toISOString().slice(0, 10),
            expiresAt: in5Days.toISOString().slice(0, 10),
            status: 'active',
          },
          {
            schoolId,
            studentId: stuEmilia.id,
            planId: schoolPlans[2]?.id || schoolPlans[0].id,
            totalSessions: 12,
            usedSessions: 4,
            remainingSessions: 8,
            purchasedAt: today.toISOString().slice(0, 10),
            expiresAt: in25Days.toISOString().slice(0, 10),
            status: 'active',
          },
        ])
        .returning();

      await tx.insert(packageTransactions).values(
        pkgRows.map((p) => ({
          schoolId,
          studentPackageId: p.id,
          transactionType: 'purchase',
          sessionsDelta: p.totalSessions,
          balanceAfter: p.totalSessions,
          reason: 'Activación inicial de paquete mensual',
          createdByProfileId: actorProfileId,
        }))
      );
    }

    const existingPayments = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.schoolId, schoolId))
      .limit(1);

    if (existingPayments.length === 0 && stuLucia && stuSofia && stuVal && stuEmilia && stuTomas) {
      const payRows = await tx
        .insert(payments)
        .values([
          {
            schoolId,
            studentId: stuLucia.id,
            studentPackageId: pkgRows[0]?.id || null,
            amountCents: 88000000,
            currency: 'COP',
            paymentDate: today.toISOString().slice(0, 10),
            paymentMethod: 'transfer',
            concept: 'Plan Mensual 8 Clases — Lucía Ospina',
            status: 'paid',
            referenceCode: 'TRF-90214',
            recordedByProfileId: actorProfileId,
          },
          {
            schoolId,
            studentId: stuSofia.id,
            studentPackageId: pkgRows[1]?.id || null,
            amountCents: 48000000,
            currency: 'COP',
            paymentDate: today.toISOString().slice(0, 10),
            paymentMethod: 'pse',
            concept: 'Plan Mensual 4 Clases — Sofía Gutiérrez',
            status: 'paid',
            referenceCode: 'PSE-44810',
            recordedByProfileId: actorProfileId,
          },
          {
            schoolId,
            studentId: stuEmilia.id,
            studentPackageId: pkgRows[2]?.id || null,
            amountCents: 124000000,
            currency: 'COP',
            paymentDate: today.toISOString().slice(0, 10),
            paymentMethod: 'card',
            concept: 'Plan Competitivo 12 Clases — Emilia Vargas',
            status: 'paid',
            referenceCode: 'CRD-88412',
            recordedByProfileId: actorProfileId,
          },
          {
            schoolId,
            studentId: stuTomas.id,
            amountCents: 48000000,
            currency: 'COP',
            paymentDate: today.toISOString().slice(0, 10),
            dueDate: in5Days.toISOString().slice(0, 10),
            paymentMethod: 'transfer',
            concept: 'Plan Mensual 4 Clases — Tomás Caicedo',
            status: 'pending',
            recordedByProfileId: actorProfileId,
          },
          {
            schoolId,
            studentId: stuVal.id,
            amountCents: 48000000,
            currency: 'COP',
            paymentDate: today.toISOString().slice(0, 10),
            dueDate: today.toISOString().slice(0, 10),
            paymentMethod: 'transfer',
            concept: 'Mensualidad Nivel Básico — Valentina Montoya',
            status: 'overdue',
            recordedByProfileId: actorProfileId,
          },
        ])
        .returning();

      summary.paymentsCreated = payRows.length;

      await tx.insert(paymentReceipts).values([
        {
          paymentId: payRows[0].id,
          receiptNumber: `REC-${today.getFullYear()}-${String(payRows[0].id).padStart(5, '0')}`,
          notes: payRows[0].concept,
        },
        {
          paymentId: payRows[1].id,
          receiptNumber: `REC-${today.getFullYear()}-${String(payRows[1].id).padStart(5, '0')}`,
          notes: payRows[1].concept,
        },
        {
          paymentId: payRows[2].id,
          receiptNumber: `REC-${today.getFullYear()}-${String(payRows[2].id).padStart(5, '0')}`,
          notes: payRows[2].concept,
        },
      ]);
    }

    const existingLessons = await tx
      .select({ id: lessons.id })
      .from(lessons)
      .where(eq(lessons.schoolId, schoolId))
      .limit(1);

    if (existingLessons.length === 0 && horseRows.length >= 4 && stuLucia && stuSofia && stuVal && stuMateo && stuTomas && stuEmilia) {
      const l1Start = new Date(today);
      l1Start.setHours(9, 0, 0, 0);
      const l2Start = new Date(today);
      l2Start.setHours(15, 0, 0, 0);

      const tomorrow = new Date(today);
      tomorrow.setDate(today.getDate() + 1);
      tomorrow.setHours(10, 0, 0, 0);

      const dayAfter = new Date(today);
      dayAfter.setDate(today.getDate() + 2);
      dayAfter.setHours(11, 0, 0, 0);

      const plus3Days = new Date(today);
      plus3Days.setDate(today.getDate() + 3);
      plus3Days.setHours(16, 0, 0, 0);

      const lessonRows = await tx
        .insert(lessons)
        .values([
          {
            schoolId,
            title: schoolLessonTypes[1]?.name || 'Doma clásica',
            lessonTypeId: schoolLessonTypes[1]?.id || schoolLessonTypes[0].id,
            instructorId: inst1.id,
            arenaId: schoolArenas[0].id,
            startAt: l1Start,
            endAt: new Date(l1Start.getTime() + 60 * 60_000),
            durationMin: 60,
            capacity: 2,
            requiredLevel: 'Intermedio',
            status: 'scheduled',
          },
          {
            schoolId,
            title: schoolLessonTypes[2]?.name || 'Salto formativo',
            lessonTypeId: schoolLessonTypes[2]?.id || schoolLessonTypes[0].id,
            instructorId: inst2.id,
            arenaId: schoolArenas[1]?.id || schoolArenas[0].id,
            startAt: l2Start,
            endAt: new Date(l2Start.getTime() + 60 * 60_000),
            durationMin: 60,
            capacity: 4,
            requiredLevel: 'Básico',
            status: 'scheduled',
          },
          {
            schoolId,
            title: schoolLessonTypes[0].name,
            lessonTypeId: schoolLessonTypes[0].id,
            instructorId: inst4.id,
            arenaId: schoolArenas[2]?.id || schoolArenas[0].id,
            startAt: tomorrow,
            endAt: new Date(tomorrow.getTime() + 45 * 60_000),
            durationMin: 45,
            capacity: 2,
            requiredLevel: 'Iniciación',
            status: 'scheduled',
          },
          {
            schoolId,
            title: schoolLessonTypes[3]?.name || 'Preparación competitiva',
            lessonTypeId: schoolLessonTypes[3]?.id || schoolLessonTypes[0].id,
            instructorId: inst3.id,
            arenaId: schoolArenas[1]?.id || schoolArenas[0].id,
            startAt: dayAfter,
            endAt: new Date(dayAfter.getTime() + 60 * 60_000),
            durationMin: 60,
            capacity: 2,
            requiredLevel: 'Avanzado',
            status: 'scheduled',
          },
          {
            schoolId,
            title: schoolLessonTypes[1]?.name || 'Doma clásica',
            lessonTypeId: schoolLessonTypes[1]?.id || schoolLessonTypes[0].id,
            instructorId: inst1.id,
            arenaId: schoolArenas[0].id,
            startAt: plus3Days,
            endAt: new Date(plus3Days.getTime() + 60 * 60_000),
            durationMin: 60,
            capacity: 2,
            requiredLevel: 'Intermedio',
            status: 'scheduled',
          },
        ])
        .returning();

      summary.lessonsCreated = lessonRows.length;

      const hSoberano = horseRows.find((h) => h.identificationCode === 'EQ-001') || horseRows[0];
      const hAlhambra = horseRows.find((h) => h.identificationCode === 'EQ-002') || horseRows[1];
      const hBruma = horseRows.find((h) => h.identificationCode === 'EQ-003') || horseRows[2];
      const hRelampago = horseRows.find((h) => h.identificationCode === 'EQ-005') || horseRows[0];

      const bookingRows = await tx
        .insert(bookings)
        .values([
          {
            schoolId,
            lessonId: lessonRows[0].id,
            studentId: stuLucia.id,
            horseId: hSoberano.id,
            studentPackageId: pkgRows[0]?.id || null,
            status: 'confirmed',
            bookedByProfileId: actorProfileId,
          },
          {
            schoolId,
            lessonId: lessonRows[1].id,
            studentId: stuSofia.id,
            horseId: hAlhambra.id,
            studentPackageId: pkgRows[1]?.id || null,
            status: 'confirmed',
            bookedByProfileId: actorProfileId,
          },
          {
            schoolId,
            lessonId: lessonRows[1].id,
            studentId: stuVal.id,
            horseId: hBruma.id,
            status: 'confirmed',
            bookedByProfileId: actorProfileId,
          },
          {
            schoolId,
            lessonId: lessonRows[2].id,
            studentId: stuMateo.id,
            horseId: hBruma.id,
            status: 'confirmed',
            bookedByProfileId: actorProfileId,
          },
          {
            schoolId,
            lessonId: lessonRows[2].id,
            studentId: stuSebas ? stuSebas.id : stuVal.id,
            horseId: hSoberano.id,
            status: 'confirmed',
            bookedByProfileId: actorProfileId,
          },
          {
            schoolId,
            lessonId: lessonRows[3].id,
            studentId: stuEmilia.id,
            horseId: hRelampago.id,
            studentPackageId: pkgRows[2]?.id || null,
            status: 'confirmed',
            bookedByProfileId: actorProfileId,
          },
          {
            schoolId,
            lessonId: lessonRows[4].id,
            studentId: stuTomas.id,
            horseId: hSoberano.id,
            status: 'confirmed',
            bookedByProfileId: actorProfileId,
          },
        ])
        .returning();

      await tx.insert(attendance).values([
        {
          schoolId,
          bookingId: bookingRows[0].id,
          lessonId: lessonRows[0].id,
          studentId: stuLucia.id,
          status: 'present',
          recordedByProfileId: actorProfileId,
          observations: 'Excelente contacto al trote sentado y círculos balanceados.',
        },
      ]);

      await tx.insert(horseActivity).values([
        {
          horseId: hSoberano.id,
          lessonId: lessonRows[0].id,
          activityDate: today.toISOString().slice(0, 10),
          durationMinutes: 60,
          notes: 'Trabajo de doma clásica.',
        },
      ]);
    }

    const existingEvals = await tx
      .select({ id: evaluations.id })
      .from(evaluations)
      .where(eq(evaluations.schoolId, schoolId))
      .limit(1);

    if (existingEvals.length === 0 && schoolTemplates[0] && stuLucia && stuSofia) {
      const criteria = await tx
        .select()
        .from(evaluationCriteria)
        .where(eq(evaluationCriteria.templateId, schoolTemplates[0].id));

      const evalPairs = [
        {
          studentId: stuLucia.id,
          instructorId: inst1.id,
          overallScore: '8.80',
          recommendedLevel: 'Intermedio',
          observations: 'Gran progreso en transiciones galope-trote y firmeza en riendas.',
          scores: [9, 9, 8, 9, 9],
        },
        {
          studentId: stuSofia.id,
          instructorId: inst2.id,
          overallScore: '9.20',
          recommendedLevel: 'Competitivo',
          observations: 'Excelente aproximación a obstáculos combinados y ritmo constante.',
          scores: [9, 9, 10, 9, 9],
        },
      ];

      for (const item of evalPairs) {
        const [ev] = await tx
          .insert(evaluations)
          .values({
            schoolId,
            studentId: item.studentId,
            instructorId: item.instructorId,
            templateId: schoolTemplates[0].id,
            evaluatedAt: today.toISOString().slice(0, 10),
            overallScore: item.overallScore,
            recommendedLevel: item.recommendedLevel,
            observations: item.observations,
          })
          .returning();

        summary.evaluationsCreated += 1;

        if (criteria.length > 0) {
          await tx.insert(evaluationResults).values(
            criteria.map((c, idx) => ({
              evaluationId: ev.id,
              criterionId: c.id,
              score: item.scores[idx % item.scores.length] ?? 8,
              comment: 'Desempeño sólido y consistente.',
            }))
          );
        }
      }
    }
  });

  return summary;
}

import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { ensureDefaultRolePermissions } from '../db/users.ts';
import {
  arenas,
  evaluationCriteria,
  evaluationTemplates,
  lessonTypes,
  plans,
  rolePermissions,
} from '../db/schema.ts';

export async function ensureCatalogDefaults(schoolId: number) {
  try {
    const existingPerms = await db
      .select({ id: rolePermissions.id })
      .from(rolePermissions)
      .where(eq(rolePermissions.schoolId, schoolId))
      .limit(1);

    if (existingPerms.length === 0) {
      await ensureDefaultRolePermissions(schoolId);
    }

    const existingArenas = await db
      .select()
      .from(arenas)
      .where(eq(arenas.schoolId, schoolId))
      .limit(1);

    if (existingArenas.length === 0) {
      await db.insert(arenas).values([
        {
          schoolId,
          name: 'Pista Principal Cubierta',
          surfaceType: 'Arena sílice + geotextil',
          dimensions: '60m × 25m',
          isCovered: true,
          capacityHorses: 8,
          status: 'active',
        },
        {
          schoolId,
          name: 'Pista de Salto Exterior',
          surfaceType: 'Arena drenante',
          dimensions: '75m × 45m',
          isCovered: false,
          capacityHorses: 10,
          status: 'active',
        },
        {
          schoolId,
          name: 'Picadero Redondo',
          surfaceType: 'Viruta y arena',
          dimensions: '18m diámetro',
          isCovered: true,
          capacityHorses: 2,
          status: 'active',
        },
      ]);
    }

    const existingTypes = await db
      .select()
      .from(lessonTypes)
      .where(eq(lessonTypes.schoolId, schoolId))
      .limit(1);

    if (existingTypes.length === 0) {
      await db.insert(lessonTypes).values([
        {
          schoolId,
          name: 'Iniciación Ecuestre',
          modality: 'individual',
          defaultDurationMin: 45,
          defaultCapacity: 1,
          colorHex: '#173C32',
          description: 'Primer contacto, equilibrio básico y seguridad en pista.',
        },
        {
          schoolId,
          name: 'Doma Clásica',
          modality: 'individual',
          defaultDurationMin: 60,
          defaultCapacity: 2,
          colorHex: '#102B25',
          description: 'Trabajo de asiento, impulsión, transiciones y figuras de picadero.',
        },
        {
          schoolId,
          name: 'Salto Formativo',
          modality: 'group',
          defaultDurationMin: 60,
          defaultCapacity: 4,
          colorHex: '#71877A',
          description: 'Cavaletti, líneas de galope y recorridos según nivel del binomio.',
        },
        {
          schoolId,
          name: 'Entrenamiento Competitivo',
          modality: 'group',
          defaultDurationMin: 75,
          defaultCapacity: 4,
          colorHex: '#B89A5A',
          description: 'Preparación técnica para concursos y pruebas oficiales.',
        },
      ]);
    }

    const existingPlans = await db
      .select()
      .from(plans)
      .where(eq(plans.schoolId, schoolId))
      .limit(1);

    if (existingPlans.length === 0) {
      await db.insert(plans).values([
        {
          schoolId,
          name: 'Plan Mensual 4 Clases',
          description: 'Una sesión semanal formativa (individual o grupal según nivel).',
          priceCents: 48000000,
          lessonCount: 4,
          validityDays: 35,
          modality: 'mixto',
          colorTheme: 'ivory',
          highlightLabel: 'Ideal para iniciar',
          conditions: 'Válido por 35 días desde la activación. Cancelación con 12h de aviso.',
        },
        {
          schoolId,
          name: 'Plan Mensual 8 Clases',
          description: 'Dos sesiones semanales para progreso continuo y técnica.',
          priceCents: 88000000,
          lessonCount: 8,
          validityDays: 35,
          modality: 'mixto',
          colorTheme: 'forest',
          highlightLabel: 'Más elegido',
          conditions: 'Válido por 35 días. Incluye evaluación mensual de progreso.',
        },
        {
          schoolId,
          name: 'Programa Competitivo 12 Sesiones',
          description: 'Entrenamiento intensivo de salto y adiestramiento.',
          priceCents: 126000000,
          lessonCount: 12,
          validityDays: 45,
          modality: 'grupal',
          colorTheme: 'gold',
          highlightLabel: 'Máximo ahorro',
          conditions: 'Requiere nivel Avanzado o Competitivo.',
        },
      ]);
    }

    const existingTemplates = await db
      .select()
      .from(evaluationTemplates)
      .where(eq(evaluationTemplates.schoolId, schoolId))
      .limit(1);

    if (existingTemplates.length === 0) {
      const insertedTpl = await db
        .insert(evaluationTemplates)
        .values({
          schoolId,
          name: 'Rúbrica Integral de Equitación EQUUS',
          level: 'General',
          description: 'Evaluación técnica estándar de 8 criterios fundamentales en equitación.',
          active: true,
        })
        .returning();

      const tpl = insertedTpl[0];
      await db.insert(evaluationCriteria).values([
        { templateId: tpl.id, name: 'Postura y asiento', category: 'Asiento', maxScore: 10, weight: '1.25', sortOrder: 1 },
        { templateId: tpl.id, name: 'Equilibrio en los tres aires', category: 'Equilibrio', maxScore: 10, weight: '1.25', sortOrder: 2 },
        { templateId: tpl.id, name: 'Manejo de riendas y contacto', category: 'Técnica', maxScore: 10, weight: '1.00', sortOrder: 3 },
        { templateId: tpl.id, name: 'Control e impulsión del caballo', category: 'Control', maxScore: 10, weight: '1.00', sortOrder: 4 },
        { templateId: tpl.id, name: 'Montaje correcto', category: 'Manejo', maxScore: 10, weight: '0.75', sortOrder: 5 },
        { templateId: tpl.id, name: 'Desmontaje seguro', category: 'Manejo', maxScore: 10, weight: '0.75', sortOrder: 6 },
        { templateId: tpl.id, name: 'Coordinación de ayudas', category: 'Técnica', maxScore: 10, weight: '1.00', sortOrder: 7 },
        { templateId: tpl.id, name: 'Seguridad y criterio en pista', category: 'Seguridad', maxScore: 10, weight: '1.50', sortOrder: 8 },
      ]);
    }
  } catch (error) {
    console.error('Error seeding catalog defaults:', error);
  }
}

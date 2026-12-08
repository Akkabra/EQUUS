import { relations } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. SCHOOLS (Single-installation primary school, designed for future extensibility)
export const schools = pgTable('schools', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  legalName: text('legal_name'),
  taxId: text('tax_id'),
  email: text('email'),
  phone: text('phone'),
  address: text('address'),
  city: text('city'),
  country: text('country').default('Colombia'),
  logoUrl: text('logo_url'),
  website: text('website'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. PROFILES (Linked to Firebase Auth UID)
export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    fullName: text('full_name').notNull(),
    phone: text('phone'),
    avatarUrl: text('avatar_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('profiles_email_idx').on(table.email)]
);

// 3. SCHOOL_USERS (RBAC roles: owner | admin | instructor | student | guardian)
export const schoolUsers = pgTable(
  'school_users',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('student'),
    status: text('status').notNull().default('active'),
    invitedByProfileId: integer('invited_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('school_users_school_profile_idx').on(table.schoolId, table.profileId),
    index('school_users_role_idx').on(table.role),
  ]
);

// 4. ROLE_PERMISSIONS
export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull(),
    module: text('module').notNull(),
    canRead: boolean('can_read').default(true).notNull(),
    canCreate: boolean('can_create').default(false).notNull(),
    canUpdate: boolean('can_update').default(false).notNull(),
    canDelete: boolean('can_delete').default(false).notNull(),
    canExport: boolean('can_export').default(false).notNull(),
  },
  (table) => [
    uniqueIndex('role_permissions_unique_idx').on(table.schoolId, table.role, table.module),
  ]
);

export interface DirectPaymentConfig {
  nequiNumber?: string | null;
  bancolombiaAccount?: string | null;
  bancolombiaAccountType?: string | null;
  brebKey?: string | null;
  accountHolderName?: string | null;
  accountHolderDocument?: string | null;
  qrImageUrl?: string | null;
  instructions?: string | null;
}

// 5. SCHOOL_SETTINGS
export const schoolSettings = pgTable('school_settings', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  timezone: text('timezone').default('America/Bogota').notNull(),
  currency: text('currency').default('COP').notNull(),
  defaultLessonDurationMin: integer('default_lesson_duration_min').default(60).notNull(),
  cancellationHoursNotice: integer('cancellation_hours_notice').default(12).notNull(),
  allowWaitlist: boolean('allow_waitlist').default(true).notNull(),
  cancellationPolicyText: text('cancellation_policy_text'),
  operatingHoursJson: jsonb('operating_hours_json').$type<Record<string, { open: string; close: string; closed: boolean }>>(),
  paymentMethodsJson: jsonb('payment_methods_json').$type<string[]>(),
  directPaymentConfigJson: jsonb('direct_payment_config_json').$type<DirectPaymentConfig>(),
  equestrianLevelsJson: jsonb('equestrian_levels_json').$type<string[]>(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 6. INSTRUCTORS (Defined before students so students can reference primaryInstructorId)
export const instructors = pgTable(
  'instructors',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    email: text('email'),
    phone: text('phone'),
    photoUrl: text('photo_url'),
    bio: text('bio'),
    yearsExperience: integer('years_experience').default(1).notNull(),
    specialties: text('specialties'),
    status: text('status').default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('instructors_school_idx').on(table.schoolId)]
);

// 7. INSTRUCTOR_AVAILABILITY
export const instructorAvailability = pgTable('instructor_availability', {
  id: serial('id').primaryKey(),
  instructorId: integer('instructor_id')
    .references(() => instructors.id, { onDelete: 'cascade' })
    .notNull(),
  dayOfWeek: integer('day_of_week').notNull(), // 0 = Domingo ... 6 = Sábado
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  isAvailable: boolean('is_available').default(true).notNull(),
});

// 8. INSTRUCTOR_CERTIFICATIONS
export const instructorCertifications = pgTable('instructor_certifications', {
  id: serial('id').primaryKey(),
  instructorId: integer('instructor_id')
    .references(() => instructors.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  issuer: text('issuer').notNull(),
  issuedDate: date('issued_date'),
  expiresDate: date('expires_date'),
  credentialCode: text('credential_code'),
});

// 9. STUDENTS
export const students = pgTable(
  'students',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    documentId: text('document_id'),
    birthDate: date('birth_date'),
    email: text('email'),
    phone: text('phone'),
    photoUrl: text('photo_url'),
    level: text('level').default('Iniciación').notNull(),
    status: text('status').default('active').notNull(),
    isMinor: boolean('is_minor').default(false).notNull(),
    emergencyContactName: text('emergency_contact_name'),
    emergencyContactPhone: text('emergency_contact_phone'),
    primaryInstructorId: integer('primary_instructor_id').references(() => instructors.id, {
      onDelete: 'set null',
    }),
    medicalNotes: text('medical_notes'),
    enrolledAt: date('enrolled_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('students_school_idx').on(table.schoolId),
    index('students_status_idx').on(table.status),
  ]
);

// 10. GUARDIANS
export const guardians = pgTable(
  'guardians',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    documentId: text('document_id'),
    email: text('email'),
    phone: text('phone').notNull(),
    address: text('address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('guardians_school_idx').on(table.schoolId)]
);

// 11. STUDENT_GUARDIANS (M:N relationship)
export const studentGuardians = pgTable(
  'student_guardians',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    guardianId: integer('guardian_id')
      .references(() => guardians.id, { onDelete: 'cascade' })
      .notNull(),
    relationship: text('relationship').default('Acudiente').notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
    canPickUp: boolean('can_pick_up').default(true).notNull(),
    canManageBilling: boolean('can_manage_billing').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('student_guardians_unique_idx').on(table.studentId, table.guardianId),
  ]
);

// 12. STUDENT_DOCUMENTS
export const studentDocuments = pgTable('student_documents', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  docType: text('doc_type').default('Documento').notNull(),
  fileUrl: text('file_url').notNull(),
  uploadedByProfileId: integer('uploaded_by_profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 13. STUDENT_NOTES
export const studentNotes = pgTable('student_notes', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  authorProfileId: integer('author_profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  note: text('note').notNull(),
  isConfidential: boolean('is_confidential').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 14. HORSES
export const horses = pgTable(
  'horses',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    photoUrl: text('photo_url'),
    breed: text('breed').notNull(),
    sex: text('sex').notNull(), // Yegua | Caballo | Potro
    birthDate: date('birth_date'),
    identificationCode: text('identification_code').notNull(),
    microchip: text('microchip'),
    coatColor: text('coat_color'),
    status: text('status').default('available').notNull(), // available | resting | medical_leave | retired
    maxDailyHours: numeric('max_daily_hours', { precision: 4, scale: 1 }).default('3.0').notNull(),
    observations: text('observations'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('horses_school_idx').on(table.schoolId),
    index('horses_status_idx').on(table.status),
  ]
);

// 15. HORSE_DOCUMENTS
export const horseDocuments = pgTable('horse_documents', {
  id: serial('id').primaryKey(),
  horseId: integer('horse_id')
    .references(() => horses.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  docType: text('doc_type').default('Registro').notNull(),
  fileUrl: text('file_url').notNull(),
  uploadedByProfileId: integer('uploaded_by_profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 16. HORSE_HEALTH_RECORDS (Administrative records only: vaccinations, deworming, etc.)
export const horseHealthRecords = pgTable(
  'horse_health_records',
  {
    id: serial('id').primaryKey(),
    horseId: integer('horse_id')
      .references(() => horses.id, { onDelete: 'cascade' })
      .notNull(),
    recordType: text('record_type').notNull(), // vaccination | deworming | treatment | consultation | farrier
    title: text('title').notNull(),
    recordDate: date('record_date').notNull(),
    nextDueDate: date('next_due_date'),
    providerName: text('provider_name'),
    notes: text('notes'),
    documentUrl: text('document_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('horse_health_horse_idx').on(table.horseId)]
);

// 17. HORSE_RESTRICTIONS
export const horseRestrictions = pgTable('horse_restrictions', {
  id: serial('id').primaryKey(),
  horseId: integer('horse_id')
    .references(() => horses.id, { onDelete: 'cascade' })
    .notNull(),
  restrictionType: text('restriction_type').notNull(),
  description: text('description').notNull(),
  maxRiderWeightKg: integer('max_rider_weight_kg'),
  minRiderLevel: text('min_rider_level'),
  active: boolean('active').default(true).notNull(),
  startDate: date('start_date'),
  endDate: date('end_date'),
});

// 18. ARENAS
export const arenas = pgTable('arenas', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  surfaceType: text('surface_type').default('Arena sílice').notNull(),
  dimensions: text('dimensions'),
  isCovered: boolean('is_covered').default(false).notNull(),
  capacityHorses: integer('capacity_horses').default(6).notNull(),
  status: text('status').default('active').notNull(),
});

// 19. LESSON_TYPES
export const lessonTypes = pgTable('lesson_types', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  modality: text('modality').default('individual').notNull(), // individual | group
  defaultDurationMin: integer('default_duration_min').default(60).notNull(),
  defaultCapacity: integer('default_capacity').default(1).notNull(),
  colorHex: text('color_hex').default('#173C32').notNull(),
  description: text('description'),
  active: boolean('active').default(true).notNull(),
});

// 20. LESSONS
export const lessons = pgTable(
  'lessons',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    lessonTypeId: integer('lesson_type_id')
      .references(() => lessonTypes.id, { onDelete: 'restrict' })
      .notNull(),
    instructorId: integer('instructor_id')
      .references(() => instructors.id, { onDelete: 'restrict' })
      .notNull(),
    arenaId: integer('arena_id')
      .references(() => arenas.id, { onDelete: 'restrict' })
      .notNull(),
    startAt: timestamp('start_at').notNull(),
    endAt: timestamp('end_at').notNull(),
    durationMin: integer('duration_min').notNull(),
    capacity: integer('capacity').default(1).notNull(),
    requiredLevel: text('required_level').default('Todos').notNull(),
    status: text('status').default('scheduled').notNull(), // scheduled | in_progress | completed | cancelled
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('lessons_school_start_idx').on(table.schoolId, table.startAt),
    index('lessons_instructor_idx').on(table.instructorId, table.startAt),
    index('lessons_arena_idx').on(table.arenaId, table.startAt),
  ]
);

// 21. HORSE_ACTIVITY
export const horseActivity = pgTable('horse_activity', {
  id: serial('id').primaryKey(),
  horseId: integer('horse_id')
    .references(() => horses.id, { onDelete: 'cascade' })
    .notNull(),
  lessonId: integer('lesson_id').references(() => lessons.id, { onDelete: 'set null' }),
  activityDate: date('activity_date').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 22. PLANS
export const plans = pgTable('plans', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description'),
  priceCents: integer('price_cents').notNull(),
  lessonCount: integer('lesson_count').notNull(),
  validityDays: integer('validity_days').default(30).notNull(),
  modality: text('modality').default('mixto').notNull(),
  conditions: text('conditions'),
  colorTheme: text('color_theme'), // ivory | forest | gold | terracotta
  highlightLabel: text('highlight_label'),
  active: boolean('active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 23. STUDENT_PACKAGES
export const studentPackages = pgTable(
  'student_packages',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    planId: integer('plan_id')
      .references(() => plans.id, { onDelete: 'restrict' })
      .notNull(),
    totalSessions: integer('total_sessions').notNull(),
    usedSessions: integer('used_sessions').default(0).notNull(),
    remainingSessions: integer('remaining_sessions').notNull(),
    purchasedAt: date('purchased_at').defaultNow().notNull(),
    expiresAt: date('expires_at').notNull(),
    status: text('status').default('active').notNull(), // active | exhausted | expired | cancelled
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('student_packages_student_idx').on(table.studentId, table.status)]
);

// 24. BOOKINGS
export const bookings = pgTable(
  'bookings',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    lessonId: integer('lesson_id')
      .references(() => lessons.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    horseId: integer('horse_id').references(() => horses.id, { onDelete: 'set null' }),
    studentPackageId: integer('student_package_id').references(() => studentPackages.id, {
      onDelete: 'set null',
    }),
    status: text('status').default('confirmed').notNull(), // confirmed | waitlist | cancelled
    bookedByProfileId: integer('booked_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    idempotencyKey: text('idempotency_key').unique(),
    cancelledAt: timestamp('cancelled_at'),
    cancellationReason: text('cancellation_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('bookings_lesson_idx').on(table.lessonId, table.status),
    index('bookings_student_idx').on(table.studentId),
    index('bookings_horse_idx').on(table.horseId),
  ]
);

// 25. PACKAGE_TRANSACTIONS (Immutable ledger preventing duplicate consumptions)
export const packageTransactions = pgTable(
  'package_transactions',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentPackageId: integer('student_package_id')
      .references(() => studentPackages.id, { onDelete: 'cascade' })
      .notNull(),
    bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    transactionType: text('transaction_type').notNull(), // purchase | consumption | refund | adjustment
    sessionsDelta: integer('sessions_delta').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    reason: text('reason').notNull(),
    createdByProfileId: integer('created_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    idempotencyKey: text('idempotency_key').unique(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('pkg_tx_package_idx').on(table.studentPackageId)]
);

// 26. ATTENDANCE
export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    bookingId: integer('booking_id')
      .references(() => bookings.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    lessonId: integer('lesson_id')
      .references(() => lessons.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull(), // present | absent | excused | late
    recordedByProfileId: integer('recorded_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    recordedAt: timestamp('recorded_at').defaultNow().notNull(),
    observations: text('observations'),
  },
  (table) => [index('attendance_student_idx').on(table.studentId)]
);

// 27. LESSON_NOTES
export const lessonNotes = pgTable('lesson_notes', {
  id: serial('id').primaryKey(),
  lessonId: integer('lesson_id')
    .references(() => lessons.id, { onDelete: 'cascade' })
    .notNull(),
  authorProfileId: integer('author_profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  summary: text('summary').notNull(),
  horseNotes: text('horse_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 28. PAYMENTS
export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    studentPackageId: integer('student_package_id').references(() => studentPackages.id, {
      onDelete: 'set null',
    }),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').default('COP').notNull(),
    paymentDate: date('payment_date').defaultNow().notNull(),
    dueDate: date('due_date'),
    paymentMethod: text('payment_method').notNull(), // transfer | card | cash | pse | other
    concept: text('concept').notNull(),
    status: text('status').default('paid').notNull(), // paid | pending | overdue | void
    referenceCode: text('reference_code'),
    proofUrl: text('proof_url'),
    proofNotes: text('proof_notes'),
    idempotencyKey: text('idempotency_key').unique(),
    recordedByProfileId: integer('recorded_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('payments_student_idx').on(table.studentId),
    index('payments_status_idx').on(table.status),
  ]
);

// 29. PAYMENT_RECEIPTS
export const paymentReceipts = pgTable('payment_receipts', {
  id: serial('id').primaryKey(),
  paymentId: integer('payment_id')
    .references(() => payments.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  receiptNumber: text('receipt_number').notNull().unique(),
  issuedAt: timestamp('issued_at').defaultNow().notNull(),
  notes: text('notes'),
});

// 30. EVALUATION_TEMPLATES
export const evaluationTemplates = pgTable('evaluation_templates', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  level: text('level').notNull(),
  description: text('description'),
  active: boolean('active').default(true).notNull(),
});

// 31. EVALUATION_CRITERIA
export const evaluationCriteria = pgTable('evaluation_criteria', {
  id: serial('id').primaryKey(),
  templateId: integer('template_id')
    .references(() => evaluationTemplates.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').default('Técnica').notNull(),
  maxScore: integer('max_score').default(10).notNull(),
  weight: numeric('weight', { precision: 4, scale: 2 }).default('1.00').notNull(),
  sortOrder: integer('sort_order').default(1).notNull(),
});

// 32. EVALUATIONS
export const evaluations = pgTable(
  'evaluations',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    instructorId: integer('instructor_id')
      .references(() => instructors.id, { onDelete: 'restrict' })
      .notNull(),
    templateId: integer('template_id')
      .references(() => evaluationTemplates.id, { onDelete: 'restrict' })
      .notNull(),
    lessonId: integer('lesson_id').references(() => lessons.id, { onDelete: 'set null' }),
    evaluatedAt: date('evaluated_at').defaultNow().notNull(),
    overallScore: numeric('overall_score', { precision: 4, scale: 2 }).notNull(),
    recommendedLevel: text('recommended_level'),
    observations: text('observations'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('evaluations_student_idx').on(table.studentId)]
);

// 33. EVALUATION_RESULTS
export const evaluationResults = pgTable('evaluation_results', {
  id: serial('id').primaryKey(),
  evaluationId: integer('evaluation_id')
    .references(() => evaluations.id, { onDelete: 'cascade' })
    .notNull(),
  criterionId: integer('criterion_id')
    .references(() => evaluationCriteria.id, { onDelete: 'cascade' })
    .notNull(),
  score: integer('score').notNull(),
  comment: text('comment'),
});

// 34. STUDENT_LEVEL_HISTORY
export const studentLevelHistory = pgTable('student_level_history', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  previousLevel: text('previous_level').notNull(),
  newLevel: text('new_level').notNull(),
  changedByProfileId: integer('changed_by_profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  reason: text('reason'),
  changedAt: timestamp('changed_at').defaultNow().notNull(),
});

// 35. NOTIFICATIONS
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    recipientProfileId: integer('recipient_profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    category: text('category').default('general').notNull(),
    isRead: boolean('is_read').default(false).notNull(),
    actionUrl: text('action_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_recipient_idx').on(table.recipientProfileId, table.isRead)]
);

// 36. NOTIFICATION_PREFERENCES
export const notificationPreferences = pgTable('notification_preferences', {
  id: serial('id').primaryKey(),
  profileId: integer('profile_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  emailEnabled: boolean('email_enabled').default(true).notNull(),
  inAppEnabled: boolean('in_app_enabled').default(true).notNull(),
  pushEnabled: boolean('push_enabled').default(true).notNull(),
  lessonReminders: boolean('lesson_reminders').default(true).notNull(),
  paymentAlerts: boolean('payment_alerts').default(true).notNull(),
  healthAlerts: boolean('health_alerts').default(true).notNull(),
});

// 37. AUDIT_LOGS
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    actorProfileId: integer('actor_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    actorEmail: text('actor_email'),
    actorRole: text('actor_role'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    detailsJson: jsonb('details_json').$type<Record<string, unknown>>(),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_school_created_idx').on(table.schoolId, table.createdAt)]
);

// 38. SUBSCRIPTIONS (Annual commercial license per independent installation)
export const subscriptions = pgTable('subscriptions', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  planName: text('plan_name').default('Licencia Anual EQUUS').notNull(),
  annualFeeCents: integer('annual_fee_cents').default(0).notNull(),
  startsAt: date('starts_at').notNull(),
  endsAt: date('ends_at').notNull(),
  status: text('status').default('active').notNull(), // active | grace | expired
  licenseKey: text('license_key').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 39. APP_VERSIONS
export const appVersions = pgTable('app_versions', {
  id: serial('id').primaryKey(),
  version: text('version').notNull().unique(),
  releasedAt: timestamp('released_at').defaultNow().notNull(),
  notes: text('notes'),
});

// 40. USER_INVITATIONS (Pre-authorized email invitations with optional entity linking)
export const userInvitations = pgTable(
  'user_invitations',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    email: text('email').notNull(),
    fullName: text('full_name'),
    role: text('role').notNull().default('student'),
    linkedEntityType: text('linked_entity_type'),
    linkedEntityId: integer('linked_entity_id'),
    status: text('status').notNull().default('pending'), // pending | accepted | revoked
    invitedByProfileId: integer('invited_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    acceptedProfileId: integer('accepted_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    acceptedAt: timestamp('accepted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('user_invitations_school_email_idx').on(table.schoolId, table.email)]
);

// 41. PUSH_TOKENS (Firebase Cloud Messaging device tokens per profile)
export const pushTokens = pgTable(
  'push_tokens',
  {
    id: serial('id').primaryKey(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    token: text('token').notNull().unique(),
    platform: text('platform').default('web').notNull(),
    userAgent: text('user_agent'),
    active: boolean('active').default(true).notNull(),
    lastUsedAt: timestamp('last_used_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('push_tokens_profile_active_idx').on(table.profileId, table.active),
    index('push_tokens_school_idx').on(table.schoolId),
  ]
);

// 42. ATTENDANCE_QR_SESSIONS (Unique rotating QR tokens for student mobile check-in)
export const attendanceQrSessions = pgTable(
  'attendance_qr_sessions',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    lessonId: integer('lesson_id').references(() => lessons.id, { onDelete: 'cascade' }),
    createdByProfileId: integer('created_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    token: text('token').notNull().unique(),
    sessionDate: date('session_date').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    active: boolean('active').default(true).notNull(),
    scansCount: integer('scans_count').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('attendance_qr_school_active_idx').on(table.schoolId, table.active, table.expiresAt),
  ]
);

// RELATIONS
export const schoolsRelations = relations(schools, ({ one, many }) => ({
  settings: one(schoolSettings, {
    fields: [schools.id],
    references: [schoolSettings.schoolId],
  }),
  users: many(schoolUsers),
  students: many(students),
  horses: many(horses),
  instructors: many(instructors),
}));

export const profilesRelations = relations(profiles, ({ many }) => ({
  memberships: many(schoolUsers),
  notifications: many(notifications),
}));

export const studentsRelations = relations(students, ({ one, many }) => ({
  primaryInstructor: one(instructors, {
    fields: [students.primaryInstructorId],
    references: [instructors.id],
  }),
  guardianLinks: many(studentGuardians),
  documents: many(studentDocuments),
  notes: many(studentNotes),
  packages: many(studentPackages),
  payments: many(payments),
  evaluations: many(evaluations),
}));

export const guardiansRelations = relations(guardians, ({ many }) => ({
  studentLinks: many(studentGuardians),
}));

export const studentGuardiansRelations = relations(studentGuardians, ({ one }) => ({
  student: one(students, {
    fields: [studentGuardians.studentId],
    references: [students.id],
  }),
  guardian: one(guardians, {
    fields: [studentGuardians.guardianId],
    references: [guardians.id],
  }),
}));

export const horsesRelations = relations(horses, ({ many }) => ({
  documents: many(horseDocuments),
  healthRecords: many(horseHealthRecords),
  restrictions: many(horseRestrictions),
  activities: many(horseActivity),
}));

export const instructorsRelations = relations(instructors, ({ many }) => ({
  availability: many(instructorAvailability),
  certifications: many(instructorCertifications),
  lessons: many(lessons),
}));

export const lessonsRelations = relations(lessons, ({ one, many }) => ({
  lessonType: one(lessonTypes, {
    fields: [lessons.lessonTypeId],
    references: [lessonTypes.id],
  }),
  instructor: one(instructors, {
    fields: [lessons.instructorId],
    references: [instructors.id],
  }),
  arena: one(arenas, {
    fields: [lessons.arenaId],
    references: [arenas.id],
  }),
  bookings: many(bookings),
}));

export const bookingsRelations = relations(bookings, ({ one }) => ({
  lesson: one(lessons, {
    fields: [bookings.lessonId],
    references: [lessons.id],
  }),
  student: one(students, {
    fields: [bookings.studentId],
    references: [students.id],
  }),
  horse: one(horses, {
    fields: [bookings.horseId],
    references: [horses.id],
  }),
  studentPackage: one(studentPackages, {
    fields: [bookings.studentPackageId],
    references: [studentPackages.id],
  }),
  attendanceRecord: one(attendance, {
    fields: [bookings.id],
    references: [attendance.bookingId],
  }),
}));

export const evaluationsRelations = relations(evaluations, ({ one, many }) => ({
  student: one(students, {
    fields: [evaluations.studentId],
    references: [students.id],
  }),
  instructor: one(instructors, {
    fields: [evaluations.instructorId],
    references: [instructors.id],
  }),
  template: one(evaluationTemplates, {
    fields: [evaluations.templateId],
    references: [evaluationTemplates.id],
  }),
  results: many(evaluationResults),
}));

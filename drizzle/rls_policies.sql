-- EQUUS — Políticas Row Level Security (PostgreSQL RLS)
-- Arquitectura: Instalación independiente por escuela con aislamiento estricto por rol y vínculo familiar.
-- El backend Express establece variables de sesión por transacción:
--   SET LOCAL app.current_profile_id = '...';
--   SET LOCAL app.current_role = '...';
--   SET LOCAL app.current_school_id = '...';

ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE horses ENABLE ROW LEVEL SECURITY;
ALTER TABLE horse_health_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE package_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Política para Propietario y Administrador dentro de su escuela
CREATE POLICY equus_staff_students_policy ON students
  USING (
    school_id = NULLIF(current_setting('app.current_school_id', true), '')::int
    AND (
      current_setting('app.current_role', true) IN ('owner', 'admin', 'instructor')
      OR profile_id = NULLIF(current_setting('app.current_profile_id', true), '')::int
      OR EXISTS (
        SELECT 1
        FROM student_guardians sg
        JOIN guardians g ON g.id = sg.guardian_id
        WHERE sg.student_id = students.id
          AND g.profile_id = NULLIF(current_setting('app.current_profile_id', true), '')::int
      )
    )
  );

-- Protección estricta de notas confidenciales de menores
CREATE POLICY equus_student_notes_policy ON student_notes
  USING (
    current_setting('app.current_role', true) IN ('owner', 'admin')
    OR (
      NOT is_confidential
      AND current_setting('app.current_role', true) = 'instructor'
    )
  );

-- Política de pagos: Propietario/Admin o Estudiante propio o Acudiente autorizado con can_manage_billing
CREATE POLICY equus_payments_policy ON payments
  USING (
    school_id = NULLIF(current_setting('app.current_school_id', true), '')::int
    AND (
      current_setting('app.current_role', true) IN ('owner', 'admin')
      OR EXISTS (
        SELECT 1 FROM students s
        WHERE s.id = payments.student_id
          AND s.profile_id = NULLIF(current_setting('app.current_profile_id', true), '')::int
      )
      OR EXISTS (
        SELECT 1 FROM student_guardians sg
        JOIN guardians g ON g.id = sg.guardian_id
        WHERE sg.student_id = payments.student_id
          AND sg.can_manage_billing = true
          AND g.profile_id = NULLIF(current_setting('app.current_profile_id', true), '')::int
      )
    )
  );

-- Auditoría inmutable: solo lectura para Propietario y Administrador
CREATE POLICY equus_audit_logs_read_policy ON audit_logs
  FOR SELECT
  USING (
    school_id = NULLIF(current_setting('app.current_school_id', true), '')::int
    AND current_setting('app.current_role', true) IN ('owner', 'admin')
  );

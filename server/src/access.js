import { get } from './db.js';
import { HttpError, parseId } from './errors.js';

export const isCourseTeacher = (courseId, userId) =>
  Boolean(get('SELECT 1 FROM course_teachers WHERE course_id = ? AND teacher_id = ?', courseId, userId));

/** Dersi yükler; kullanıcının dersin hocası mı yoksa kayıtlı öğrencisi mi olduğunu kontrol eder. */
export function loadCourse(courseId, user) {
  const course = get('SELECT * FROM courses WHERE id = ?', parseId(courseId));
  if (!course) throw new HttpError(404, 'Ders bulunamadı');
  if (user.role === 'admin' || (user.role === 'teacher' && isCourseTeacher(course.id, user.id))) {
    return { course, isTeacher: true };
  }
  if (user.role === 'student' && get('SELECT 1 FROM enrollments WHERE course_id = ? AND student_id = ?', course.id, user.id)) {
    return { course, isTeacher: false };
  }
  throw new HttpError(403, 'Bu derse erişiminiz yok');
}

export function loadCourseAsTeacher(courseId, user) {
  const { course, isTeacher } = loadCourse(courseId, user);
  if (!isTeacher) throw new HttpError(403, 'Bu işlem yalnızca dersin öğretim elemanına açıktır');
  return course;
}

/**
 * Yoklama oturumu (alias a) bu öğrenciyi ilgilendiriyor mu?
 * Tüm ders için açılmış oturumlar herkese; grup oturumları yalnızca o grubun öğrencilerine sayılır.
 * Öğrenci grup değiştirmiş olsa bile katıldığı oturumlar sayılmaya devam eder.
 */
export const sessionAppliesSql = (a, studentExpr) => `(${a}.group_id IS NULL
  OR ${a}.group_id = (SELECT eg.group_id FROM enrollments eg WHERE eg.course_id = ${a}.course_id AND eg.student_id = ${studentExpr})
  OR EXISTS (SELECT 1 FROM attendance_records rg WHERE rg.session_id = ${a}.id AND rg.student_id = ${studentExpr}))`;

/** Oturumun hedef kitlesindeki kayıtlı öğrenci sayısı */
export const sessionEnrolledSql = (a) =>
  `(SELECT COUNT(*) FROM enrollments ec WHERE ec.course_id = ${a}.course_id AND (${a}.group_id IS NULL OR ec.group_id = ${a}.group_id))`;

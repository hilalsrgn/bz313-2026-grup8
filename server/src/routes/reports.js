import { Router } from 'express';
import { all, get } from '../db.js';
import { loadCourseAsTeacher, sessionAppliesSql } from '../access.js';
import { csvCell } from '../csv.js';
import { SESSION_MAX_HOURS } from '../config.js';
import { attendanceWorkbook, sendXlsx } from '../excel.js';

const r = Router();

// Kapanmış oturum: hoca kapattı ya da süre sınırı geçti
const CLOSED = `(a.ended_at IS NOT NULL OR a.started_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-${SESSION_MAX_HOURS} hours'))`;

export function buildReport(course) {
  const totalTasks = get('SELECT COUNT(*) AS n FROM tasks WHERE course_id = ?', course.id).n;
  const closedSessions = get(`SELECT COUNT(*) AS n FROM attendance_sessions a WHERE a.course_id = ? AND ${CLOSED}`, course.id).n;
  const students = all(
    `SELECT u.id, u.name, u.student_no, u.email, u.class_year, e.group_id, g.name AS group_name,
      (SELECT COUNT(*) FROM attendance_sessions a WHERE a.course_id = e.course_id AND ${CLOSED}
         AND ${sessionAppliesSql('a', 'u.id')}) AS total_sessions,
      (SELECT COUNT(DISTINCT s.task_id) FROM submissions s JOIN tasks t ON t.id = s.task_id
         WHERE t.course_id = e.course_id AND s.student_id = u.id AND s.status = 'approved') AS approved_tasks,
      (SELECT COUNT(*) FROM submissions s JOIN tasks t ON t.id = s.task_id
         WHERE t.course_id = e.course_id AND s.student_id = u.id AND s.status = 'rejected') AS rejected_submissions,
      (SELECT COUNT(*) FROM submissions s JOIN tasks t ON t.id = s.task_id
         WHERE t.course_id = e.course_id AND s.student_id = u.id AND s.status = 'pending') AS pending_submissions,
      (SELECT COUNT(*) FROM attendance_records r JOIN attendance_sessions a ON a.id = r.session_id
         WHERE a.course_id = e.course_id AND r.student_id = u.id AND ${CLOSED}) AS attended
     FROM enrollments e JOIN users u ON u.id = e.student_id LEFT JOIN course_groups g ON g.id = e.group_id
     WHERE e.course_id = ? ORDER BY u.name`,
    course.id,
  ).map((s) => ({ ...s, absences: s.total_sessions - s.attended }));
  return { course: { id: course.id, name: course.name, code: course.code, term: course.term, absence_limit: course.absence_limit }, totalTasks, closedSessions, students };
}

r.get('/courses/:id/report', (req, res) => {
  res.json(buildReport(loadCourseAsTeacher(req.params.id, req.user)));
});

// Excel'de doğrudan açılan CSV (Türkçe Excel için ';' ayraç + UTF-8 BOM)
r.get('/courses/:id/report.csv', (req, res) => {
  const rep = buildReport(loadCourseAsTeacher(req.params.id, req.user));
  const header = ['Öğrenci No', 'Ad Soyad', 'E-posta', 'Grup', 'Onaylanan Görev', 'Toplam Görev', 'Reddedilen Teslim', 'Bekleyen Teslim', 'Katıldığı Yoklama', 'Toplam Yoklama', 'Devamsızlık'];
  const rows = rep.students.map((s) => [s.student_no, s.name, s.email, s.group_name ?? '', s.approved_tasks, rep.totalTasks, s.rejected_submissions, s.pending_submissions, s.attended, s.total_sessions, s.absences]);
  const csv = '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n');
  const fname = `${(rep.course.code || rep.course.name).replace(/[^\p{L}\p{N}_-]+/gu, '_')}_rapor.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="rapor.csv"; filename*=UTF-8''${encodeURIComponent(fname)}`);
  res.send(csv);
});

// Tarihli yoklama çizelgesi (.xlsx): hafta / tarih / saat / kaçıncı yoklama sütunları + kayıt listesi + özet
r.get('/courses/:id/attendance.xlsx', async (req, res) => {
  const course = loadCourseAsTeacher(req.params.id, req.user);
  const sessions = all(
    `SELECT a.id, a.started_at, a.lesson_no, a.group_id, g.name AS group_name, t.name AS teacher_name
     FROM attendance_sessions a JOIN users t ON t.id = a.teacher_id LEFT JOIN course_groups g ON g.id = a.group_id
     WHERE a.course_id = ? AND ${CLOSED} ORDER BY a.started_at, a.id`,
    course.id,
  );
  const records = all(
    `SELECT r.session_id, r.student_id, r.method, r.created_at FROM attendance_records r
     JOIN attendance_sessions a ON a.id = r.session_id WHERE a.course_id = ?`,
    course.id,
  );
  const buf = await attendanceWorkbook(course, sessions, records, buildReport(course));
  sendXlsx(res, `${(course.code || course.name).replace(/[^\p{L}\p{N}_-]+/gu, '_')}_yoklama.xlsx`, buf);
});

export default r;

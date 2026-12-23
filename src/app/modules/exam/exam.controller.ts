/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { ExamService } from './exam.service';
import { Exam } from './exam.model';
import { canSeeCourse, isStaff } from '../lesson/access';

// A student sees an exam only when it is published and belongs to one of their courses
const studentMay = async (user: any, examId: string) => {
  if (isStaff(user)) return true;
  const exam = await Exam.findById(examId).select('courseId isPublished isDeleted').lean();
  return !!exam && exam.isPublished && !exam.isDeleted && (await canSeeCourse(user, exam.courseId));
};

// ═══ EXAM CRUD ══════════════════════════════════════════════
const createExam = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await ExamService.createExam({ ...req.body, createdBy: user._id });
    res.status(201).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

const getAllExams = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    let result: any[] = await ExamService.getAllExams(isStaff(user) ? (req.query as any) : { ...(req.query as any), isPublished: 'true' });
    if (!isStaff(user)) {
      const open = new Map<string, boolean>();
      const mine = [];
      for (const e of result) {
        const id = String(e.courseId?._id || e.courseId);
        if (!open.has(id)) open.set(id, await canSeeCourse(user, id));
        if (open.get(id)) mine.push(e);
      }
      result = mine;
    }
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

const getExam = async (req: Request, res: Response) => {
  try {
    if (!(await studentMay((req as any).user, req.params.id))) return res.status(404).json({ success: false, message: 'Exam not found' });
    const result = await ExamService.getExam(req.params.id);
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

const updateExam = async (req: Request, res: Response) => {
  try {
    const result = await ExamService.updateExam(req.params.id, req.body);
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

const deleteExam = async (req: Request, res: Response) => {
  try {
    await ExamService.deleteExam(req.params.id);
    res.status(200).json({ success: true, message: 'Deleted' });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

// ═══ QUESTIONS ══════════════════════════════════════════════
const addQuestion = async (req: Request, res: Response) => {
  try {
    const result = await ExamService.addQuestion({ ...req.body, examId: req.params.examId });
    res.status(201).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

const getQuestions = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (!(await studentMay(user, req.params.examId))) return res.status(404).json({ success: false, message: 'Exam not found' });
    const includeAnswers = isStaff(user);
    const result = await ExamService.getQuestions(req.params.examId, includeAnswers);
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

const updateQuestion = async (req: Request, res: Response) => {
  try {
    const result = await ExamService.updateQuestion(req.params.questionId, req.body);
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

const deleteQuestion = async (req: Request, res: Response) => {
  try {
    await ExamService.deleteQuestion(req.params.questionId);
    res.status(200).json({ success: true, message: 'Deleted' });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

// ═══ EXAM TAKING ════════════════════════════════════════════
const startExam = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await ExamService.startExam(req.params.examId, user._id);
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

const submitExam = async (req: Request, res: Response) => {
  try {
    const result = await ExamService.submitExam(req.params.submissionId, req.body?.answers, (req as any).user._id);
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

// ═══ GRADING ════════════════════════════════════════════════
const getSubmissions = async (req: Request, res: Response) => {
  try {
    const result = await ExamService.getSubmissions(req.params.examId);
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

const gradeAnswer = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { marks, feedback, answerId } = req.body;
    const result = await ExamService.gradeWrittenAnswer(req.params.submissionId, answerId, marks, feedback, user._id);
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

const getSubmission = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result: any = await ExamService.getSubmission(req.params.submissionId);
    if (result && !isStaff(user) && String(result.studentId?._id || result.studentId) !== String(user._id))
      return res.status(404).json({ success: false, message: 'Submission not found' });
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

// ═══ STUDENT ════════════════════════════════════════════════
const myResults = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await ExamService.getStudentResults(user._id);
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

const marksSheet = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await ExamService.getMarksSheet(user._id, req.params.courseId);
    res.status(200).json({ success: true, data: result });
  } catch (e: any) { res.status(400).json({ success: false, message: e.message }); }
};

export const ExamController = {
  createExam, getAllExams, getExam, updateExam, deleteExam,
  addQuestion, getQuestions, updateQuestion, deleteQuestion,
  startExam, submitExam,
  getSubmissions, gradeAnswer, getSubmission,
  myResults, marksSheet,
};

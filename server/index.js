import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { ensureDatabase, prisma } from './database.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8080;
const JWT_SECRET = process.env.JWT_SECRET || 'local-development-secret-change-me';

app.use(cors());
app.use(express.json());

const signupSchema = z.object({
  name: z.string().trim().min(2),
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: z.string().min(6),
  role: z.enum(['ADMIN', 'MEMBER']).optional()
});

const loginSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: z.string().min(1)
});

const projectSchema = z.object({
  name: z.string().trim().min(3),
  description: z.string().trim().max(500).optional().nullable()
});

const memberSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLowerCase())
});

const taskSchema = z.object({
  title: z.string().trim().min(3),
  description: z.string().trim().max(1000).optional().nullable(),
  status: z.enum(['TODO', 'IN_PROGRESS', 'DONE']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  dueDate: z.string().datetime().optional().nullable(),
  assigneeId: z.string().optional().nullable()
});

const statusSchema = z.object({
  status: z.enum(['TODO', 'IN_PROGRESS', 'DONE'])
});

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Authentication required.' });

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired session.' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Admin access required.' });
  }
  next();
}

async function getMembership(userId, projectId) {
  return prisma.projectMember.findUnique({
    where: { userId_projectId: { userId, projectId } }
  });
}

async function requireProjectAccess(req, res, next) {
  const membership = await getMembership(req.user.id, req.params.projectId);
  if (!membership && req.user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'You do not have access to this project.' });
  }
  req.membership = membership;
  next();
}

function canManageProject(req) {
  return req.user.role === 'ADMIN' || req.membership?.role === 'OWNER';
}

function validate(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const message = result.error.issues.map((issue) => issue.message).join(' ');
    const error = new Error(message);
    error.status = 400;
    throw error;
  }
  return result.data;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/auth/signup', async (req, res, next) => {
  try {
    const data = validate(signupSchema, req.body);
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return res.status(409).json({ message: 'Email is already registered.' });

    const userCount = await prisma.user.count();
    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash,
        role: userCount === 0 ? 'ADMIN' : data.role || 'MEMBER'
      }
    });

    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const data = validate(loginSchema, req.body);
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (!user || !(await bcrypt.compare(data.password, user.passwordHash))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  res.json({ user: publicUser(user) });
});

app.get('/api/users', requireAuth, async (_req, res) => {
  const users = await prisma.user.findMany({ orderBy: { name: 'asc' } });
  res.json({ users: users.map(publicUser) });
});

app.get('/api/dashboard', requireAuth, async (req, res) => {
  const where = req.user.role === 'ADMIN'
    ? {}
    : { project: { members: { some: { userId: req.user.id } } } };
  const now = new Date();
  const [tasks, projects] = await Promise.all([
    prisma.task.findMany({ where, include: { project: true, assignee: true } }),
    prisma.project.findMany({
      where: req.user.role === 'ADMIN' ? {} : { members: { some: { userId: req.user.id } } },
      include: { tasks: true, members: true }
    })
  ]);

  res.json({
    summary: {
      projects: projects.length,
      tasks: tasks.length,
      todo: tasks.filter((task) => task.status === 'TODO').length,
      inProgress: tasks.filter((task) => task.status === 'IN_PROGRESS').length,
      done: tasks.filter((task) => task.status === 'DONE').length,
      overdue: tasks.filter((task) => task.dueDate && task.status !== 'DONE' && task.dueDate < now).length
    },
    tasks: tasks
      .sort((a, b) => new Date(a.dueDate || '2999-01-01') - new Date(b.dueDate || '2999-01-01'))
      .slice(0, 8)
  });
});

app.get('/api/projects', requireAuth, async (req, res) => {
  const projects = await prisma.project.findMany({
    where: req.user.role === 'ADMIN' ? {} : { members: { some: { userId: req.user.id } } },
    include: {
      members: { include: { user: true } },
      tasks: true
    },
    orderBy: { updatedAt: 'desc' }
  });
  res.json({ projects });
});

app.post('/api/projects', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const data = validate(projectSchema, req.body);
    const project = await prisma.project.create({
      data: {
        name: data.name,
        description: data.description || '',
        members: { create: { userId: req.user.id, role: 'OWNER' } }
      },
      include: { members: { include: { user: true } }, tasks: true }
    });
    res.status(201).json({ project });
  } catch (error) {
    next(error);
  }
});

app.get('/api/projects/:projectId', requireAuth, requireProjectAccess, async (req, res) => {
  const project = await prisma.project.findUnique({
    where: { id: req.params.projectId },
    include: {
      members: { include: { user: true }, orderBy: { joinedAt: 'asc' } },
      tasks: { include: { assignee: true, createdBy: true }, orderBy: { createdAt: 'desc' } }
    }
  });
  res.json({ project });
});

app.post('/api/projects/:projectId/members', requireAuth, requireProjectAccess, async (req, res, next) => {
  try {
    if (!canManageProject(req)) return res.status(403).json({ message: 'Project owner or Admin access required.' });
    const data = validate(memberSchema, req.body);
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (!user) return res.status(404).json({ message: 'No user found with that email.' });

    const member = await prisma.projectMember.upsert({
      where: { userId_projectId: { userId: user.id, projectId: req.params.projectId } },
      update: {},
      create: { userId: user.id, projectId: req.params.projectId, role: 'MEMBER' },
      include: { user: true }
    });
    res.status(201).json({ member });
  } catch (error) {
    next(error);
  }
});

app.post('/api/projects/:projectId/tasks', requireAuth, requireProjectAccess, async (req, res, next) => {
  try {
    const data = validate(taskSchema, req.body);
    if (data.assigneeId) {
      const assigneeMember = await getMembership(data.assigneeId, req.params.projectId);
      if (!assigneeMember) return res.status(400).json({ message: 'Assignee must be a project member.' });
    }

    const task = await prisma.task.create({
      data: {
        title: data.title,
        description: data.description || '',
        priority: data.priority || 'MEDIUM',
        status: data.status || 'TODO',
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        projectId: req.params.projectId,
        assigneeId: data.assigneeId || null,
        createdById: req.user.id
      },
      include: { assignee: true, createdBy: true }
    });
    res.status(201).json({ task });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/tasks/:taskId', requireAuth, async (req, res, next) => {
  try {
    const task = await prisma.task.findUnique({ where: { id: req.params.taskId } });
    if (!task) return res.status(404).json({ message: 'Task not found.' });

    const membership = await getMembership(req.user.id, task.projectId);
    const isAllowed = req.user.role === 'ADMIN' || membership || task.assigneeId === req.user.id;
    if (!isAllowed) return res.status(403).json({ message: 'You cannot update this task.' });

    const data = validate(taskSchema.partial(), req.body);
    if (data.assigneeId) {
      const assigneeMember = await getMembership(data.assigneeId, task.projectId);
      if (!assigneeMember) return res.status(400).json({ message: 'Assignee must be a project member.' });
    }

    const updated = await prisma.task.update({
      where: { id: task.id },
      data: {
        ...data,
        dueDate: data.dueDate ? new Date(data.dueDate) : data.dueDate
      },
      include: { assignee: true, createdBy: true }
    });
    res.json({ task: updated });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/tasks/:taskId/status', requireAuth, async (req, res, next) => {
  try {
    const { status } = validate(statusSchema, req.body);
    const task = await prisma.task.findUnique({ where: { id: req.params.taskId } });
    if (!task) return res.status(404).json({ message: 'Task not found.' });
    const membership = await getMembership(req.user.id, task.projectId);
    if (!membership && req.user.role !== 'ADMIN' && task.assigneeId !== req.user.id) {
      return res.status(403).json({ message: 'You cannot update this task.' });
    }
    const updated = await prisma.task.update({ where: { id: task.id }, data: { status }, include: { assignee: true } });
    res.json({ task: updated });
  } catch (error) {
    next(error);
  }
});

const distPath = path.join(__dirname, '..', 'dist');
app.use(express.static(distPath));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(distPath, 'index.html'));
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(error.status || 500).json({ message: error.message || 'Something went wrong.' });
});

ensureDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Task Manager running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Failed to initialize database', error);
    process.exit(1);
  });

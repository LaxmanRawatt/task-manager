# Task Manager RBAC

A full-stack project and task management app with authentication, project teams, task assignment, status tracking, dashboard metrics, validations, and role-based access control.

## Features

- Signup and login with hashed passwords and JWT sessions
- Admin and Member roles
- Admin-only project creation
- Project team membership
- Task creation, assignment, priority, due dates, and status updates
- Dashboard for project count, total tasks, in-progress work, completed work, and overdue tasks
- REST API with Prisma models and SQLite database
- Railway-ready single-service deployment

## Tech Stack

- React + Vite frontend
- Express REST API
- Prisma Client
- SQLite database
- Zod validation
- JWT + bcryptjs authentication

## Local Setup

```bash
npm install
cp .env.example .env
npm run build
npm run db:setup
npm run db:seed
npm run start
```

Open `http://localhost:8080`.

Seeded demo users:

- Admin: `admin@example.com` / `password123`
- Member: `member@example.com` / `password123`

## API Overview

- `POST /api/auth/signup`
- `POST /api/auth/login`
- `GET /api/dashboard`
- `GET /api/projects`
- `POST /api/projects`
- `GET /api/projects/:projectId`
- `POST /api/projects/:projectId/members`
- `POST /api/projects/:projectId/tasks`
- `PATCH /api/tasks/:taskId`
- `PATCH /api/tasks/:taskId/status`

## Railway Deployment

1. Push this folder to GitHub.
2. Create a new Railway project from the GitHub repo.
3. Add a Railway Volume mounted at `/data`.
4. Set variables:

```env
DATABASE_URL=file:/data/task-manager.db
JWT_SECRET=use-a-long-random-production-secret
PORT=8080
```

5. Deploy. Railway will run `npm run build`, then `npm run start`.
6. After first deploy, open a Railway shell and run this once if you want demo data:

```bash
npm run db:seed
```

## Submission Checklist

- Live URL: https://task-manager-production-a22b.up.railway.app
- GitHub repo: https://github.com/LaxmanRawatt/task-manager
- README: included
- Demo video: record a 2-5 minute walkthrough showing signup/login, project creation, adding a member, creating/assigning tasks, changing status, and dashboard updates

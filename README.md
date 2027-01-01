# Forge

Project management for teams. Each company gets its own workspace and manages
projects, teams and tasks inside it, like a lightweight Jira or Linear.

**Live:** https://forge-tenant-saas.vercel.app

| Folder | What it is | Built with |
| --- | --- | --- |
| `frontend/` | Web app | Next.js, React, TypeScript, Tailwind CSS |
| `backend/` | REST API | Node.js, Express, Prisma, PostgreSQL, Redis |

## Features

- **Workspaces** – public or private, with their own members and settings
- **Projects and teams** – each project has its own members, roles and teams
- **Tasks** – priorities, several assignees, and submitting work for review
- **Roles** – owner, admin, member, tester and viewer
- **Invite links** – single use, valid for 24 hours
- **Accounts** – email sign-up with OTP, Google sign-in, password reset

Members see only the projects they belong to and the tasks assigned to them.
Workspace owners and admins see everything in their workspace.

## Run it locally

You need Node.js 22, PostgreSQL and Redis.

1. Create the settings files and fill them in:

   ```sh
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env.local
   ```

2. Start the API. `db push` creates the tables:

   ```sh
   cd backend
   npm install
   npx prisma db push
   npm run build
   npm start
   ```

3. Start the web app in a second terminal:

   ```sh
   cd frontend
   npm install
   npm run dev
   ```

Open http://localhost:3000. Without a mail server, OTP codes are printed in the
API terminal.

## Tests

```sh
cd backend && npm test
```

The tests use in-memory stand-ins, so they need no database or Redis. GitHub
runs them and builds the web app on every pull request.

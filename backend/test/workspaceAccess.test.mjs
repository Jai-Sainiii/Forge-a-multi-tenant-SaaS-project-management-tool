import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { call, load, useFakes } from "./helpers.mjs";

const OWNER = { id: 1 };
const ADMIN = { id: 2 };
const MEMBER = { id: 3 };
const OUTSIDER = { id: 9 };

// Workspace 1 belongs to OWNER. Workspace 2 and its project 20 belong to
// someone else; OUTSIDER is an admin there only.
const workspaces = [{ id: 1, userId: 1 }, { id: 2, userId: 8 }];
const projects = [{ id: 10, workspaceId: 1 }, { id: 20, workspaceId: 2 }];
const projectMembers = [
  { userId: 1, projectId: 10, role: "admin" },
  { userId: 3, projectId: 10, role: "member" },
];
let members;
let invites;
let tasks;
let taskMembers;

const matches = (row, where) =>
  Object.entries(where).every(([key, value]) =>
    value?.in ? value.in.includes(row[key]) : row[key] === value,
  );
const first = (rows) => async ({ where }) =>
  rows().find((row) => matches(row, where)) ?? null;
const many = (rows) => async ({ where }) =>
  rows().filter((row) => matches(row, where));

useFakes({
  prisma: {
    workspace: { findUnique: first(() => workspaces) },
    projects: { findFirst: first(() => projects) },
    projectMember: {
      findFirst: first(() => projectMembers),
      findMany: many(() => projectMembers),
    },
    member: {
      findFirst: first(() => members),
      findMany: many(() => members),
      update: async ({ where, data }) =>
        Object.assign(members.find((m) => m.id === where.id), data),
    },
    inviteLink: {
      create: async ({ data }) => (invites.push(data), data),
    },
    task: {
      create: async ({ data }) => {
        const task = { id: tasks.length + 1, ...data };
        tasks.push(task);
        return task;
      },
    },
    taskMember: {
      create: async ({ data }) => (taskMembers.push(data), data),
      createMany: async ({ data }) => taskMembers.push(...data),
    },
  },
});

const { getMembers, updateMemberRole } = await load(
  "controllers/membersController.js",
);
const { generateInvite } = await load("controllers/inviteController.js");
const { createTask } = await load("controllers/tasksController.js");

beforeEach(() => {
  members = [
    { id: 101, workspaceId: 1, userId: 1, role: "owner", isActive: true },
    { id: 102, workspaceId: 1, userId: 2, role: "admin", isActive: true },
    { id: 103, workspaceId: 1, userId: 3, role: "member", isActive: true },
    { id: 109, workspaceId: 2, userId: 9, role: "admin", isActive: true },
  ];
  invites = [];
  tasks = [];
  taskMembers = [];
});

test("only workspace members can list the members", async () => {
  const params = { workspaceID: "1" };

  const outsider = await call(getMembers, { params, body: { user: OUTSIDER } });
  assert.equal(outsider.statusCode, 403);
  assert.equal(outsider.body.members, undefined);

  const member = await call(getMembers, { params, body: { user: MEMBER } });
  assert.equal(member.statusCode, 200);
  assert.equal(member.body.members.length, 3);
});

test("a deactivated member cannot list the members", async () => {
  members.find((m) => m.userId === MEMBER.id).isActive = false;
  const res = await call(getMembers, {
    params: { workspaceID: "1" },
    body: { user: MEMBER },
  });
  assert.equal(res.statusCode, 403);
});

test("an admin cannot create an owner invite", async () => {
  const params = { workspaceId: "1" };
  for (const role of ["owner", "superuser", { role: "admin" }]) {
    const res = await call(generateInvite, {
      params,
      body: { user: ADMIN, role },
    });
    assert.equal(res.statusCode, 400);
  }
  assert.equal(invites.length, 0);
});

test("invites work for the other roles and default to member", async () => {
  const params = { workspaceId: "1" };
  await call(generateInvite, { params, body: { user: ADMIN, role: "viewer" } });
  await call(generateInvite, { params, body: { user: ADMIN } });
  assert.deepEqual(
    invites.map((invite) => invite.role),
    ["viewer", "member"],
  );
});

test("roles can only be changed to known roles, and never for an owner", async () => {
  const change = (userId, role) =>
    call(updateMemberRole, {
      params: { workspaceID: "1" },
      body: { user: OWNER, userId, role },
    });

  assert.equal((await change(3, "root")).statusCode, 400);
  assert.equal((await change(1, "member")).statusCode, 400);
  assert.equal((await change(3, "admin")).statusCode, 200);
  assert.equal(members.find((m) => m.userId === 3).role, "admin");
  assert.equal(members.find((m) => m.userId === 1).role, "owner");
});

const newTask = (user, workspaceID, projectId, assigneeIds) =>
  call(createTask, {
    params: { workspaceID },
    body: {
      user,
      projectId,
      assigneeIds,
      title: "Task",
      description: "",
      status: "todo",
    },
  });

test("a task cannot be added to another workspace's project", async () => {
  const res = await newTask(OUTSIDER, "2", 10);
  assert.equal(res.statusCode, 404);
  assert.equal(tasks.length, 0);
});

test("tasks can only be assigned to members of the project", async () => {
  const res = await newTask(OWNER, "1", 10, [3, 9]);
  assert.equal(res.statusCode, 400);
  assert.equal(tasks.length, 0);
});

test("a valid task is created with each assignee once", async () => {
  const res = await newTask(OWNER, "1", "10", ["3", 3, 1]);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(
    taskMembers.map(({ userId, role }) => [userId, role]),
    [
      [1, "admin"],
      [3, "member"],
    ],
  );
});

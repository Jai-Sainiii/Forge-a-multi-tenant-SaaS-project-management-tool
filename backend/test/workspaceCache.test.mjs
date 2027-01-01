import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { call, load, useFakes } from "./helpers.mjs";

const OWNER = { id: 1 };
const MEMBER = { id: 2 };
const members = [
  { userId: 1, workspaceId: 1, role: "owner", isActive: true },
  { userId: 2, workspaceId: 1, role: "member", isActive: true },
];
const workspace = { id: 1, userId: 1, title: "Forge", members };
let hashes;
let tasks;
let databaseReads;

const multi = () => {
  const steps = [];
  const chain = {
    hset: (key, field, value) => {
      steps.push(() => (hashes[key] = { ...hashes[key], [field]: value }));
      return chain;
    },
    expire: () => chain,
    exec: async () => steps.forEach((step) => step()),
  };
  return chain;
};

useFakes({
  prisma: {
    workspace: { findUnique: async () => (databaseReads++, workspace) },
    member: {
      findFirst: async ({ where }) =>
        members.find((m) => m.userId === where.userId) ?? null,
      findMany: async () => members,
    },
    projects: {
      findMany: async () => [],
      findFirst: async () => ({ id: 10, workspaceId: 1 }),
    },
    projectMember: {
      findFirst: async () => null,
      findMany: async () => [],
    },
    task: {
      findMany: async () => [...tasks],
      create: async ({ data }) => {
        const task = { id: tasks.length + 1, ...data };
        tasks.push(task);
        return task;
      },
    },
    taskMember: { create: async ({ data }) => data },
  },
  redis: {
    hget: async (key, field) => hashes[key]?.[field] ?? null,
    del: async (key) => delete hashes[key],
    multi,
  },
});

const { getSingleWorkspaceData } = await load(
  "controllers/dashBoardController.js",
);
const { createTask } = await load("controllers/tasksController.js");

beforeEach(() => {
  hashes = {};
  tasks = [];
  databaseReads = 0;
});

const openDashboard = async (user, workspaceID = "1") =>
  call(getSingleWorkspaceData, { params: { workspaceID }, body: { user } });

test("the second visit is served from the cache", async () => {
  const first = await openDashboard(OWNER);
  const second = await openDashboard(OWNER);

  assert.equal(databaseReads, 1);
  assert.deepEqual(second.body, JSON.parse(JSON.stringify(first.body)));
});

test("each member has their own cached view", async () => {
  await openDashboard(OWNER);
  await openDashboard(MEMBER);
  assert.deepEqual(Object.keys(hashes["workspace:1"]), ["1", "2"]);
});

test("a new task shows up for everyone, not only its creator", async () => {
  await openDashboard(OWNER);
  await openDashboard(MEMBER);

  const created = await call(createTask, {
    params: { workspaceID: "1" },
    body: { user: OWNER, projectId: 10, title: "New", status: "todo" },
  });
  assert.equal(created.statusCode, 200);

  for (const user of [OWNER, MEMBER]) {
    const { body } = await openDashboard(user);
    assert.equal(body.workspaceData.tasks.length, 1);
  }
});

test("an invalid workspace id is rejected", async () => {
  assert.equal((await openDashboard(OWNER, "abc")).statusCode, 400);
});

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { call, load, useFakes } from "./helpers.mjs";

const OWNER = { id: 1 };
let task;
let taskMembers;

// Like a Prisma promise: nothing happens until it is awaited or handed to
// $transaction.
const write = (apply) => ({ apply, then: (resolve) => resolve(apply()) });

useFakes({
  prisma: {
    task: {
      findUnique: async () => ({
        ...task,
        workspace: { userId: 1, members: [] },
        project: { projectMembers: [] },
      }),
      update: ({ data }) => write(() => void Object.assign(task, data)),
    },
    taskMember: {
      findFirst: async () => null,
      findMany: async ({ where }) =>
        taskMembers.filter((m) => m.role === where.role),
      deleteMany: () => write(() => void (taskMembers = [])),
      createMany: ({ data }) => write(() => void taskMembers.push(...data)),
    },
    projectMember: {
      findMany: async () => [1, 2, 3].map((userId) => ({ userId })),
    },
    $transaction: async (writes) => writes.forEach(({ apply }) => apply()),
  },
});

const { updateTask } = await load("controllers/tasksController.js");

beforeEach(() => {
  task = { id: 5, title: "Old", status: "todo", projectId: 10, workspaceId: 1 };
  taskMembers = [
    { taskId: 5, userId: 1, role: "admin" },
    { taskId: 5, userId: 2, role: "member" },
  ];
});

const update = (body) =>
  call(updateTask, { params: { taskId: "5" }, body: { user: OWNER, ...body } });

test("an edit with an invalid assignee changes nothing", async () => {
  const res = await update({ title: "New", assigneeIds: [2, 99] });

  assert.equal(res.statusCode, 400);
  assert.equal(task.title, "Old");
  assert.equal(taskMembers.length, 2);
});

test("a valid edit updates the fields and assignees, keeping the admin", async () => {
  const res = await update({ title: "New", assigneeIds: [3] });

  assert.equal(res.statusCode, 200);
  assert.equal(task.title, "New");
  assert.deepEqual(
    taskMembers.map(({ userId, role }) => [userId, role]),
    [
      [3, "member"],
      [1, "admin"],
    ],
  );
});

test("editing only the fields keeps the assignees", async () => {
  await update({ status: "done" });

  assert.equal(task.status, "done");
  assert.equal(taskMembers.length, 2);
});

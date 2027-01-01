import { mock } from "node:test";

const moduleUrl = (path) => new URL(`../dist/${path}`, import.meta.url).href;

/**
 * Replaces the database and Redis clients with the given fakes. Call this
 * before importing a controller, so that no test needs a running service.
 */
export const useFakes = ({ prisma = {}, redis = {} }) => {
  mock.module(moduleUrl("lib/prisma.js"), { namedExports: { prisma } });
  mock.module(moduleUrl("config/redis/client.js"), {
    defaultExport: { del: async () => 1, ...redis },
  });
};

export const load = (path) => import(moduleUrl(path));

export const call = async (handler, { body = {}, params = {} } = {}) => {
  const res = { statusCode: 200, body: undefined, cookies: {} };
  res.status = (code) => ((res.statusCode = code), res);
  res.json = (value) => ((res.body = value), res);
  res.cookie = (name, value) => ((res.cookies[name] = value), res);
  await handler({ body, params }, res);
  return res;
};

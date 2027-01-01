import redis from "../config/redis/client.js";

const TTL_SECONDS = 60 * 60;

/**
 * Each workspace is one Redis hash with an entry per user, because members see
 * different projects and tasks. Deleting the hash refreshes it for everyone.
 */
const keyFor = (workspaceId: number) => `workspace:${workspaceId}`;

export const getCachedWorkspace = async (workspaceId: number, userId: number) => {
    const cached = await redis.hget(keyFor(workspaceId), String(userId));
    return cached ? JSON.parse(cached) : null;
};

export const cacheWorkspace = async (workspaceId: number, userId: number, data: unknown) => {
    const key = keyFor(workspaceId);
    await redis
        .multi()
        .hset(key, String(userId), JSON.stringify(data))
        .expire(key, TTL_SECONDS)
        .exec();
};

/** Call this after any change to a workspace, its members, projects or tasks. */
export const clearWorkspaceCache = async (workspaceId: number) => {
    await redis.del(keyFor(workspaceId));
};

import redis from "../config/redis/client.js";

type OtpPurpose = "signup" | "reset";

const MAX_ATTEMPTS = 5;
const WINDOW_SECONDS = 10 * 60; // as long as a code is valid

const keyFor = (purpose: OtpPurpose, userId: number) => `otp:attempts:${purpose}:${userId}`;

/**
 * Counts one guess and says whether it is still allowed. Call it before
 * comparing the code, so that parallel guesses are counted too.
 */
export const countOtpAttempt = async (purpose: OtpPurpose, userId: number): Promise<boolean> => {
    const key = keyFor(purpose, userId);
    const attempts = await redis.incr(key);
    if (attempts === 1) {
        await redis.expire(key, WINDOW_SECONDS);
    }
    return attempts <= MAX_ATTEMPTS;
};

/** Starts again from zero. Call it when a new code is issued or used. */
export const clearOtpAttempts = async (purpose: OtpPurpose, userId: number): Promise<void> => {
    await redis.del(keyFor(purpose, userId));
};

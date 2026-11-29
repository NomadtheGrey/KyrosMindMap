// R2 JSON store. Every record is one JSON object in the bucket; the key
// layout is the whole "schema":
//
//   users/by-name/<username>.json   User record (find-or-create on login)
//   sessions/<token>.json           Session { userId, username, expiresAt }
//   users/<userId>/settings.json    UserSettings
//   users/<userId>/maps/<id>.json   Mindmap record (whole map, nodes included)
//   ratelimit/<userId>/<name>.json  { windowStart, count } for one hour window
//
// R2 is a file warehouse, not a database: there are no queries, joins, or
// transactions. Reads are one GET per object; listing maps is list-by-prefix
// plus one GET each. That is fine at this app's scale (one person, a
// handful of maps), and it is exactly why the data survives as plain
// .json files Adam can download from the dashboard any time.

export async function getJSON<T>(bucket: R2Bucket, key: string): Promise<T | null> {
  const obj = await bucket.get(key);
  if (!obj) return null;
  return (await obj.json()) as T;
}

export async function putJSON(bucket: R2Bucket, key: string, value: unknown): Promise<void> {
  await bucket.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: "application/json" },
  });
}

export async function deleteKey(bucket: R2Bucket, key: string): Promise<void> {
  await bucket.delete(key);
}

export const userByNameKey = (username: string) =>
  `users/by-name/${encodeURIComponent(username)}.json`;

export const sessionKey = (token: string) => `sessions/${token}.json`;

export const settingsKey = (userId: string) => `users/${userId}/settings.json`;

export const mapKey = (userId: string, mapId: string) =>
  `users/${userId}/maps/${mapId}.json`;

export const mapPrefix = (userId: string) => `users/${userId}/maps/`;

export const rateLimitKey = (userId: string, name: string) =>
  `ratelimit/${userId}/${name}.json`;

interface RateCounter {
  windowStart: number;
  count: number;
}

// Light per-user rate limit, same numbers as the Express version
// (ai-suggest 20/hr, models 60/hr). The counter lives in R2 because a
// Worker isolate's memory does not persist between requests — an
// in-memory map here would reset constantly and limit nothing.
// Approximate by design: two same-instant requests can both pass the
// check before either writes. For a light abuse guard, that is fine.
export async function checkRateLimit(
  bucket: R2Bucket,
  userId: string,
  name: string,
  max: number,
  windowMs: number,
): Promise<boolean> {
  const key = rateLimitKey(userId, name);
  const now = Date.now();
  let counter = await getJSON<RateCounter>(bucket, key);
  if (!counter || now - counter.windowStart >= windowMs) {
    counter = { windowStart: now, count: 0 };
  }
  if (counter.count >= max) return false;
  counter.count += 1;
  await putJSON(bucket, key, counter);
  return true;
}

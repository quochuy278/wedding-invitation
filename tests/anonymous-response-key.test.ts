import assert from "node:assert/strict";
import { test } from "node:test";
import {
  anonymousResponseStorageKey,
  ensureAnonymousResponseKey,
} from "@/lib/invitations/anonymous-response-key";
import { anonymousResponseKeyPattern } from "@/shared/contracts/shared-invitation";

type ResponseStorage = Pick<Storage, "getItem" | "setItem">;

function memoryStorage(): ResponseStorage {
  const values: Map<string, string> = new Map<string, string>();
  return {
    getItem: (key: string): string | null => values.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      values.set(key, value);
    },
  };
}

test("response keys are persisted before submission and reused on reopen and retry", async (): Promise<void> => {
  const storage: ResponseStorage = memoryStorage();
  const first: string = await ensureAnonymousResponseKey("invitation-one", storage);
  const storageKey: string = anonymousResponseStorageKey("invitation-one");
  const persisted: string | null = storage.getItem(storageKey);
  const requests: Promise<string>[] = Array.from(
    { length: 10 },
    (): Promise<string> => ensureAnonymousResponseKey("invitation-one", storage),
  );
  const repeats: string[] = await Promise.all<string>(requests);
  const keysMatch: boolean = repeats.every((key: string): boolean => key === first);
  const other: string = await ensureAnonymousResponseKey("invitation-two", storage);
  assert.match(first, anonymousResponseKeyPattern);
  assert.equal(persisted, first);
  assert.ok(keysMatch);
  assert.notEqual(other, first);
});

test("storage denial or silently discarded writes stop registration instead of returning a transient identity", async (): Promise<void> => {
  const denied: ResponseStorage = {
    getItem: (): never => {
      throw new Error("denied");
    },
    setItem: (): void => {},
  };
  const discarded: ResponseStorage = { getItem: (): null => null, setItem: (): void => {} };
  function readDenied(): Promise<string> {
    return ensureAnonymousResponseKey("invitation", denied);
  }
  function readDiscarded(): Promise<string> {
    return ensureAnonymousResponseKey("invitation", discarded);
  }
  await assert.rejects(readDenied);
  await assert.rejects(readDiscarded);
});

test("corrupted storage is replaced with a valid persisted response key", async (): Promise<void> => {
  const storage: ResponseStorage = memoryStorage();
  const storageKey: string = anonymousResponseStorageKey("invitation");
  storage.setItem(storageKey, "not-a-response-key");
  const key: string = await ensureAnonymousResponseKey("invitation", storage);
  const persisted: string | null = storage.getItem(storageKey);
  assert.match(key, anonymousResponseKeyPattern);
  assert.equal(persisted, key);
});

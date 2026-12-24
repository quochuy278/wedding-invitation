import { anonymousResponseKeyPattern } from "@/shared/contracts/shared-invitation";
import { generateAnonymousResponseKey } from "@/shared/utils/id";

type ResponseStorage = Pick<Storage, "getItem" | "setItem">;

export function anonymousResponseStorageKey(invitationId: string): string {
  return `wedding:invitation-response:${invitationId}`;
}

export async function ensureAnonymousResponseKey(
  invitationId: string,
  storage: ResponseStorage,
  locks?: Pick<LockManager, "request">,
): Promise<string> {
  const storageKey: string = anonymousResponseStorageKey(invitationId);
  function readOrCreate(): string {
    const stored: string | null = storage.getItem(storageKey);
    const validStoredKey: boolean =
      Boolean(stored) && anonymousResponseKeyPattern.test(stored ?? "");
    if (stored && validStoredKey) return stored;
    const key: string = generateAnonymousResponseKey();
    storage.setItem(storageKey, key);
    const persisted: string | null = storage.getItem(storageKey);
    if (persisted !== key) throw new Error("Response storage is unavailable.");
    return key;
  }
  return locks ? locks.request(storageKey, readOrCreate) : readOrCreate();
}

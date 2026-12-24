import { createId } from "@paralleldrive/cuid2";

export function generateId(): string {
  return createId();
}

export function generateAnonymousResponseKey(): string {
  const firstId: string = generateId();
  const secondId: string = generateId();
  const responseKey: string = firstId + secondId;
  return responseKey;
}

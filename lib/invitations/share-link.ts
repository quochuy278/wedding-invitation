// Shares only the link: some chat apps drop it when it is sent together with a message.
// Returns false when the share sheet could not open, so the caller can copy the link instead.
export async function shareInvitationLink(url: string, title: string): Promise<boolean> {
  if (typeof navigator.share !== "function") return false;
  try {
    await navigator.share({ title, url });
    return true;
  } catch (error: unknown) {
    // Closing the share sheet is a choice, not a failure.
    return error instanceof Error && error.name === "AbortError";
  }
}

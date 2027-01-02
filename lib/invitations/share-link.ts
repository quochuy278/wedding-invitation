// Returns false when the share sheet could not open, so the caller can copy instead.
async function openShareSheet(data: ShareData): Promise<boolean> {
  if (typeof navigator.share !== "function") return false;
  try {
    await navigator.share(data);
    return true;
  } catch (error: unknown) {
    // Closing the share sheet is a choice, not a failure.
    return error instanceof Error && error.name === "AbortError";
  }
}

// Shares only the link: some chat apps drop it when it is sent together with a message.
export function shareInvitationLink(url: string, title: string): Promise<boolean> {
  return openShareSheet({ title, url });
}

// The link stays inside the text, because chat apps can drop a separate url field.
export function shareInvitationMessage(message: string): Promise<boolean> {
  return openShareSheet({ text: message });
}

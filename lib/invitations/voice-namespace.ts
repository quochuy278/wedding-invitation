export function invitationVoiceNamespace(namespace: string, inviterName: string | null): string {
  return inviterName ? `${namespace}.hosted` : namespace;
}

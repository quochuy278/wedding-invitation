"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FocusEvent, type ReactElement, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { SharedInvitationSettingsDto } from "@/shared/contracts/shared-invitation";

type SharedInvitationSharingProps = { invitation: SharedInvitationSettingsDto };

export function SharedInvitationSharing({
  invitation,
}: SharedInvitationSharingProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.sharedInvitations");

  const [copied, setCopied] = useState<boolean>(false);
  const [failed, setFailed] = useState<boolean>(false);

  const message: string = t("shareMessage", {
    event: invitation.address.name,
    url: invitation.shareUrl,
  });
  const title: string = t("sharing");
  const linkLabel: string = t("link");
  const shareTextLabel: string = t("shareText");
  const copyLinkLabel: string = t("copyLink");
  const copyMessageLabel: string = t("copyMessage");
  const previewLabel: string = t("preview");
  const copiedLabel: string = t("copied");
  const copyFailedLabel: string = t("copyFailed");
  const sharingHint: string = t("sharingHint");
  const previewHref: string = `/invite/${invitation.code}`;
  const previewLink: ReactElement = (
    <Link href={previewHref} target="_blank" rel="noopener noreferrer" prefetch={false} />
  );

  async function copyInvitationText(value: string): Promise<void> {
    setCopied(false);
    setFailed(false);
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setFailed(true);
    }
  }
  function handleCopyLink(): void {
    void copyInvitationText(invitation.shareUrl);
  }
  function handleCopyMessage(): void {
    void copyInvitationText(message);
  }
  function handleLinkFocus(event: FocusEvent<HTMLInputElement>): void {
    event.currentTarget.select();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="shared-link" className="text-sm font-medium">
            {linkLabel}
          </label>
          <Input id="shared-link" value={invitation.shareUrl} readOnly onFocus={handleLinkFocus} />
        </div>
        <div className="space-y-2">
          <label htmlFor="shared-share-message" className="text-sm font-medium">
            {shareTextLabel}
          </label>
          <Textarea id="shared-share-message" value={message} readOnly rows={5} />
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={handleCopyLink}>
            {copyLinkLabel}
          </Button>
          <Button type="button" variant="outline" onClick={handleCopyMessage}>
            {copyMessageLabel}
          </Button>
          <Button nativeButton={false} variant="outline" render={previewLink}>
            {previewLabel}
          </Button>
        </div>
        {copied && (
          <p role="status" className="text-sm text-emerald-700">
            {copiedLabel}
          </p>
        )}
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {copyFailedLabel}
          </p>
        )}
        <p className="text-sm text-muted-foreground">{sharingHint}</p>
      </CardContent>
    </Card>
  );
}

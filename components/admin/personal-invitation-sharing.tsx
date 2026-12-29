"use client";

import { CopyIcon, EyeIcon, Share2Icon } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FocusEvent, type ReactElement, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shareInvitationLink } from "@/lib/invitations/share-link";

type PersonalInvitationSharingProps = { code: string };
type SharingStatus = "idle" | "copied" | "failed";

// Rendered only after a client action, so the browser origin and Web Share support are available.
export function PersonalInvitationSharing({ code }: PersonalInvitationSharingProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.personalSharing");

  const [status, setStatus] = useState<SharingStatus>("idle");

  const previewHref: string = `/invitation/${encodeURIComponent(code)}`;
  const url: string = new URL(previewHref, window.location.origin).href;
  const canUseShareSheet: boolean = typeof navigator.share === "function";
  const linkId: string = `personal-link-${code}`;
  const copyVariant: "outline" | "default" = canUseShareSheet ? "outline" : "default";
  const linkLabel: string = t("link");
  const shareLabel: string = t("share");
  const copyLabel: string = t("copyLink");
  const previewLabel: string = t("preview");
  const copiedLabel: string = t("copied");
  const copyFailedLabel: string = t("copyFailed");
  const previewLink: ReactElement = (
    <Link href={previewHref} target="_blank" rel="noopener noreferrer" prefetch={false} />
  );

  async function copyLink(): Promise<void> {
    setStatus("idle");
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }
  function handleCopy(): void {
    void copyLink();
  }
  async function handleShare(): Promise<void> {
    setStatus("idle");
    const handled: boolean = await shareInvitationLink(url, t("shareTitle"));
    if (!handled) await copyLink();
  }
  function handleLinkFocus(event: FocusEvent<HTMLInputElement>): void {
    event.currentTarget.select();
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <label htmlFor={linkId} className="block text-base font-medium">
          {linkLabel}
        </label>
        <Input
          id={linkId}
          value={url}
          readOnly
          onFocus={handleLinkFocus}
          className="h-12 text-base md:text-base"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {canUseShareSheet && (
          <Button type="button" onClick={handleShare} className="h-12 text-base sm:col-span-2">
            <Share2Icon aria-hidden="true" />
            {shareLabel}
          </Button>
        )}
        <Button type="button" variant={copyVariant} onClick={handleCopy} className="h-12 text-base">
          <CopyIcon aria-hidden="true" />
          {copyLabel}
        </Button>
        <Button
          nativeButton={false}
          variant="outline"
          render={previewLink}
          className="h-12 text-base"
        >
          <EyeIcon aria-hidden="true" />
          {previewLabel}
        </Button>
      </div>
      {status === "copied" && (
        <p role="status" className="text-base text-emerald-700">
          {copiedLabel}
        </p>
      )}
      {status === "failed" && (
        <p role="alert" className="text-base text-destructive">
          {copyFailedLabel}
        </p>
      )}
    </div>
  );
}

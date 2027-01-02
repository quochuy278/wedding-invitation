"use client";

import { CheckIcon, CopyIcon, SendIcon, Undo2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactElement, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useUpdateInvitationMessage } from "@/hooks/queries/use-invitations";
import { shareInvitationMessage } from "@/lib/invitations/share-link";
import type { InvitationMessageDto } from "@/shared/contracts/invitation";
import { formatLocalDate, formatLocalTime, formatLocalWeekday } from "@/shared/utils/date";
import { lowercaseHonorifics } from "@/shared/utils/honorific";

type InvitationMessageCardProps = { invitation: InvitationMessageDto };
type CopyStatus = "idle" | "copied" | "failed";

// Rendered only after a client request, so the browser origin and Web Share support are available.
export function InvitationMessageCard({ invitation }: InvitationMessageCardProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.invitationMessages");
  const errorT: ReturnType<typeof useTranslations> = useTranslations("ApiErrors");
  const updateMessage = useUpdateInvitationMessage();
  const nameId: string = useId();

  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");

  const { code, guestName, venue, sentAt } = invitation;
  const isSent: boolean = sentAt !== null;
  const timeZone: string = venue.eventTimeZone ?? "Asia/Ho_Chi_Minh";
  const url: string = new URL(`/invitation/${encodeURIComponent(code)}`, window.location.origin)
    .href;
  const message: string = t("message", {
    guest: lowercaseHonorifics(guestName),
    time: formatLocalTime(venue.eventAt, timeZone),
    weekday: formatLocalWeekday(venue.eventAt, timeZone),
    date: formatLocalDate(venue.eventAt, timeZone),
    venue: venue.name,
    url,
  });
  const canUseShareSheet: boolean = typeof navigator.share === "function";
  const isCopied: boolean = copyStatus === "copied";
  const copyVariant: "outline" | "default" = canUseShareSheet ? "outline" : "default";
  const sendLabel: string = t("send");
  const copyLabel: string = isCopied ? t("copied") : t("copy");
  const copyFailedLabel: string = t("copyFailed");
  const markLabel: string = isSent ? t("markUnsent") : t("markSent");
  const errorMessage: string = updateMessage.error ? errorT(updateMessage.error.code) : "";

  async function copyMessage(): Promise<void> {
    try {
      await navigator.clipboard.writeText(message);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  }
  function handleCopy(): void {
    void copyMessage();
  }
  async function handleSend(): Promise<void> {
    const handled: boolean = await shareInvitationMessage(message);
    if (!handled) await copyMessage();
  }
  function handleMark(): void {
    updateMessage.mutate({ code, isSent: !isSent });
  }

  return (
    <li>
      <Card>
        <CardContent className="space-y-4 text-base">
          <h2 id={nameId} className="text-xl font-medium wrap-anywhere">
            {guestName}
          </h2>
          <div className="grid auto-cols-fr grid-flow-col gap-4">
            {canUseShareSheet && (
              <Button
                type="button"
                aria-describedby={nameId}
                onClick={handleSend}
                className="h-12 text-base"
              >
                <SendIcon aria-hidden="true" />
                {sendLabel}
              </Button>
            )}
            <Button
              type="button"
              variant={copyVariant}
              aria-describedby={nameId}
              onClick={handleCopy}
              className="h-12 text-base"
            >
              {isCopied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
              <span aria-live="polite">{copyLabel}</span>
            </Button>
          </div>
          {copyStatus === "failed" && (
            <div className="space-y-2">
              <p role="alert" className="text-destructive">
                {copyFailedLabel}
              </p>
              <p className="wrap-anywhere select-all">{message}</p>
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            aria-describedby={nameId}
            disabled={updateMessage.isPending}
            onClick={handleMark}
            className="h-12 w-full text-base"
          >
            {isSent ? <Undo2Icon aria-hidden="true" /> : <CheckIcon aria-hidden="true" />}
            {markLabel}
          </Button>
          {errorMessage && (
            <p role="alert" className="text-destructive">
              {errorMessage}
            </p>
          )}
        </CardContent>
      </Card>
    </li>
  );
}

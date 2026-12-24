"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactElement, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useSharedInvitationSettings,
  useUpdateSharedInvitation,
} from "@/hooks/queries/use-shared-invitations";
import { apiErrorDetailMessage } from "@/lib/api/error-resolver";
import type {
  SharedInvitationSettingsDto,
  SharedInvitationUpdate,
} from "@/shared/contracts/shared-invitation";
import { SharedInvitationForm } from "./shared-invitation-form";
import { SharedInvitationResponses } from "./shared-invitation-responses";
import { SharedInvitationSharing } from "./shared-invitation-sharing";

type SharedInvitationDetailProps = { code: string };

export function SharedInvitationDetail({ code }: SharedInvitationDetailProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.sharedInvitations");
  const apiErrors: ReturnType<typeof useTranslations> = useTranslations("ApiErrors");

  const [closeOpen, setCloseOpen] = useState<boolean>(false);

  const query: ReturnType<typeof useSharedInvitationSettings> = useSharedInvitationSettings(code);
  const mutation: ReturnType<typeof useUpdateSharedInvitation> = useUpdateSharedInvitation(code);

  const invitation: SharedInvitationSettingsDto | undefined = query.data;
  const busy: boolean = mutation.isPending;
  const showCloseButton: boolean = !busy;
  const registrationOpen: boolean = invitation?.registrationState === "open";
  const timeZone: string = invitation?.address.eventTimeZone ?? "Asia/Ho_Chi_Minh";
  const emptyLabel: string = t("empty");
  const retryLabel: string = t("retry");
  const backLabel: string = t("back");
  const stateLabel: string = invitation ? t(invitation.registrationState) : "";
  const closeLabel: string = t("closeRegistration");
  const closeHint: string = t("closeHint");
  const cancelLabel: string = t("cancel");
  const closeActionKey: string = busy ? "saving" : "confirmClose";
  const closeActionLabel: string = t(closeActionKey);
  const errorMessage: string = query.error ? apiErrors(query.error.code) : emptyLabel;
  const mutationReason: string | undefined = apiErrorDetailMessage(
    mutation.error,
    "sharedInvitation",
  );
  const mutationError: string | null = mutation.error
    ? mutationReason === "conflict"
      ? t("conflict")
      : apiErrors(mutation.error.code)
    : null;
  const closeTrigger: ReactElement = <Button variant="destructive" />;

  function handleRetry(): void {
    void query.refetch();
  }
  function handleCloseOpenChange(value: boolean): void {
    if (!busy) setCloseOpen(value);
  }
  function handleCancelClose(): void {
    setCloseOpen(false);
  }
  function handleClosed(): void {
    setCloseOpen(false);
  }
  function handleConfirmClose(): void {
    if (!invitation || busy) return;
    const input: SharedInvitationUpdate = { action: "close", version: invitation.version };
    mutation.mutate(input, { onSuccess: handleClosed });
  }

  if (query.isPending) return <Skeleton className="mx-auto h-80 w-full max-w-5xl" />;
  if (query.isError || !invitation)
    return (
      <div role="alert" className="space-y-3">
        <p>{errorMessage}</p>
        <Button variant="outline" onClick={handleRetry}>
          {retryLabel}
        </Button>
        <Link href="/dashboard/shared-invitations" className="ml-4 underline">
          {backLabel}
        </Link>
      </div>
    );

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6">
      <Link href="/dashboard/shared-invitations" className="text-sm underline">
        {backLabel}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl">{invitation.address.name}</h1>
          <Badge variant="secondary" className="mt-3">
            {stateLabel}
          </Badge>
        </div>
        {registrationOpen && (
          <Dialog open={closeOpen} onOpenChange={handleCloseOpenChange}>
            <DialogTrigger render={closeTrigger}>{closeLabel}</DialogTrigger>
            <DialogContent showCloseButton={showCloseButton}>
              <DialogHeader>
                <DialogTitle>{closeLabel}</DialogTitle>
                <DialogDescription>{closeHint}</DialogDescription>
              </DialogHeader>
              {mutationError && (
                <p role="alert" className="text-destructive">
                  {mutationError}
                </p>
              )}
              <div className="flex justify-end gap-3">
                <Button variant="outline" disabled={busy} onClick={handleCancelClose}>
                  {cancelLabel}
                </Button>
                <Button variant="destructive" disabled={busy} onClick={handleConfirmClose}>
                  {closeActionLabel}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>
      <SharedInvitationSharing invitation={invitation} />
      <SharedInvitationForm key={invitation.version} initial={invitation} />
      <SharedInvitationResponses code={code} timeZone={timeZone} />
    </main>
  );
}

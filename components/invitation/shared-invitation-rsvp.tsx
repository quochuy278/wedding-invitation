"use client";

import { useTranslations } from "next-intl";
import { type ReactElement, useId } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  type AnonymousInvitationRsvp,
  useAnonymousInvitationRsvp,
} from "@/hooks/use-anonymous-invitation-rsvp";
import { apiErrorDetailMessage } from "@/lib/api/error-resolver";
import { guestResponseLimits } from "@/shared/contracts/guest-response";
import type { SharedInvitationDto } from "@/shared/contracts/shared-invitation";
import { InvitationButton } from "./invitation-button";

type SharedInvitationRsvpProps = { invitation: SharedInvitationDto };

export function SharedInvitationRsvp({ invitation }: SharedInvitationRsvpProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("SharedInvitation");
  const apiErrors: ReturnType<typeof useTranslations> = useTranslations("ApiErrors");
  const id: string = useId();
  const rsvp: AnonymousInvitationRsvp = useAnonymousInvitationRsvp(invitation);

  const countId: string = `${id}-count`;
  const hintId: string = `${id}-hint`;
  const showCloseButton: boolean = !rsvp.busy;
  const showBrowserHint: boolean = !rsvp.closed;
  const waitingForResponse: boolean = rsvp.loading && !rsvp.storageFailed;
  const triggerKey: string = waitingForResponse ? "loading" : rsvp.guestCount ? "edit" : "confirm";
  const triggerLabel: string = t(triggerKey);
  const confirmLabel: string = t("confirm");
  const description: string = t("description");
  const countLabel: string = t("countLabel");
  const countHint: string = t("countHint");
  const storageError: string = t("storageFailed");
  const cancelLabel: string = t("cancel");
  const submitKey: string = rsvp.busy ? "saving" : "submit";
  const submitLabel: string = t(submitKey);
  const savedLabel: string = rsvp.guestCount ? t("saved", { count: rsvp.guestCount }) : "";
  const closedLabel: string = t("closed");
  const browserHint: string = t("browserHint");
  const retryLabel: string = t("retry");
  const queryError: string | null = rsvp.queryError ? apiErrors(rsvp.queryError.code) : null;
  const saveReason: string | undefined = apiErrorDetailMessage(rsvp.saveError, "sharedInvitation");
  const registrationClosed: boolean = saveReason === "closed" || saveReason === "expired";
  const saveError: string | null = rsvp.saveError
    ? registrationClosed
      ? closedLabel
      : apiErrors(rsvp.saveError.code)
    : null;
  const errorMessage: string | null = rsvp.notice ? t(rsvp.notice) : saveError;
  const trigger: ReactElement = <InvitationButton />;

  return (
    <div id="rsvp" className="scroll-mt-8">
      <Dialog open={rsvp.open} onOpenChange={rsvp.handleOpenChange}>
        <DialogTrigger render={trigger} disabled={rsvp.triggerDisabled}>
          {triggerLabel}
        </DialogTrigger>
        <DialogContent showCloseButton={showCloseButton}>
          <DialogHeader>
            <DialogTitle>{confirmLabel}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <form onSubmit={rsvp.handleSubmit} className="space-y-5" aria-busy={rsvp.busy}>
            <label htmlFor={countId} className="block text-base font-medium">
              {countLabel}
            </label>
            <Input
              id={countId}
              name="guestCount"
              type="number"
              min={1}
              max={guestResponseLimits.maxGuestCount}
              step={1}
              required
              value={rsvp.count}
              onChange={rsvp.handleCountChange}
              disabled={rsvp.inputDisabled}
              aria-invalid={rsvp.invalidCount}
              aria-describedby={hintId}
              className="h-12 text-lg"
            />
            <p id={hintId} className="text-sm text-muted-foreground">
              {countHint}
            </p>
            {errorMessage && (
              <p role="alert" className="text-sm text-destructive">
                {errorMessage}
              </p>
            )}
            {rsvp.storageFailed && (
              <p role="alert" className="text-sm text-destructive">
                {storageError}
              </p>
            )}
            <div className="flex justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={rsvp.busy}
                onClick={rsvp.handleCancel}
              >
                {cancelLabel}
              </Button>
              <InvitationButton
                type="submit"
                showArrow={false}
                disabled={rsvp.submitDisabled}
                className="min-w-0"
              >
                {submitLabel}
              </InvitationButton>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {savedLabel && (
        <p role="status" className="mx-auto mt-3 max-w-sm text-base text-wedding-wine">
          {savedLabel}
        </p>
      )}
      {rsvp.closed && (
        <p role="status" className="mx-auto mt-3 max-w-sm text-sm">
          {closedLabel}
        </p>
      )}
      {rsvp.storageFailed && (
        <p role="alert" className="mx-auto mt-3 max-w-sm text-sm text-destructive">
          {storageError}
        </p>
      )}
      {queryError && (
        <div role="alert" className="mt-3 space-y-2">
          <p className="text-sm text-destructive">{queryError}</p>
          <Button type="button" variant="outline" onClick={rsvp.handleRetry}>
            {retryLabel}
          </Button>
        </div>
      )}
      {showBrowserHint && (
        <p className="mx-auto mt-3 max-w-sm text-xs leading-5 text-muted-foreground">
          {browserHint}
        </p>
      )}
    </div>
  );
}

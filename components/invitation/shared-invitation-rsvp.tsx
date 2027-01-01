"use client";

import { useTranslations } from "next-intl";
import { type ChangeEvent, type ComponentProps, type ReactElement, useId } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  type AnonymousInvitationRsvp,
  useAnonymousInvitationRsvp,
} from "@/hooks/use-anonymous-invitation-rsvp";
import { apiErrorDetailMessage } from "@/lib/api/error-resolver";
import type { AnonymousResponseField } from "@/lib/invitations/anonymous-response-form";
import { invitationVoiceNamespace } from "@/lib/invitations/voice-namespace";
import { guestResponseLimits } from "@/shared/contracts/guest-response";
import {
  responseContactLimits,
  type SharedInvitationDto,
} from "@/shared/contracts/shared-invitation";
import { InvitationButton } from "./invitation-button";

type SharedInvitationRsvpProps = { invitation: SharedInvitationDto };
type SharedRsvpFieldProps = Omit<ComponentProps<typeof Input>, "name" | "value" | "onChange"> & {
  name: AnonymousResponseField;
  rsvp: AnonymousInvitationRsvp;
  hint?: string;
};

function SharedRsvpField({
  name,
  rsvp,
  hint,
  required = false,
  ...props
}: SharedRsvpFieldProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("SharedInvitation");
  const id: string = useId();

  const hintId: string = `${id}-hint`;
  const errorId: string = `${id}-error`;
  const label: string = t(`fields.${name}`);
  const requirementKey: string = required ? "required" : "optional";
  const requirementLabel: string = t(requirementKey);
  const invalid: boolean = rsvp.invalidFields.includes(name);
  const errorMessage: string = t(`fieldErrors.${name}`);
  const descriptionIds: string[] = [hint ? hintId : "", invalid ? errorId : ""];
  const describedBy: string | undefined = descriptionIds.filter(Boolean).join(" ") || undefined;

  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    rsvp.handleFieldChange(name, event);
  }

  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id} className="flex-wrap gap-x-1.5 text-base">
        {label}
        <span className="font-normal text-muted-foreground">{requirementLabel}</span>
      </FieldLabel>
      <Input
        {...props}
        id={id}
        name={name}
        required={required}
        value={rsvp.form[name]}
        onChange={handleChange}
        disabled={rsvp.inputDisabled}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className="h-12 text-lg md:text-lg"
      />
      {hint && <FieldDescription id={hintId}>{hint}</FieldDescription>}
      {invalid && <FieldError id={errorId}>{errorMessage}</FieldError>}
    </Field>
  );
}

export function SharedInvitationRsvp({ invitation }: SharedInvitationRsvpProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("SharedInvitation");
  const voiceNamespace: string = invitationVoiceNamespace(
    "SharedInvitation",
    invitation.inviterName,
  );
  const voice: ReturnType<typeof useTranslations> = useTranslations(voiceNamespace);
  const apiErrors: ReturnType<typeof useTranslations> = useTranslations("ApiErrors");
  const rsvp: AnonymousInvitationRsvp = useAnonymousInvitationRsvp(invitation);

  const showCloseButton: boolean = !rsvp.busy;
  const showBrowserHint: boolean = !rsvp.closed;
  const waitingForResponse: boolean = rsvp.loading && !rsvp.storageFailed;
  const triggerKey: string = waitingForResponse ? "loading" : rsvp.guestCount ? "edit" : "confirm";
  const triggerLabel: string = t(triggerKey);
  const confirmLabel: string = t("confirm");
  const description: string = t("description");
  const countHint: string = t("countHint");
  const contactHint: string = t("contactHint");
  const storageError: string = t("storageFailed");
  const cancelLabel: string = t("cancel");
  const submitKey: string = rsvp.busy ? "saving" : "submit";
  const submitLabel: string = t(submitKey);
  const savedLabel: string = rsvp.guestCount ? voice("saved", { count: rsvp.guestCount }) : "";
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
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
          showCloseButton={showCloseButton}
        >
          <DialogHeader>
            <DialogTitle className="pr-6 text-xl text-wedding-wine">{confirmLabel}</DialogTitle>
            <DialogDescription className="text-base">{description}</DialogDescription>
          </DialogHeader>
          <form onSubmit={rsvp.handleSubmit} className="space-y-5" aria-busy={rsvp.busy} noValidate>
            <SharedRsvpField
              name="fullName"
              rsvp={rsvp}
              required
              autoComplete="name"
              autoCapitalize="words"
              maxLength={responseContactLimits.fullName}
            />
            <SharedRsvpField
              name="guestCount"
              rsvp={rsvp}
              hint={countHint}
              required
              type="number"
              inputMode="numeric"
              min={1}
              max={guestResponseLimits.maxGuestCount}
              step={1}
            />
            <SharedRsvpField
              name="phoneNumber"
              rsvp={rsvp}
              type="tel"
              autoComplete="tel"
              maxLength={responseContactLimits.phoneNumber}
            />
            <SharedRsvpField
              name="email"
              rsvp={rsvp}
              hint={contactHint}
              type="email"
              autoComplete="email"
              maxLength={responseContactLimits.email}
            />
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
            <div className="flex flex-wrap justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={rsvp.busy}
                onClick={rsvp.handleCancel}
                className="h-auto min-h-11 px-5 text-base"
              >
                {cancelLabel}
              </Button>
              <InvitationButton
                type="submit"
                showArrow={false}
                disabled={rsvp.submitDisabled}
                className="min-w-0 text-base"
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

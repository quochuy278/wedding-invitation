"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ChangeEvent, type FormEvent, type ReactElement, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAddresses } from "@/hooks/queries/use-addresses";
import {
  useCreateSharedInvitation,
  useUpdateSharedInvitation,
} from "@/hooks/queries/use-shared-invitations";
import { apiErrorDetailMessage } from "@/lib/api/error-resolver";
import type { AddressDto } from "@/shared/contracts/address";
import { invitationInputLimits } from "@/shared/contracts/invitation";
import type {
  SharedInvitationInput,
  SharedInvitationSettingsDto,
  SharedInvitationUpdate,
} from "@/shared/contracts/shared-invitation";
import {
  type DateTimeInputDefaults,
  dateTimeInputDefaults,
  previousDayEndInputDefaults,
} from "@/shared/utils/date";
import { AddressSummary } from "./address-summary";
import { AdminDateTimeField } from "./date-time-field";
import { formText, formZonedTimestamp, hasFieldError } from "./form-values";
import { InviterNameField } from "./inviter-name-field";

type SharedInvitationFormProps = { initial?: SharedInvitationSettingsDto };
type SharedFormMutation =
  | ReturnType<typeof useCreateSharedInvitation>
  | ReturnType<typeof useUpdateSharedInvitation>;

export function SharedInvitationForm({ initial }: SharedInvitationFormProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.sharedInvitations");
  const apiErrors: ReturnType<typeof useTranslations> = useTranslations("ApiErrors");
  const router: ReturnType<typeof useRouter> = useRouter();

  const initialAddressId: string = initial?.address.id ?? "";
  const [addressId, setAddressId] = useState<string>(initialAddressId);

  const creating: boolean = !initial;
  const invitationCode: string = initial?.code ?? "";
  const addresses: ReturnType<typeof useAddresses> = useAddresses(creating);
  const create: ReturnType<typeof useCreateSharedInvitation> = useCreateSharedInvitation();
  const update: ReturnType<typeof useUpdateSharedInvitation> =
    useUpdateSharedInvitation(invitationCode);

  const mutation: SharedFormMutation = initial ? update : create;
  const selectedAddress: AddressDto | undefined = addresses.data?.items.find(
    (item: AddressDto): boolean => item.id === addressId,
  );
  const address: AddressDto | undefined = initial?.address ?? selectedAddress;
  const timeZone: string = address?.eventTimeZone ?? "Asia/Ho_Chi_Minh";
  const suggestedDeadline: DateTimeInputDefaults | undefined =
    address && previousDayEndInputDefaults(address.eventAt, timeZone);
  const defaults: DateTimeInputDefaults | undefined = initial
    ? dateTimeInputDefaults(initial.expiresAt, timeZone)
    : suggestedDeadline;
  const closed: boolean = Boolean(initial) && initial?.registrationState !== "open";
  const busy: boolean = mutation.isPending || (creating && create.isSuccess);
  const deadlineDisabled: boolean = busy || closed;
  const submitDisabled: boolean = busy || !address;
  const loadingAddresses: boolean = creating && addresses.isPending;
  const noAddresses: boolean = creating && addresses.data?.items.length === 0;
  const showAddressError: boolean = creating && addresses.isError;
  const reason: string | undefined = apiErrorDetailMessage(mutation.error, "sharedInvitation");
  const errorMessage: string | null = mutation.error
    ? reason === "conflict"
      ? t("conflict")
      : apiErrors(mutation.error.code)
    : null;
  const addressError: string | null = addresses.error ? apiErrors(addresses.error.code) : null;
  const eventInvalid: boolean = hasFieldError(mutation.error, "addressId");
  const deadlineInvalid: boolean = hasFieldError(mutation.error, "expiresAt");
  const deadlineError: string | undefined = deadlineInvalid ? t("invalidDeadline") : undefined;
  const savedMessage: string = initial?.personalMessage ?? "";
  const message: string = creating ? t("defaultMessage") : savedMessage;
  const savedInviterName: string = initial?.inviterName ?? "";
  const inviterNameInvalid: boolean = hasFieldError(mutation.error, "inviterName");
  const inviterNameError: string | undefined = inviterNameInvalid
    ? t("invalidInviterName")
    : undefined;
  const eventLabel: string = t("event");
  const chooseEventLabel: string = t("chooseEvent");
  const invalidEventLabel: string = t("invalidEvent");
  const retryLabel: string = t("retry");
  const noEventsLabel: string = t("noEvents");
  const createEventLabel: string = t("createEvent");
  const deadlineLabel: string = t("deadline");
  const timeZoneHint: string = t("timeZone", { value: timeZone });
  const messageLabel: string = t("message");
  const messageHint: string = t("messageHint");
  const submitKey: string = busy ? "saving" : initial ? "save" : "create";
  const submitLabel: string = t(submitKey);

  function handleCreated(invitation: SharedInvitationSettingsDto): void {
    const detailHref: string = `/dashboard/shared-invitations/${invitation.code}`;
    router.push(detailHref);
  }
  function handleAddressChange(event: ChangeEvent<HTMLSelectElement>): void {
    setAddressId(event.currentTarget.value);
  }
  function handleRetryAddresses(): void {
    void addresses.refetch();
  }
  function renderEvent(event: AddressDto): ReactElement {
    const label: string = `${event.name} · ${event.addressText}`;
    return (
      <NativeSelectOption key={event.id} value={event.id}>
        {label}
      </NativeSelectOption>
    );
  }
  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy || !address) return;
    const form: FormData = new FormData(event.currentTarget);
    const messageText: string = formText(form, "personalMessage");
    const personalMessage: string | null = messageText || null;
    const inviterNameText: string = formText(form, "inviterName");
    const inviterName: string | null = inviterNameText || null;
    const expiresAt: string =
      closed && initial ? initial.expiresAt : formZonedTimestamp(form, "expiresAt", timeZone);
    if (initial) {
      const input: SharedInvitationUpdate = {
        action: "edit",
        personalMessage,
        inviterName,
        expiresAt,
        version: initial.version,
      };
      update.mutate(input);
    } else {
      const input: SharedInvitationInput = {
        addressId: address.id,
        personalMessage,
        inviterName,
        expiresAt,
      };
      create.mutate(input, { onSuccess: handleCreated });
    }
  }

  if (loadingAddresses) return <Skeleton className="h-72 w-full" />;
  if (showAddressError)
    return (
      <div role="alert" className="space-y-3">
        <p>{addressError}</p>
        <Button variant="outline" onClick={handleRetryAddresses}>
          {retryLabel}
        </Button>
      </div>
    );
  if (noAddresses)
    return (
      <div className="space-y-3">
        <p>{noEventsLabel}</p>
        <Link className="underline" href="/dashboard/addresses/new">
          {createEventLabel}
        </Link>
      </div>
    );

  return (
    <Card>
      <CardContent className="pt-6">
        <form className="space-y-6" onSubmit={handleSubmit} aria-busy={busy}>
          {creating && (
            <div className="space-y-2">
              <label htmlFor="shared-event" className="font-medium">
                {eventLabel}
              </label>
              <NativeSelect
                id="shared-event"
                value={addressId}
                onChange={handleAddressChange}
                disabled={busy}
                required
                className="w-full"
              >
                <NativeSelectOption value="">{chooseEventLabel}</NativeSelectOption>
                {addresses.data?.items.map(renderEvent)}
              </NativeSelect>
              {eventInvalid && <p className="text-sm text-destructive">{invalidEventLabel}</p>}
            </div>
          )}
          {address && <AddressSummary address={address} />}
          <AdminDateTimeField
            key={addressId}
            name="expiresAt"
            label={deadlineLabel}
            hint={timeZoneHint}
            defaultDate={defaults?.date}
            defaultHour={defaults?.hour}
            defaultMinute={defaults?.minute}
            disabled={deadlineDisabled}
            error={deadlineError}
          />
          <InviterNameField
            defaultValue={savedInviterName}
            disabled={busy}
            error={inviterNameError}
          />
          <div className="space-y-2">
            <label htmlFor="shared-message" className="font-medium">
              {messageLabel}
            </label>
            <Textarea
              id="shared-message"
              name="personalMessage"
              defaultValue={message}
              maxLength={invitationInputLimits.personalMessageLength}
              disabled={busy}
              rows={4}
            />
            <p className="text-sm text-muted-foreground">{messageHint}</p>
          </div>
          {errorMessage && (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage}
            </p>
          )}
          <Button type="submit" disabled={submitDisabled}>
            {submitLabel}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

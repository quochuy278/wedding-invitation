"use client";

import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  type ChangeEvent,
  type FormEvent,
  type ReactElement,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAddresses } from "@/hooks/queries/use-addresses";
import { useCreateInvitation } from "@/hooks/queries/use-invitations";
import { ApiErrorCode } from "@/lib/api/types";
import type { AddressDto } from "@/shared/contracts/address";
import type { CreateInvitationInput } from "@/shared/contracts/invitation";
import { AddressSummary } from "./address-summary";
import { AdminDateTimeField } from "./date-time-field";
import { AdminFormField } from "./form-field";
import { formText, formTimestamp, hasFieldError } from "./form-values";
import { InviterNameField } from "./inviter-name-field";
import { PersonalInvitationSharing } from "./personal-invitation-sharing";

type DeadlineInput = { date: string; hour: string; minute: string };

const defaultDeadline: DeadlineInput = { date: "15/01/2027", hour: "23", minute: "59" };

export function CreateInvitationForm({
  initialAddressId,
}: {
  initialAddressId: string;
}): ReactElement {
  const t = useTranslations("Admin.createInvitation");
  const noteT = useTranslations("Invitation.note");
  const apiErrors = useTranslations("ApiErrors");
  const addresses = useAddresses();
  const mutation = useCreateInvitation();
  const [selectedAddressId, setSelectedAddressId] = useState(initialAddressId);
  const [timezone, setTimezone] = useState("");
  const [dateTimeKey, setDateTimeKey] = useState(0);
  const [deadline, setDeadline] = useState<DeadlineInput>(defaultDeadline);
  const [inviterName, setInviterName] = useState<string>("");
  const guestNameInput = useRef<HTMLInputElement>(null);
  const continuing = useRef<boolean>(false);
  const items = addresses.data?.items ?? [];
  const selectedAddress = items.find((address) => address.id === selectedAddressId);
  const created = mutation.data;
  const busy = mutation.isPending;
  const hasAddresses = items.length > 0;
  const loadingAddresses =
    !created && (addresses.isPending || (addresses.isFetching && !hasAddresses));
  const showForm = !created && !loadingAddresses && !addresses.isError && hasAddresses;
  const showContent = showForm || Boolean(created);
  const disabled = busy || Boolean(created);
  const submitDisabled = disabled || !selectedAddress;
  const submitLabel = busy ? t("creating") : t("create");
  const queryError = addresses.error ? apiErrors(addresses.error.code) : null;
  const isDuplicateInvitation =
    mutation.error?.details.some((detail) => detail.message === "duplicateInvitation") ?? false;
  const isContactConflict =
    mutation.error?.code === ApiErrorCode.Conflict && !isDuplicateInvitation;
  const mutationError = mutation.error
    ? isDuplicateInvitation
      ? t("duplicateInvitation")
      : isContactConflict
        ? t("contactConflict")
        : apiErrors(mutation.error.code)
    : null;
  const timezoneHint = timezone ? t("timezoneHint", { timezone }) : undefined;
  const defaultMessage: string = `${noteT("lineOne")} ${noteT("lineTwo")} ${noteT("lineThree")}`;
  const summaryTitle: string = created ? t("created") : t("previewTitle");
  const summaryDescription: string = created
    ? t(created.email ? "createdWithEmail" : "createdWithoutEmail")
    : t("previewDescription");
  const empty = !created && !loadingAddresses && !addresses.isError && !hasAddresses;

  useEffect(() => {
    const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setTimezone(browserTimezone);
  }, []);

  useEffect(() => {
    if (!showForm || !continuing.current) return;
    continuing.current = false;
    guestNameInput.current?.focus();
  }, [showForm]);

  function fieldError(name: string): string | undefined {
    const invalid = hasFieldError(mutation.error, name);
    if (!invalid) return undefined;
    const contactField = name === "email" || name === "phoneNumber";
    const duplicateContact = isContactConflict && contactField;
    if (duplicateContact) return t("duplicateContact");
    if (name === "expiresAt") return t("invalidDeadline");
    if (name === "addressId" && isDuplicateInvitation) return t("duplicateInvitation");
    if (name === "addressId") return t("invalidAddress");
    return t("invalidField");
  }

  function renderAddressOption(address: AddressDto): ReactElement {
    const label = `${address.name} · ${address.addressText}`;
    return (
      <NativeSelectOption key={address.id} value={address.id}>
        {label}
      </NativeSelectOption>
    );
  }

  function handleAddressChange(event: ChangeEvent<HTMLSelectElement>): void {
    setSelectedAddressId(event.currentTarget.value);
  }

  function handleInviterNameChange(event: ChangeEvent<HTMLTextAreaElement>): void {
    setInviterName(event.currentTarget.value);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (submitDisabled) return;
    const data = new FormData(event.currentTarget);
    const input: CreateInvitationInput = {
      guestName: formText(data, "guestName"),
      email: formText(data, "email") || null,
      phoneNumber: formText(data, "phoneNumber") || null,
      addressId: selectedAddressId,
      expiresAt: formTimestamp(data, "expiresAt"),
      personalMessage: formText(data, "personalMessage") || null,
      inviterName: formText(data, "inviterName") || null,
      isTest: data.has("isTest"),
    };
    setDeadline({
      date: formText(data, "expiresAt-date"),
      hour: formText(data, "expiresAt-hour"),
      minute: formText(data, "expiresAt-minute"),
    });
    mutation.mutate(input);
  }

  function handleReset(): void {
    mutation.reset();
    setSelectedAddressId(initialAddressId);
    setDeadline(defaultDeadline);
    setInviterName("");
    setDateTimeKey((key) => key + 1);
  }

  // The venue, deadline and inviter stay in state; the form remounts with empty guest fields.
  function handleCreateNext(): void {
    continuing.current = true;
    mutation.reset();
  }

  function handleRetryAddresses(): void {
    void addresses.refetch();
  }

  const guestNameError = fieldError("guestName");
  const phoneError = fieldError("phoneNumber");
  const emailError = fieldError("email");
  const addressError = fieldError("addressId");
  const deadlineError = fieldError("expiresAt");
  const personalMessageError = fieldError("personalMessage");
  const inviterNameError: string | undefined = fieldError("inviterName");
  const addressInvalid = Boolean(addressError);

  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-base text-muted-foreground">{t("description")}</p>
      {loadingAddresses && <Skeleton className="h-80" aria-label={t("loadingAddresses")} />}
      {!created && addresses.isError && (
        <Card>
          <CardContent className="space-y-4">
            <p role="alert">{queryError}</p>
            <Button onClick={handleRetryAddresses} disabled={addresses.isFetching}>
              {t("retry")}
            </Button>
          </CardContent>
        </Card>
      )}
      {empty && (
        <Card>
          <CardContent className="space-y-4">
            <p>{t("noAddresses")}</p>
            <Button nativeButton={false} render={<Link href="/dashboard/addresses/new" />}>
              {t("createAddress")}
            </Button>
          </CardContent>
        </Card>
      )}
      {showContent && (
        <div
          className={
            created
              ? "mx-auto w-full max-w-2xl"
              : "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]"
          }
        >
          {showForm && (
            <Card>
              <CardHeader>
                <CardTitle>{t("formTitle")}</CardTitle>
                <CardDescription>{t("formDescription")}</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} onReset={handleReset}>
                  <fieldset
                    disabled={disabled}
                    className="min-w-0 [&_[data-slot=field-description]]:text-base [&_[data-slot=field-label]]:text-base [&_[data-slot=input]]:h-11 [&_[data-slot=native-select]]:h-11! [&_[data-slot=native-select]]:text-base [&_[data-slot=popover-trigger]]:size-11"
                  >
                    <FieldGroup>
                      <InviterNameField
                        value={inviterName}
                        onChange={handleInviterNameChange}
                        error={inviterNameError}
                      />
                      <AdminFormField
                        ref={guestNameInput}
                        name="guestName"
                        label={t("guestName")}
                        placeholder={t("guestNamePlaceholder")}
                        autoComplete="off"
                        required
                        maxLength={200}
                        error={guestNameError}
                      />
                      <div className="grid gap-5 sm:grid-cols-2">
                        <AdminFormField
                          name="email"
                          label={t("email")}
                          placeholder={t("emailPlaceholder")}
                          hint={t("emailHint")}
                          autoComplete="off"
                          type="email"
                          maxLength={254}
                          error={emailError}
                        />
                        <AdminFormField
                          name="phoneNumber"
                          label={t("phone")}
                          placeholder={t("phonePlaceholder")}
                          autoComplete="off"
                          type="tel"
                          maxLength={50}
                          error={phoneError}
                        />
                      </div>
                      <Field data-invalid={addressInvalid}>
                        <FieldLabel htmlFor="addressId">{t("address")}</FieldLabel>
                        <NativeSelect
                          id="addressId"
                          name="addressId"
                          value={selectedAddressId}
                          onChange={handleAddressChange}
                          required
                          aria-invalid={addressInvalid}
                          className="w-full"
                        >
                          <NativeSelectOption value="" disabled>
                            {t("chooseAddress")}
                          </NativeSelectOption>
                          {items.map(renderAddressOption)}
                        </NativeSelect>
                        {addressError && <FieldError>{addressError}</FieldError>}
                        <FieldDescription>
                          <Link href="/dashboard/addresses/new" className="underline">
                            {t("createAddress")}
                          </Link>
                        </FieldDescription>
                      </Field>
                      <AdminDateTimeField
                        key={dateTimeKey}
                        name="expiresAt"
                        defaultDate={deadline.date}
                        defaultHour={deadline.hour}
                        defaultMinute={deadline.minute}
                        label={t("responseDeadline")}
                        hint={timezoneHint}
                        disabled={disabled}
                        error={deadlineError}
                      />
                      <Field>
                        <FieldLabel htmlFor="personalMessage">{t("personalMessage")}</FieldLabel>
                        <Textarea
                          id="personalMessage"
                          name="personalMessage"
                          aria-describedby="personalMessage-hint"
                          placeholder={defaultMessage}
                          rows={5}
                          maxLength={2000}
                        />
                        {personalMessageError && <FieldError>{personalMessageError}</FieldError>}
                        <FieldDescription id="personalMessage-hint">
                          {t("messageHint")}
                        </FieldDescription>
                      </Field>
                      <Field orientation="horizontal">
                        <div className="flex-1 space-y-1">
                          <FieldLabel htmlFor="isTest">{t("isTest")}</FieldLabel>
                          <FieldDescription id="isTest-hint">{t("testHint")}</FieldDescription>
                        </div>
                        <Switch
                          id="isTest"
                          name="isTest"
                          aria-describedby="isTest-hint"
                          disabled={disabled}
                        />
                      </Field>
                    </FieldGroup>
                  </fieldset>
                  {mutationError && (
                    <p role="alert" className="mt-5 text-sm text-destructive">
                      {mutationError}
                    </p>
                  )}
                  <div className="mt-6 flex flex-wrap justify-end gap-3">
                    <Button
                      type="reset"
                      variant="outline"
                      disabled={busy}
                      className="h-12 px-4 text-base"
                    >
                      {t("reset")}
                    </Button>
                    <Button
                      type="submit"
                      disabled={submitDisabled}
                      className="h-12 flex-1 px-4 text-base sm:flex-none"
                    >
                      {submitLabel}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}
          <Card className={created ? undefined : "lg:sticky lg:top-24"}>
            <CardHeader>
              <CardTitle role={created ? "status" : undefined}>{summaryTitle}</CardTitle>
              <CardDescription>{summaryDescription}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {created && (
                <div className="rounded-2xl border bg-wedding-cream p-6 text-center">
                  <p className="font-heading text-3xl text-wedding-wine">Huy &amp; Phụng</p>
                  <p className="mt-4 font-heading text-xl wrap-anywhere">{created.guestName}</p>
                  <p className="mt-5 text-xs text-muted-foreground">{t("previewCode")}</p>
                  <p className="mt-1 break-all font-mono text-sm font-semibold">{created.code}</p>
                </div>
              )}
              {created && <PersonalInvitationSharing key={created.code} code={created.code} />}
              {created && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleCreateNext}
                  className="h-12 w-full text-base"
                >
                  <PlusIcon aria-hidden="true" />
                  {t("createNext")}
                </Button>
              )}
              {created ? (
                <AddressSummary address={created.address} />
              ) : (
                selectedAddress && <AddressSummary address={selectedAddress} />
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

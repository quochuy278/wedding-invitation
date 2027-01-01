"use client";

import { useTranslations } from "next-intl";
import { type ComponentProps, type ReactElement, useId } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { invitationInputLimits } from "@/shared/contracts/invitation";

type InviterNameFieldProps = Pick<
  ComponentProps<typeof Textarea>,
  "value" | "defaultValue" | "onChange" | "disabled"
> & { error?: string };

export function InviterNameField({ error, ...props }: InviterNameFieldProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.inviterName");
  const id: string = useId();

  const hintId: string = `${id}-hint`;
  const label: string = t("label");
  const placeholder: string = t("placeholder");
  const hint: string = t("hint");
  const invalid: boolean = Boolean(error);

  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        {...props}
        id={id}
        name="inviterName"
        placeholder={placeholder}
        rows={2}
        maxLength={invitationInputLimits.inviterNameLength}
        aria-invalid={invalid}
        aria-describedby={hintId}
      />
      {error && <FieldError>{error}</FieldError>}
      <FieldDescription id={hintId}>{hint}</FieldDescription>
    </Field>
  );
}

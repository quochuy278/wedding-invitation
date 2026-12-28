"use client";

import type { QueryObserverResult } from "@tanstack/react-query";
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import {
  useAnonymousResponse,
  useSaveAnonymousResponse,
} from "@/hooks/queries/use-shared-invitations";
import { apiErrorDetailMessage, type ResolvedApiError } from "@/lib/api/error-resolver";
import {
  type AnonymousResponseField,
  type AnonymousResponseForm,
  invalidAnonymousResponseFields,
  toAnonymousResponseForm,
  toAnonymousResponseInput,
} from "@/lib/invitations/anonymous-response-form";
import {
  anonymousResponseStorageKey,
  ensureAnonymousResponseKey,
} from "@/lib/invitations/anonymous-response-key";
import {
  type AnonymousResponseDto,
  type AnonymousResponseInput,
  anonymousResponseKeyPattern,
  type SharedInvitationDto,
} from "@/shared/contracts/shared-invitation";

type AnonymousRsvpNotice = "conflict" | "storageChanged" | null;
export type AnonymousInvitationRsvp = {
  open: boolean;
  form: AnonymousResponseForm;
  invalidFields: AnonymousResponseField[];
  guestCount: number | null;
  busy: boolean;
  loading: boolean;
  closed: boolean;
  storageFailed: boolean;
  triggerDisabled: boolean;
  inputDisabled: boolean;
  submitDisabled: boolean;
  notice: AnonymousRsvpNotice;
  queryError: ResolvedApiError | null;
  saveError: ResolvedApiError | null;
  handleOpenChange: (open: boolean) => void;
  handleFieldChange: (field: AnonymousResponseField, event: ChangeEvent<HTMLInputElement>) => void;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  handleCancel: () => void;
  handleRetry: () => void;
};

export function useAnonymousInvitationRsvp(
  invitation: SharedInvitationDto,
): AnonymousInvitationRsvp {
  const initiallyClosed: boolean = invitation.registrationState !== "open";

  const [responseKey, setResponseKey] = useState<string>("");
  const [storageFailed, setStorageFailed] = useState<boolean>(false);
  const [open, setOpen] = useState<boolean>(false);
  const [form, setForm] = useState<AnonymousResponseForm>(
    (): AnonymousResponseForm => toAnonymousResponseForm(null),
  );
  const [showInvalidFields, setShowInvalidFields] = useState<boolean>(false);
  const [version, setVersion] = useState<number>(0);
  const [notice, setNotice] = useState<AnonymousRsvpNotice>(null);
  const [closed, setClosed] = useState<boolean>(initiallyClosed);

  const submissionLocked = useRef<boolean>(false);

  const response: ReturnType<typeof useAnonymousResponse> = useAnonymousResponse(
    invitation.code,
    responseKey,
  );
  const mutation: ReturnType<typeof useSaveAnonymousResponse> = useSaveAnonymousResponse(
    invitation.code,
    responseKey,
  );

  const busy: boolean = mutation.isPending;
  const loading: boolean = !responseKey || response.isPending || response.isFetching;
  const triggerDisabled: boolean = closed || storageFailed || loading || response.isError;
  const currentInvalidFields: AnonymousResponseField[] = invalidAnonymousResponseFields(form);
  const invalidFields: AnonymousResponseField[] = showInvalidFields ? currentInvalidFields : [];
  const storageChanged: boolean = notice === "storageChanged";
  const submitDisabled: boolean = busy || triggerDisabled || storageChanged;
  const inputDisabled: boolean = busy || closed;
  const guestCount: number | null = response.data?.guestCount ?? null;
  const queryError: ResolvedApiError | null = response.isError ? response.error : null;
  const saveError: ResolvedApiError | null = mutation.error;

  useEffect((): (() => void) => {
    let active: boolean = true;
    const storageKey: string = anonymousResponseStorageKey(invitation.id);

    async function initialize(): Promise<void> {
      try {
        const storedKey: string = await ensureAnonymousResponseKey(
          invitation.id,
          window.localStorage,
          navigator.locks,
        );
        if (active) setResponseKey(storedKey);
      } catch {
        if (active) setStorageFailed(true);
      }
    }

    function handleStorage(event: StorageEvent): void {
      if (event.key !== storageKey) return;
      const validKey: boolean =
        Boolean(event.newValue) && anonymousResponseKeyPattern.test(event.newValue ?? "");
      if (event.newValue && validKey) {
        setResponseKey(event.newValue);
        setNotice("storageChanged");
      } else {
        setStorageFailed(true);
        setResponseKey("");
      }
    }

    function cleanup(): void {
      active = false;
      window.removeEventListener("storage", handleStorage);
    }

    void initialize();
    window.addEventListener("storage", handleStorage);
    return cleanup;
  }, [invitation.id]);

  function restoreForm(saved: AnonymousResponseDto | null | undefined): void {
    const savedForm: AnonymousResponseForm = toAnonymousResponseForm(saved);
    const savedVersion: number = saved?.version ?? 0;
    setForm(savedForm);
    setVersion(savedVersion);
    setShowInvalidFields(false);
  }

  function handleOpenChange(next: boolean): void {
    if (busy) return;
    if (next) {
      mutation.reset();
      setNotice(null);
      restoreForm(response.data);
    }
    setOpen(next);
  }

  function handleFieldChange(
    field: AnonymousResponseField,
    event: ChangeEvent<HTMLInputElement>,
  ): void {
    const value: string = event.currentTarget.value;
    setForm((current: AnonymousResponseForm): AnonymousResponseForm => {
      return { ...current, [field]: value };
    });
  }
  function handleCancel(): void {
    handleOpenChange(false);
  }
  function handleRetry(): void {
    void response.refetch();
  }
  function handleSaved(): void {
    setOpen(false);
  }
  function releaseSubmission(): void {
    submissionLocked.current = false;
  }

  async function handleSaveError(error: ResolvedApiError): Promise<void> {
    const reason: string | undefined = apiErrorDetailMessage(error, "sharedInvitation");
    const registrationClosed: boolean = reason === "closed" || reason === "expired";
    if (registrationClosed) setClosed(true);
    if (reason !== "conflict") return;
    const latest: QueryObserverResult<AnonymousResponseDto | null, ResolvedApiError> =
      await response.refetch();
    if (!latest.data || latest.isError) return;
    restoreForm(latest.data);
    setNotice("conflict");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitDisabled || submissionLocked.current) return;
    const firstInvalidField: AnonymousResponseField | undefined = currentInvalidFields[0];
    if (firstInvalidField) {
      const invalidInput: Element | RadioNodeList | null =
        event.currentTarget.elements.namedItem(firstInvalidField);
      setShowInvalidFields(true);
      if (invalidInput instanceof HTMLInputElement) invalidInput.focus();
      return;
    }
    setNotice(null);
    submissionLocked.current = true;
    try {
      const currentKey: string = await ensureAnonymousResponseKey(
        invitation.id,
        window.localStorage,
        navigator.locks,
      );
      const changedKey: boolean = currentKey !== responseKey;
      if (changedKey) {
        setResponseKey(currentKey);
        setNotice("storageChanged");
        releaseSubmission();
        return;
      }
    } catch {
      setStorageFailed(true);
      releaseSubmission();
      return;
    }
    const input: AnonymousResponseInput = toAnonymousResponseInput(form, version);
    mutation.mutate(input, {
      onSuccess: handleSaved,
      onError: handleSaveError,
      onSettled: releaseSubmission,
    });
  }

  return {
    open,
    form,
    invalidFields,
    guestCount,
    busy,
    loading,
    closed,
    storageFailed,
    triggerDisabled,
    inputDisabled,
    submitDisabled,
    notice,
    queryError,
    saveError,
    handleOpenChange,
    handleFieldChange,
    handleSubmit,
    handleCancel,
    handleRetry,
  };
}

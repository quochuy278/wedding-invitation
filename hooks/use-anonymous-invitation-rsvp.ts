"use client";

import type { QueryObserverResult } from "@tanstack/react-query";
import { type ChangeEvent, type FormEvent, useEffect, useState } from "react";
import {
  useAnonymousResponse,
  useSaveAnonymousResponse,
} from "@/hooks/queries/use-shared-invitations";
import { apiErrorDetailMessage, type ResolvedApiError } from "@/lib/api/error-resolver";
import {
  anonymousResponseStorageKey,
  ensureAnonymousResponseKey,
} from "@/lib/invitations/anonymous-response-key";
import { guestResponseLimits } from "@/shared/contracts/guest-response";
import {
  type AnonymousResponseDto,
  type AnonymousResponseInput,
  anonymousResponseKeyPattern,
  type SharedInvitationDto,
} from "@/shared/contracts/shared-invitation";

type AnonymousRsvpNotice = "conflict" | "storageChanged" | null;
export type AnonymousRsvpMode = "named" | "countOnly";
export type AnonymousInvitationRsvp = {
  open: boolean;
  mode: AnonymousRsvpMode;
  name: string;
  count: string;
  guestName: string | null;
  guestCount: number | null;
  busy: boolean;
  loading: boolean;
  closed: boolean;
  storageFailed: boolean;
  triggerDisabled: boolean;
  inputDisabled: boolean;
  submitDisabled: boolean;
  invalidCount: boolean;
  handleModeChange: (mode: AnonymousRsvpMode) => void;
  handleNameChange: (event: ChangeEvent<HTMLInputElement>) => void;
  notice: AnonymousRsvpNotice;
  queryError: ResolvedApiError | null;
  saveError: ResolvedApiError | null;
  handleOpenChange: (open: boolean) => void;
  handleCountChange: (event: ChangeEvent<HTMLInputElement>) => void;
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
  const [mode, setMode] = useState<AnonymousRsvpMode>("named");
  const [name, setName] = useState<string>("");
  const [count, setCount] = useState<string>("1");
  const [version, setVersion] = useState<number>(0);
  const [notice, setNotice] = useState<AnonymousRsvpNotice>(null);
  const [closed, setClosed] = useState<boolean>(initiallyClosed);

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
  const countNumber: number = Number(count);
  const invalidCount: boolean =
    !Number.isInteger(countNumber) ||
    countNumber < 1 ||
    countNumber > guestResponseLimits.maxGuestCount;
  const trimmedName: string = name.trim();
  const missingName: boolean = mode === "named" && !trimmedName;
  const storageChanged: boolean = notice === "storageChanged";
  const submitDisabled: boolean =
    busy || triggerDisabled || missingName || invalidCount || storageChanged;
  const inputDisabled: boolean = busy || closed;
  const guestName: string | null = response.data?.guestName ?? null;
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

  function fillForm(saved: AnonymousResponseDto | null | undefined): void {
    const savedCount: number = saved?.guestCount ?? 1;
    const savedCountInput: string = String(savedCount);
    const savedWithoutName: boolean = Boolean(saved) && !saved?.guestName;
    setMode(savedWithoutName ? "countOnly" : "named");
    setName(saved?.guestName ?? "");
    setCount(savedCountInput);
    setVersion(saved?.version ?? 0);
  }

  function handleOpenChange(next: boolean): void {
    if (busy) return;
    if (next) {
      mutation.reset();
      setNotice(null);
      fillForm(response.data);
    }
    setOpen(next);
  }

  function handleModeChange(next: AnonymousRsvpMode): void {
    setMode(next);
  }
  function handleNameChange(event: ChangeEvent<HTMLInputElement>): void {
    setName(event.currentTarget.value);
  }
  function handleCountChange(event: ChangeEvent<HTMLInputElement>): void {
    setCount(event.currentTarget.value);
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

  async function handleSaveError(error: ResolvedApiError): Promise<void> {
    const reason: string | undefined = apiErrorDetailMessage(error, "sharedInvitation");
    const registrationClosed: boolean = reason === "closed" || reason === "expired";
    if (registrationClosed) setClosed(true);
    if (reason !== "conflict") return;
    const latest: QueryObserverResult<AnonymousResponseDto | null, ResolvedApiError> =
      await response.refetch();
    if (latest.data) fillForm(latest.data);
    setNotice("conflict");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitDisabled) return;
    setNotice(null);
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
        return;
      }
    } catch {
      setStorageFailed(true);
      return;
    }
    const input: AnonymousResponseInput = {
      guestName: mode === "named" ? trimmedName : null,
      guestCount: countNumber,
      version,
    };
    mutation.mutate(input, { onSuccess: handleSaved, onError: handleSaveError });
  }

  return {
    open,
    mode,
    name,
    count,
    guestName,
    guestCount,
    busy,
    loading,
    closed,
    storageFailed,
    triggerDisabled,
    inputDisabled,
    submitDisabled,
    invalidCount,
    handleModeChange,
    handleNameChange,
    notice,
    queryError,
    saveError,
    handleOpenChange,
    handleCountChange,
    handleSubmit,
    handleCancel,
    handleRetry,
  };
}

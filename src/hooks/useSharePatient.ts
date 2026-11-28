"use client";

import { useCallback, useState } from "react";
import type {
  CreateSharedPatientRequest,
  SharePatientResponse,
} from "@/lib/shared-patients";

export interface UseSharePatientReturn {
  isSharing: boolean;
  isModalOpen: boolean;
  shareResult: SharePatientResponse | null;
  shareError: string | null;
  sharePatient: (
    payload: CreateSharedPatientRequest
  ) => Promise<SharePatientResponse | null>;
  openModal: () => void;
  closeModal: () => void;
  resetShare: () => void;
}

export function useSharePatient(): UseSharePatientReturn {
  const [isSharing, setIsSharing] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [shareResult, setShareResult] = useState<SharePatientResponse | null>(
    null
  );
  const [shareError, setShareError] = useState<string | null>(null);

  const sharePatient = useCallback(
    async (
      payload: CreateSharedPatientRequest
    ): Promise<SharePatientResponse | null> => {
      setIsSharing(true);
      setShareError(null);
      try {
        const res = await fetch("/api/shared-patients", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => null)) as
          | (SharePatientResponse & { error?: string })
          | null;

        if (!res.ok || !data?.token) {
          const message =
            data?.error ?? "Unable to create shareable patient link.";
          setShareError(message);
          setIsModalOpen(true);
          return null;
        }

        setShareResult(data);
        setIsModalOpen(true);
        return data;
      } catch {
        setShareError("Network error while creating shareable patient link.");
        setIsModalOpen(true);
        return null;
      } finally {
        setIsSharing(false);
      }
    },
    []
  );

  const openModal = useCallback(() => {
    setIsModalOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setIsModalOpen(false);
  }, []);

  const resetShare = useCallback(() => {
    setShareResult(null);
    setShareError(null);
    setIsModalOpen(false);
  }, []);

  return {
    isSharing,
    isModalOpen,
    shareResult,
    shareError,
    sharePatient,
    openModal,
    closeModal,
    resetShare,
  };
}

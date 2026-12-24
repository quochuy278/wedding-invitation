import { useTranslations } from "next-intl";
import type { ReactElement, ReactNode } from "react";
import { PaperTexture } from "./invitation-decorations";
import { InvitationHeader } from "./invitation-header";

type InvitationPageLayoutProps = { children: ReactNode; showWishes?: boolean };

export function InvitationPageLayout({
  children,
  showWishes = true,
}: InvitationPageLayoutProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Invitation.layout");
  const skipLabel: string = t("skipToContent");
  return (
    <div className="relative isolate min-h-screen overflow-clip bg-wedding-paper font-body text-wedding-ink leading-normal [&_section]:scroll-mt-8 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-4 [&_a:focus-visible]:outline-wedding-dusty-rose">
      <PaperTexture />
      <a
        href="#invitation-content"
        className="absolute top-2 left-3 z-20 -translate-y-[150%] bg-wedding-paper px-4 py-2 text-wedding-wine focus:translate-y-0"
      >
        {skipLabel}
      </a>
      <InvitationHeader showWishes={showWishes} />
      <main id="invitation-content">{children}</main>
    </div>
  );
}

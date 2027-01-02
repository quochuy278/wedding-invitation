import assert from "node:assert/strict";
import { after, test } from "node:test";
import { shareInvitationMessage } from "@/lib/invitations/share-link";
import { parseUpdateInvitationMessageInput } from "@/server/features/invitations/invitation.schema";
import { formatLocalDate, formatLocalTime, formatLocalWeekday } from "@/shared/utils/date";
import { lowercaseHonorifics } from "@/shared/utils/honorific";
import { normalizeSearchText } from "@/shared/utils/search";

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");

after(() => {
  if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
});

test("the form of address is lowercase inside a sentence and the guest's name is kept", () => {
  const expected: Record<string, string> = {
    "Cô Lan": "cô Lan",
    "Anh Chị Hà": "anh chị Hà",
    "Gia đình Anh Bảy": "gia đình anh Bảy",
    "Vợ chồng Em Dung": "vợ chồng em Dung",
    "Hai cháu Bích": "hai cháu Bích",
    "Anh Hai Thông": "anh Hai Thông",
    "Má Hai": "má Hai",
    "Bà Ngoại": "bà ngoại",
    "Bạn Kim Anh": "bạn Kim Anh",
    "Em Anh": "em Anh",
    "Các bạn Canh Tuất": "các bạn Canh Tuất",
    Thanh: "Thanh",
  };
  for (const [name, sentenceName] of Object.entries(expected)) {
    assert.equal(lowercaseHonorifics(name), sentenceName);
    assert.equal(lowercaseHonorifics(name.normalize("NFD")), sentenceName);
  }
});

test("search ignores Vietnamese accents, case and extra spaces", () => {
  assert.equal(normalizeSearchText("  Gia đình   Anh Đỉnh "), "gia dinh anh dinh");
  assert.equal(normalizeSearchText("Dượng Thưởng"), "duong thuong");
  assert.equal(normalizeSearchText("Dượng".normalize("NFD")), "duong");
});

test("the message shows the party time in the venue's time zone", () => {
  const eventAt = "2027-01-23T10:30:00.000Z";
  const timeZone = "Asia/Ho_Chi_Minh";
  assert.equal(formatLocalTime(eventAt, timeZone), "17:30");
  assert.equal(formatLocalWeekday(eventAt, timeZone), "Thứ Bảy");
  assert.equal(formatLocalDate(eventAt, timeZone), "23/01/2027");
});

test("the share sheet receives the whole message as text", async () => {
  const shared: ShareData[] = [];
  const share = async (data: ShareData): Promise<void> => {
    shared.push(data);
  };
  Object.defineProperty(globalThis, "navigator", { value: { share }, configurable: true });
  const message = "Kính mời cô Lan: https://wedding.example.invalid/invitation/ABC123";
  assert.equal(await shareInvitationMessage(message), true);
  assert.deepEqual(shared, [{ text: message }]);
});

test("a sent status update accepts only a boolean", () => {
  for (const isSent of [true, false]) {
    assert.deepEqual(parseUpdateInvitationMessageInput({ isSent }), {
      success: true,
      data: { isSent },
    });
  }
  for (const value of [null, {}, { isSent: "true" }, { isSent: null }]) {
    assert.equal(parseUpdateInvitationMessageInput(value).success, false);
  }
});

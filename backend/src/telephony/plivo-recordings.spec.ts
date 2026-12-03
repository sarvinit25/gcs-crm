import { isPlivoId, toRecording } from "./plivo.client";

describe("Plivo recordings", () => {
  it("accepts only safe ids", () => {
    expect(isPlivoId("a1b2c3d4-e5f6-7890-abcd-ef1234567890")).toBe(true);
    expect(isPlivoId("../etc/passwd")).toBe(false);
    expect(isPlivoId("short")).toBe(false);
    expect(isPlivoId(undefined)).toBe(false);
  });

  it("turns a row into a recording, duration in seconds", () => {
    const r = toRecording({ recording_id: "a1b2c3d4-e5f6-7890", call_uuid: "11111111-2222-3333", add_time: "2026-11-09 14:03:11+05:30", recording_duration_ms: "65400", recording_format: "MP3" });
    expect(r).toMatchObject({ id: "a1b2c3d4-e5f6-7890", callUuid: "11111111-2222-3333", seconds: 65, format: "mp3" });
    expect(r!.at).toBeInstanceOf(Date);
  });

  it("skips a row with an unsafe id", () => {
    expect(toRecording({ recording_id: "x/../y", call_uuid: "11111111-2222-3333" })).toBeNull();
  });
});

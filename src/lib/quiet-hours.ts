// 01:00–05:00 in Athens: the night's imports finish one after the other and
// almost nobody opens the app. Building the main lists after each of them would
// make the same lists ten times, so they are left for the first import after
// 05:00. Until 2026-12-24 a visitor of those hours paid for it: 8.4 s for the
// app's first screen. Now they get the evening's copy at once (every offer in it
// still runs: a new day is a new list, lib/shared-list) and start the new one.
//
// Pure: the website and the importers share it.
const hourFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', hour: '2-digit', hourCycle: 'h23' });

const athensHour = (at: Date): number => Number(hourFormat.format(at));
export const isQuietHour = (at: Date = new Date()): boolean => {
  const hour = athensHour(at);
  return hour >= 1 && hour < 5;
};

/** 00:00–01:00 in Athens: every list of the new day is still to be built (api/v1/feed, ping). */
export const isFirstHour = (at: Date = new Date()): boolean => athensHour(at) === 0;

/** How long the previous copy may be shown after a refresh in the quiet hours. */
export const QUIET_STALE_SECONDS = 5 * 3600;

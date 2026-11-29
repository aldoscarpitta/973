/* 97.3 — the only file to edit to connect the site.
 *
 * DROPBOX_URL  the /exec address of the radio drop box (Apps Script "Radio973_dropbox.gs").
 *              Empty = the contributions page says that sending is not open yet, and sends nothing.
 *              No key goes here: sending is public; the key stays in the script and on the tower.
 * NOW_URL      where "now playing" is read. Empty = DROPBOX_URL + "?now=1".
 *              If it does not answer, or the tower has not reported for NOW_STALE_MIN minutes,
 *              the site shows the programme from the palinsesto instead of a file name.
 */
window.R973_CONFIG = {
  DROPBOX_URL: "",
  NOW_URL: "",
  NOW_STALE_MIN: 4,
  NOW_POLL_S: 60,
  DEPLOY: "radio",          // drop box room (Drive subfolder) the tower collector empties
  MAX_MB: 25,               // per file; must not exceed MAX_MB in the Apps Script
  RECORD_MAX_S: 300,        // "registra ora" stops by itself after 5 minutes
  CONTACT_EMAIL: "",        // shown in the privacy note if set (to withdraw a contribution)
  RADIO_NAME: "Radio Tages" // placeholder name
};

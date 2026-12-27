# Argus review playbook

Verified 2026-12-01. What Argus tells a user to do when a signal needs review. The decision tree picks the verdict; this playbook says what to do; the LLM only fills in the facts.

Each review card reads top to bottom: **What Argus detected → Do this now → What it looks like → Who to call → What to tell them → Don't → Why it matters.**

## User profiles

### Military site survey

Teams surveying a base, forward site or critical infrastructure before or during operations.

Setup questions: Site type, Region, Unit spectrum manager / S6 phone, Team leader phone.

### RF expert

Technical analysts who read the live spectrum, the waterfall and each device in detail. Cards use the military survey's wording; the contact is the unit spectrum manager / S6. Starts on the RF expert page.

Setup questions: Region, Unit spectrum manager / S6 phone.

### Commercial ship

Bridge teams and security officers on merchant ships, in port or underway.

Setup questions: Ship name, Where are you?, Sea area, Flag state, Company Security Officer phone.

What each setup answer changes is listed under the field in the setup form (`hint` in `user_profiles.json`) and in [README.md](README.md#what-the-setup-answers-change).

## Contacts

| Contact | Phone | Other | Use for |
|---|---|---|---|
| US Coast Guard Navigation Center (NAVCEN) | +1 703-313-5900 | https://www.navcen.uscg.gov/report-a-problem | GPS problems and ghost or fake AIS targets, especially in or near US waters. NAVCEN passes GPS interference reports to the NATO Shipping Centre. |
| UK Maritime Trade Operations (UKMTO) | +44 2392 222060 | +44 7779 966976, +44 7585 795608; watchkeepers@ukmto.org; https://www.ukmto.org/reporting-formats/incident-report | Incidents and electronic interference in the Red Sea, Gulf of Aden, Arabian Sea, Gulf of Oman, Strait of Hormuz and Persian Gulf (UKMTO Voluntary Reporting Area). |
| NATO Shipping Centre (NSC) | +44 1923 956574 | info@shipping.nato.int; https://shipping.nato.int/nsc/page10303037.aspx | Electronic interference and suspicious activity, especially in the Mediterranean, Black Sea and Baltic. Accepts reports from anywhere. |
| Officer of the watch / Master | on board |  | Always first on board. |
| Company Security Officer (CSO) | set in Edit setup |  | Company reporting after the bridge is informed. |
| Unit spectrum manager / S6 | set in Edit setup |  | First call for interference. Starts a JSIR report if needed. |
| Survey team leader / commander | set in Edit setup |  | Always first on a military survey. |

Region routing for ships: US waters → US Coast Guard Navigation Center (NAVCEN); Red Sea / Gulf of Aden / Gulf of Oman / Persian Gulf → UK Maritime Trade Operations (UKMTO), NATO Shipping Centre (NSC); Mediterranean → NATO Shipping Centre (NSC); Black Sea → NATO Shipping Centre (NSC); Baltic → NATO Shipping Centre (NSC); Other → NATO Shipping Centre (NSC), US Coast Guard Navigation Center (NAVCEN). US-flag ships also report GPS problems to NAVCEN.

## Reviews

### Possible jamming (Act now)

Triggered by: judge: noise-floor rise; wide signal (over 1 MHz) with no known source in a band you rely on.

**Military site survey**

- *Detected:* Noise is rising across {band_name} ({frequency}), as jamming does.
- *Do this now:*
    1. Tell your team leader now.
    2. Check your radios and GPS.
    3. Keep recording. Note start and stop times.
    4. Call S6 with the report below.

**Commercial ship**

- *Detected:* Noise is rising across {band_name} ({frequency}), as jamming does.
- *Do this now:*
    1. Tell the officer of the watch now.
    2. Check GPS, AIS and radio for loss or errors.
    3. Cross-check position with radar, visual bearings and dead reckoning.
    4. Log the time, position and duration, then report (contacts below).

*Don't:* Do not transmit or try to counter it. Do not assume it is hostile: it may be a test or a fault.

*Why it matters:* Jamming can cut GPS, radios and data links. Early reports help others nearby and find the source.

### Signal in the GPS band (Act now)

Act now in every region; `raise_in_regions` keeps it Act now in Europe, the Middle East, the Red Sea / Gulf, the Mediterranean, the Black Sea and the Baltic even if the default is lowered.

Triggered by: site check: gnss_l1 (alert_any_signal); classifier: gnss_jammer.

**Military site survey**

- *Detected:* Argus sees a signal in the GPS band ({frequency}). Real GPS signals are too weak to see, so this may be interference or jamming.
- *Do this now:*
    1. Check if GPS receivers on site lose their fix or show wrong positions.
    2. Tell your team leader.
    3. Report to your unit spectrum manager / S6.

**Commercial ship**

- *Detected:* Argus sees a signal in the GPS band ({frequency}). Real GPS signals are too weak to see, so this may be interference or jamming.
- *Do this now:*
    1. Check the GPS: lost fix, jumping position or impossible speed?
    2. Cross-check position with radar, visual bearings and dead reckoning.
    3. Check the NAVCEN GPS testing schedule: it may be planned testing.
    4. Report to the contacts below with time, position and what failed.

*Don't:* Do not rely on GPS alone until it is cleared. Do not transmit.

*Why it matters:* Ships and units depend on GPS for position and timing. Spoofing can show a false position that looks normal.

### Possible drone link (Act now)

Triggered by: classifier: drone_link; judge: wifi-hopping; site check: drone_link band with hopping.

**Military site survey**

- *Detected:* Argus sees a hopping signal at {frequency} that looks like a drone control or video link, and this site does not expect one.
- *Do this now:*
    1. Tell your team leader now (force protection).
    2. Look and listen for a drone; note direction if seen.
    3. Keep Argus recording to see if it moves or stops.
    4. Report to your chain of command.

**Commercial ship**

- *Detected:* Argus sees a hopping signal at {frequency} that looks like a drone control or video link.
- *Do this now:*
    1. Tell the officer of the watch.
    2. Look for a drone around the ship; note bearing and time.
    3. In a security-risk area, follow the ship security plan and report to UKMTO or NSC.

*Don't:* Do not try to jam or interfere with the drone. Argus cannot tell where the drone is or who flies it.

*Why it matters:* Small drones are used for surveillance and attacks. The link is often the first sign one is nearby.

### Device not on the list (Check soon; Act now after 10 minutes)

Triggered by: a Wi-Fi or Bluetooth device the classifier named (Wi-Fi only with confirmed Wi-Fi frames), when an authorised-devices list was added and the device is not on it. Titled "Not on the ship's list" or "Not on the site's list".

**Military site survey**

- *Detected:* Argus hears a {device} device at {frequency} that is not on the site's list of authorised devices.
- *Do this now:*
    1. Find the device.
    2. Check it is authorised.
    3. Report it to your team leader.

**Commercial ship**

- *Detected:* Argus hears a {device} device at {frequency} that is not on the ship's list of authorised devices.
- *Do this now:*
    1. Find the device.
    2. Check it is authorised.
    3. Report it to the officer of the watch.

If its network name or maker matches Starlink or SpaceX, the card adds "It looks like a Starlink router."

*Don't:* Do not jam or switch off someone else's device. Argus only listens. Do not assume it is hostile: visitors' phones and new equipment are common.

*Why it matters:* An unknown router or tracker on board or on site can leak positions or data, or carry an unapproved satellite link.

### Possible distress beacon (Act now)

Triggered by: site check: epirb_406.

**Military site survey**

- *Detected:* Argus sees a signal at {frequency}, the band used by emergency distress beacons.
- *Do this now:*
    1. Tell your team leader now.
    2. Report up the chain of command: it may be a real emergency.

**Commercial ship**

- *Detected:* Argus sees a signal at {frequency}, the band used by emergency distress beacons (EPIRB / PLB).
- *Do this now:*
    1. Tell the officer of the watch now.
    2. Check the ship's own EPIRB is not activated by mistake.
    3. Follow GMDSS distress procedures if it is real.

*Don't:* Do not ignore it. Do not switch off another ship's or person's beacon.

*Why it matters:* A real beacon means someone may be in danger.

### Unusual activity on the AIS channels (Check soon)

Triggered by: site check: ais band with unexpected width or pattern.

**Military site survey**

- *Detected:* Argus sees unusual activity on the AIS ship-tracking channels ({frequency}).
- *Do this now:*
    1. Note it and tell your spectrum manager / S6.

**Commercial ship**

- *Detected:* Argus sees unusual activity on the AIS ship-tracking channels ({frequency}).
- *Do this now:*
    1. Compare the AIS targets on your display with radar and visual contacts.
    2. Look for ghost targets or ships in impossible places.
    3. Report ghost or fake AIS targets to NAVCEN.

*Don't:* Do not switch off your own AIS unless the ship security plan says so.

*Why it matters:* Fake AIS targets can hide real ships or invent ones that are not there.

### Unexpected signal in a safety band (Check soon)

Triggered by: site check: flag protected and signal not expected.

**Military site survey**

- *Detected:* Argus sees a signal in {band_name} ({frequency}), a safety-of-life band, that does not match what normally uses it.
- *Do this now:*
    1. Check the site profile: is there an airport, radar or test range nearby?
    2. If not, report to your spectrum manager / S6.

**Commercial ship**

- *Detected:* Argus sees a signal in {band_name} ({frequency}), a safety-of-life band, that does not match what normally uses it.
- *Do this now:*
    1. Check: is there a port radar, airport or naval vessel nearby?
    2. If not, log it and report it with your next routine report.

*Don't:* Listen only: never transmit in these bands.

*Why it matters:* These bands carry aviation, radar and distress traffic that people's safety depends on.

### Unknown signal (Log it)

Triggered by: site check: unknown; judge: not-in-profile.

**Military site survey**

- *Detected:* Argus sees a signal at {frequency} that it cannot match to anything expected at this site.
- *Do this now:*
    1. Keep recording for a few minutes.
    2. Add it to the survey log; flag it if it repeats or grows.

**Commercial ship**

- *Detected:* Argus sees a signal at {frequency} that it cannot match to anything expected here.
- *Do this now:*
    1. Keep recording.
    2. Log it; flag it if it repeats or affects any equipment.

*Don't:* Do not treat unknown as hostile. Most unknowns are ordinary devices.

*Why it matters:* Unknowns are leads, not alarms. A repeating unknown is worth an analyst's look.

### Argus is not sure (Log it)

Triggered by: classifier: label unknown or confidence below threshold.

**Military site survey**

- *Detected:* Argus found a signal at {frequency} but is not confident what it is ({confidence} sure).
- *Do this now:*
    1. Rescan the band.
    2. Save the recording for later analysis (Package for HQ).

**Commercial ship**

- *Detected:* Argus found a signal at {frequency} but is not confident what it is ({confidence} sure).
- *Do this now:*
    1. Rescan the band.
    2. Save the recording for later analysis.

*Don't:* Do not act on the guessed label.

*Why it matters:* A low-confidence guess can be wrong; a second look or an expert review settles it.

### Checks disagree (Log it)

Triggered by: combined verdict: agree is false.

**Military site survey**

- *Detected:* Argus's two checks disagree about the signal at {frequency}. It is showing the more cautious result.
- *Do this now:*
    1. Follow the more cautious result shown.
    2. Save the recording so an analyst can settle it.

**Commercial ship**

- *Detected:* Argus's two checks disagree about the signal at {frequency}. It is showing the more cautious result.
- *Do this now:*
    1. Follow the more cautious result shown.
    2. Save the recording for later review.

*Why it matters:* When the checks disagree, being cautious costs less than missing a threat.

## Rules for the LLM

- The decision tree decides the verdict. Never change it.
- Use only the facts, playbook entry and profile given. Never invent phone numbers, contacts, frequencies or steps.
- Fill {placeholders} from the facts; if a fact is missing, leave it out.
- Argus only listens. Never suggest transmitting, jamming or countering a signal.
- If a configurable contact has no phone set, write 'not set up yet' and show the next contact.
- Keep each step to one short sentence. Plain English for non-experts.
- Return the card fields as JSON; the app renders them. If the model is slow or offline, the app shows the playbook text as written.

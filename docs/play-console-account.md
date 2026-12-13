---
type: Playbook
title: Google Play developer account
description: How onData's Play Console developer account was opened and verified, step by step, with what to check when something breaks.
tags: [google-play, account, release]
timestamp: 2026-12-13
---

# What this is

Prosa will be published on Google Play from a developer account of the association onData, not of a person, so that other onData apps can use it too. This note records how the account was opened and verified, so that it can be done again for another organization and so that a problem with the account can be traced later. It holds no passwords, codes or personal documents. The decisions behind it are in the Wayfinder map [Map: publish Prosa on the Google Play Store](https://github.com/ondata/prosa/issues/292) and its tickets.

# The accounts involved

| Role | Account | Notes |
|---|---|---|
| Owner of the Play developer account | `apps@ondata.it` | Google Workspace user created for onData's app work. 2-step verification with an authenticator app and backup codes. |
| Owner of the Search Console property | the Workspace administrator account | Also the way back in if `apps@` loses its second factor (Admin console › Users › Security). |
| Contact person for Google, future admin | the president's onData account | To be invited in Play Console › Users and permissions once the account is verified. |

The president's former personal developer account, on a gmail address, was closed by Google on 2024-03-31 for inactivity; Play Console does not open a new one on the same Google account, which is why a new Workspace user was created.

In Chrome the three Google accounts sit side by side, so URLs need the right index: `/u/<n>/` in Google's URLs and `?authuser=<n>` for admin.google.com. The index depends on the order of sign-in: check the account shown before acting.

# Metadata for debugging

- **Developer account ID**: 5846225672462327716. Play Console home: `https://play.google.com/console/u/<n>/developers/5846225672462327716/home`.
- **Account type**: organization, non-profit, size 1-10. **Public developer name**: onData.
- **Legal name and address** (from the D&B record): ONDATA APS, Via Almeyda Damiani 5, 90141 Palermo, Italy. **D-U-N-S**: 443272223. The payments profile must match the D&B record exactly.
- **Public on Google Play**: legal name, D-U-N-S, address, developer email (`apps@ondata.it`), developer phone.
- **Organization website** (not public): `https://www.ondata.it`.
- **EU trader status**: non-trader.
- **Other developer account declared**: the president's closed personal one.
- **Search Console**: Domain property `ondata.it`, verified by a DNS `TXT` record `google-site-verification=…` at the root of `ondata.it`, in Aruba's DNS panel. Associations: "Play Developer Account / onData / https://www.ondata.it/".
- **Registration fee**: US$25, paid on 2026-12-12.

# Steps, in order

1. **Workspace user** (2026-12-12): in admin.google.com create the owner user. Turn on 2-step verification at its first sign-in: Play Console asks for it before signup. Generate and store backup codes outside the phone.
2. **D-U-N-S**: search D&B's free [UPIK](https://www.dnb.com/de-de/upik-en.html) lookup first. Non-profits are not exempt (only government bodies are), and an association often has a number already: onData did.
3. **Signup** at play.google.com/console, signed in as the owner: organization type, then the payments profile, created from the D-U-N-S record. The developer name must be unused on Play: a name kept by a closed account is refused. Fill the experience questions, declare older developer accounts, verify the contact email and phone with codes, accept the agreements, pay the fee.
4. **Trader status** (EU, Digital Services Act): declared non-trader from Play Console's account details.
5. **Website verification** (2026-12-13):
   - in Search Console, as the account that will own the property, add a **Domain** property and copy its `TXT` record;
   - add the record at the domain's root in the DNS provider (`@` in Aruba's panel), TTL 1 hour;
   - check it is public: `Resolve-DnsName -Name ondata.it -Type TXT -Server 8.8.8.8`;
   - press Verify. Search Console found the record only some tens of minutes after public DNS showed it;
   - in Play Console › Account details › Organization website, **Send verification request**;
   - the property owner approves it from the email or from Search Console › Settings › Associations.
6. **Organization verification**: Play asks for an organization document whose name and address match the account. The accepted Italian documents listed were: deed of incorporation (atto costitutivo), Chamber of Commerce extract (visura), VAT number certificate. onData has no VAT number, so the Agenzia delle Entrate *certificato di attribuzione del codice fiscale* was sent as its equivalent, with a note saying so.
7. **Representative's identity**: front and back of an identity card, as separate images. A PDF of a whole A4 page with both sides small in the middle was rejected as not legible.
8. **Phone verification**: unlocked only after the other checks.
9. **Then**: invite the admin, create the app, which registers its package name (`io.github.aborruso.prosa`; see [Android developer verification and Prosa's package name](https://github.com/ondata/prosa/issues/296)).

# When something breaks

- **Website no longer verified**: the `TXT` record was removed or the domain moved to other nameservers. Check it with `Resolve-DnsName` against `8.8.8.8`, then Search Console › Settings › Ownership verification.
- **Approval link opens "you don't have access to this property"**: the link opens with the browser's default Google account and on the URL-prefix property `https://www.ondata.it/`. Open Search Console as the property owner on the Domain property `sc-domain:ondata.it` (Settings › Associations), where the pending request appears.
- **Locked out of `apps@ondata.it`**: use a backup code; or, from the Workspace administrator account, Admin console › Users › onData Apps › Security, to get backup verification codes or turn 2-step verification off for a while.
- **A new phone number for 2-step verification cannot be used yet**: Google holds new second factors on a new account for a security period; it lifts by itself.
- **Payments profile or verification rejected for a mismatch**: compare name and address with the D&B record and the document sent; they must match. The D&B record says `Almeyda Damiani`, the codice fiscale certificate `Damiani Almeyda`: if the review objects, this is the first thing to look at.
- **Email about the account**: it goes to `apps@ondata.it`, some of it possibly to the contact person.

# Status

On 2026-12-13 the account exists and is paid, the website is verified, and organization and identity are in Google's review; "Create app" stays disabled until the review ends. The current state is in the map's notes.

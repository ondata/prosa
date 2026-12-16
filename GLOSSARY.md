---
type: Glossary
title: Prosa glossary
description: The words for what Prosa finds on a page and what it shows - views, what stands in the way, default browser, ads and trackers.
tags: [glossary, domain]
timestamp: 2026-12-16
---

# Prosa

An Android browser that opens every page in reading mode. These are the words for what Prosa finds on a page and what it shows.

## Views

**Reading view**:
The page's article alone, set by Prosa in its own type and theme.
_Avoid_: reader mode, reader

**Original page**:
The page as the site made it, shown by Prosa when it has no **Reading view** for it or when the person asks for it.
_Avoid_: site view, web view

**Preferred view**:
The view the person chose for a site: the **Reading view** or the **Original page**. Prosa opens that site's pages in it, and a tap on the book switches the view for one page only.
_Avoid_: site mode, default mode, readability flag

**App choice**:
For a site that has its own app, verified by Android, the person's choice between opening that site's links in the app or in Prosa. It is not a **Preferred view**: that decides how Prosa shows a site, this decides whether Prosa opens it at all.
_Avoid_: per-site choice, app link setting

**Link to an app**:
A link whose address is not a web page, such as a phone number, an email address, a place on a map or a link that names an app. Prosa hands it to Android, which opens it in another app. It is not an **App choice**: that is about a web link whose site has its own app.
_Avoid_: external link, deep link, non-web link

**Local file**:
An HTML file on the phone that another app hands to Prosa, such as an article saved for reading offline. Prosa shows it as it shows a web page, and it may do no more than a web page can. It is not a page of a site: it has no address on the web.
_Avoid_: saved page, offline page, file view

## What stands in the way

**Consent banner**:
A box asking for consent to cookies that still lets the article be read, also by refusing. Prosa leaves it out and shows the **Reading view**.
_Avoid_: cookie popup, cookie notice

**Consent wall**:
A box asking for consent to cookies that keeps the article from being read until it is answered: it offers only accepting or subscribing, or its choices sit where Prosa cannot read them. Prosa shows the **Original page** and reads the article if it is answered within two minutes; after that, reading is tried again when the person asks for it.
_Avoid_: cookie wall, consent banner

**Subscriber-only page**:
A page whose site does not send the article's text to people who are not subscribers. Prosa shows the **Original page**. A page that declares itself for subscribers but sends the whole text to everyone is not one.
_Avoid_: paywalled page, premium article

## Being a default browser

**Everyday browser behaviour**:
What a person expects from any browser they make their default, beyond reading: downloading a file, calling a number they tap, attaching a file to a form, playing a video full screen. Prosa is measured against Chrome on the same phone. It is not a reading feature, and it does not include what Prosa leaves out on purpose, such as tabs or bookmarks.
_Avoid_: basic features, standard features

## Ads and trackers

**Tracker**:
An address a page loads only to follow the person across sites or count their visits: analytics, pixels, fingerprinting scripts. Prosa blocks them on every page and in both views, with no exception per site, once its filter lists are loaded.
_Avoid_: tracking script, spyware

**Ad**:
An address a page loads only to show advertising. Prosa does not load it unless the person turned ad blocking off for that site.
_Avoid_: banner, sponsored content

**Blocked request**:
A request a page makes to a **Tracker** or an **Ad**, which Prosa does not let leave the phone.
_Avoid_: adblock, filtered request

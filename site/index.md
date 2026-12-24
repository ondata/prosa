# Prosa

*The web, for reading.*

Every page opens with just its text. A browser for Android.

Free and open source · No account · No tracking

[Get it on Google Play](https://play.google.com/store/apps/details?id=io.github.aborruso.prosa) · [Other ways to install it](install.html)

Android 10 or later · on Google Play and GitHub, soon on F-Droid

## The difference

The same news article, opened from the same link. In a normal browser the whole first screen is logo, menus, recommended videos and buttons: not one line of the article yet. In Prosa the text starts at once.

## The original page, one tap away

Prosa never takes the page away from you. One tap on the book icon shows the site as it was made; another brings the text back. From the menu you can also share the link or the whole text, or open the page in another browser. A site you read often can always open as text, or always as the original page.

[In the guide: reading mode and original page →](guide.html#reading-and-original)

## Reading appearance

Choose the size, the typeface and the theme. Literata is made for reading on screens; Atkinson Hyperlegible is designed for people with low vision. The theme follows your phone, or stays light or dark. If you want them, the article's images too: a button next to the book shows or hides them.

[In the guide: reading appearance →](guide.html#appearance) · [Why these typefaces and this layout →](readability.html)

## Quote cards

Select a sentence and turn it into an image, with the title and the site underneath: square, 4:5 for a post or tall for a story. Save it, send it to a chat or share it on social media. How: touch and hold the sentence to select it, then tap **Quote card** in the menu that appears, next to Copy and Share.

[In the guide: how to make a quote card →](guide.html#quote-cards)

## Why

If you opened a link to read it, the browser should show you something to read. That is why Prosa works best as your **default browser**: the links you tap in a chat, an email or another app open as text.

It also keeps a history on your phone, with search, that deletes entries older than 90 days by itself. Select some text and you can search it with DuckDuckGo without leaving Prosa. An article can also be [read aloud](guide.html#read-aloud) by your phone's voice, with the screen off too. And Prosa reads only what a site already shows to everyone: it never gets around a paywall or a login.

[Why I made Prosa →](why.html)

## How it is built

Prosa is an Android app made with Tauri. The page you open loads in a normal Android web view; Readability, the same library behind Firefox's Reader View, finds the article in it, and a second view shows the article alone, in Literata or Atkinson Hyperlegible. History, settings and quote cards are native Android code. Trackers and ads are blocked with adblock-rust, by Brave, and the EasyList and uBlock Origin lists.

Its [source code](https://github.com/ondata/prosa) is free and open, under the MIT licence. The components are described in [How it is built](https://github.com/ondata/prosa#how-it-is-built), in the README.

## Privacy

No account, no advertising, no usage statistics, no server of its own: whoever develops Prosa receives no data from the people who use it. Trackers are blocked on every page you open, and ads too, unless you allow them for a site you want to support. Your history and settings stay on your phone. The details are in the [privacy notes](privacy.html).

## What it can't do

- Some pages are not articles, such as a map, add their text late or need a login: there Prosa shows the original page.
- It never gets around a paywall.
- It is only for Android, for now.

[In the guide: when a page doesn't open in reading mode →](guide.html#no-reading-mode)

## Download

Prosa is on [Google Play](https://play.google.com/store/apps/details?id=io.github.aborruso.prosa): it is the simplest way to install it, and new versions arrive by themselves. It works on Android 10 or later.

If you prefer, you can install it by hand from [GitHub](https://github.com/ondata/prosa/releases/latest), the site where its code lives. It takes a few steps, and new versions are there first: on Google Play they arrive some days later, after Google's review, and not all of them. We are also working on publishing it on F-Droid, the catalogue of free software apps for Android.

To get the versions on GitHub by themselves, you can use [Obtainium](https://obtainium.imranr.dev), a free and open source app that checks Prosa's releases on GitHub and updates it.

[Get it on Google Play](https://play.google.com/store/apps/details?id=io.github.aborruso.prosa) · [How to install it from GitHub, step by step](install.html)

---

[Source code](https://github.com/ondata/prosa) on GitHub, under the MIT licence. How to use every feature, step by step: the [Prosa guide](guide.html). An idea by [Andrea Borruso](mailto:aborruso+prosa@gmail.com). [Italiano](it/)

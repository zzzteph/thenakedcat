# Room 100 for Android: what to say beside the download

It is one `.apk`, to be downloaded and put on a phone (README, "Android"). Here is what a page that has it wants to be told, ready to be copied. The package is `com.papercut.room100`.

## The words

**Name** (30 letters at most): Room 100

**In one line** (80 at most): One corridor, thirty-two doors, and your own room at the end of it. For adults.

**All of it** (4,000 at most):

> You come to in a room that is yours, and you don't know how you got there. Outside there is a round corridor with a door every
> few steps, and behind each of them somebody who knows you. Knock, and they tell you what they did. You never say a word. At the
> far end is one more door, with your own number on it. It isn't locked. There is only one thing to do, and that is to get there.
>
> You can walk past all the others. There is light behind the last one, a little or a lot of it, and nobody will tell you what it
> depends on. You also have a revolver and a sawn-off shotgun on you. Nobody asks you to use them, and nobody can stop you.
>
> If you only walk and listen, it is an evening in a strange house. If you don't, the corridor keeps the account.
>
> • Thirty-two doors, and about seventy people behind them, each with a past with you
> • People who see and hear for themselves, and take a raised gun the way people do
> • Rooms you can take apart, down to the walls
> • A bar, a supermarket, a police station, a battlefield in the snow: a clinic and four big places out of eleven in every game
> • Three endings, one sitting
> • Thumbs, a gamepad, or a keyboard and a mouse
> • Censorship in the menu, for whoever would rather not see the blood
> • No adverts, nothing to buy, no account, no internet
>
> It looks like something from a 1990s console, and it is for adults: there is blood and violence throughout. This is a work of
> fiction. Everybody and everything in it is made up; any likeness to real people, places or events is a coincidence, and is not
> intended.

**Kind:** Game, Action (or Adventure). **Words to be found by:** horror, first person, retro, story, offline.

## The pictures

| What | Which |
|---|---|
| The icon, 512x512 | `site/icon.png` |
| The banner, 1024x500 | `site/android/banner.jpg` (`tools/site_icon.py banner`) |
| On a phone, 1280x720 | `site/android/shots/` (`PHONE=1 tools/site_shots.sh site/android/shots`) |

## How old one has to be

Whoever gives the game out says so beside it. What is true of it:

| Asked | Answer |
|---|---|
| Violence | Yes: against people, realistic, close to; blood, wounds, limbs that come off; it can be done to people who do nothing to you |
| Fear | Yes: it is a horror game |
| Sexual matters, nakedness | No |
| Language | Mild swearing |
| Drink, tobacco, drugs | Yes: people drink and smoke; the player can drink beer and swallow pills, which lower a number |
| Gambling | **Yes, for play money**: a casino (roulette, cards, machines) and dice in a bar. The money is found and earned in the game, cannot be bought, and is worth nothing outside it |
| Hatred, real politics | No. A party and a politician are in it, both made up, and laughed at |
| Talking to other players, sharing where you are, buying things | No |

That comes to 18 almost everywhere (PEGI 18, ESRB Mature 17+ or Adults only, USK 18). There are no children in it who can come to harm.

## What it knows about whoever plays

Nothing. It asks for one permission, to make the phone tremble (`VIBRATE`), and has none for the internet. Its settings
lie on the phone and go with the game when that is taken off. Nothing is collected and
nothing is shared. In words, for the page:

> Room 100 collects nothing, sends nothing and shares nothing. It has no internet permission, no adverts and no accounts. What it
> remembers (your settings) stays on your device and is deleted together with the game.

## Where it can go

On a page of one's own, on itch.io, or wherever else a file can be downloaded. Nothing has to be asked of anybody; mark it as for adults. It is not made for the shops: they want
a key that is kept for good, and an account.

## Before each time

1. `tools/check_apk.sh room-100-<version>.apk` (the workflow does it with every build): what is in it is all there, and it starts.
2. Take the last version off a real phone, and put this one on: it starts.
3. Call the phone while playing; press Back in a talk, in the pause, on the title.

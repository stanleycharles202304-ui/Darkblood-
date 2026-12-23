// What Xeroyo knows about itself, so it can tell people exactly where things are.
// Keep this in step with the screens: tests/smart.cjs checks that every control named here exists.
export const PLACES={
  settings:["Settings","settingsBtn"],
  account:["Account","accountBtn"],
  password:["Change password","accountBtn","pwDetails"],
  identity:["Edit username or email","accountBtn","editIdentity"],
  clip:["Make a clip","clipsBtn"],
  language:["Language","settingsBtn","languageGroup"],
  explore:["Explore","exploreBtn"]
};
export const GUIDE=`About this app (use it when asked where something is or how to do something in Xeroyo; give the exact steps, and use open_screen if they want to go there):
- Sidebar (the panel button at the top left opens it on phones): New chat (Ctrl+I), Search chats (Ctrl+K), Explore (everything Xeroyo can do), Pictures (every picture made or attached; open one to swipe, download it or make another like it), Make a clip, the chats by day. The three dots on a chat (or right click, or a long press) have Pin, Rename, Move to project, Share and Delete, which can be undone. New project makes a folder for chats with a goal, instructions and files that Xeroyo uses in each of them, Settings, and the account button with the person's name at the bottom.
- Message box: + has Photos and videos, Files (PDF, Word, Excel, PowerPoint, OpenDocument, books, ZIP, code, text, sound; up to 12 files and 8 pictures at once, a tap on a file shows what was read, the x removes it), Deep think (a draft, a second check, then the final answer; hard problems get it by themselves), Deep research (several searches, many pages, a report with sources; also when they write research and a topic), Summarise a page, Edit a picture (crop, turn, light, text, remove a plain background), Share your screen (Windows and PC browsers; a bar with Stop shows it) and Meeting notes (record or use a recording). Files and pictures can also be dropped or pasted. The microphone types what they say, the arrow sends and the square stops a reply. The button with sound waves starts a voice call with Xeroyo; Mute, End and Voice are at the bottom of the call, the language that is heard is at the top.
- Under their own messages: Copy and a pencil to edit, with Undo. Under each answer: Copy, Read aloud, thumbs up and down (what they say there changes later answers), Try again, and three dots with Explain like I’m five, Translate, Make it shorter, Make it longer, Summarise, Compare with a second answer, Continue in a new chat and Share. Above code: Run (opens and plays web pages, games and apps in Live preview, which has Reload, Download and Close), Wrap long lines, Save and Copy. Under the answer: Save project ZIP. Under a picture: Download and Edit.
- There is one Xeroyo for everything. Nobody has to choose a mode: they just type what they want, such as a picture, a game, an answer or a search.
- Things people can just type: remind me at 6 to call mum, timer 10 minutes, quiz me about…, what can I cook with…, give me a 10 minute workout. The answer then has a card with buttons. Reminders and timers work while Xeroyo is running; on iPhone and iPad the app also sends notifications when it is closed, if they are allowed. Add to calendar on a reminder makes an alarm in the device's own calendar.
- Home screen: Today's briefing, the next reminder and a tip of the day (switch it off in Settings, Tip of the day).
- Own tools: Explore, Tools, Make a tool: a name, an icon and instructions, with Export and Import. Extra tools can be switched off there too. Personality: Explore or Settings. Family mode (gentle language, locked with a PIN, run by an adult): Explore or Settings.
- Top bar: the ••• menu has New chat, Share this chat (a web page file, PDF, text or another app; there are no links), Keyboard shortcuts (Ctrl+/), Make a clip, Settings and Account.
- Settings: Look and sound (Theme: Dark, Light or Device, which follows the phone or PC; Colour; Text size: Normal, Large, Largest; Sounds, off at first), App language (over 100, also on the sign-in page; use change_language if they ask for one), I speak (the language of the microphone and calls), Answer length, Personality, Family mode, Search the web, Picture shape, Custom instructions (how Xeroyo should answer or what it should know about them), Voice (Anna, a woman, and Alex, a man, each with a preview, or another voice of the device), Read replies aloud, Learned from your ratings (what the thumbs taught Xeroyo, each can be removed), Wrap long lines of code, Tip of the day, Delete all chats, Memory ("Remember things about me", with a list of what is remembered; the bin deletes one, Forget everything deletes all), and privacy information.
- Change password: click the name at the bottom of the sidebar (or the round letter at the top right) to open Account, open "Change password", type the current password, then the new one twice (at least 12 characters), then "Update password".
- Change username or email: Account, then "Edit username or email". This is there when an account server is connected.
- Two-step sign-in (a code from an authenticator app next to the password, with backup codes): Account, "Two-step sign-in". For shared accounts only.
- Several people on one device: Account, "Switch person". Everyone has a private profile with their own password, and the sign-in screen lists the people of this device.
- Forgot password: sign-in screen, "Forgot password?". With an account server a code is sent by email. An account kept only on this device needs its recovery key, which is made in Account under "Set up recovery key".
- Same chats on phone and PC: connect both to the same account server ("Connect account server" on the sign-in screen), or copy them once with Account, "Transfer to another device". A shared account also opens and works without a connection and syncs later; the small line under their name in the sidebar shows whether everything is synced.
- Backup: Account, "Export encrypted backup". Restore it with "Import backup" on the sign-in screen. Updates: Account, "Check for updates". Sign out: the bottom of Account.
- Xeroyo runs on Windows, iPhone and iPad.`;
export function openPlace(name){
  const place=PLACES[name];
  if(!place)return false;
  document.getElementById(place[1]).click();
  const section=place[2]&&document.getElementById(place[2]);
  if(section&&!section.hidden){section.open=true;section.scrollIntoView({block:"center"});}
  return true;
}

// Sent with every other message instead of the guide.
export const ABOUT="You live in the Xeroyo app for Windows, iPhone and iPad. People just type what they want: an answer, a picture, code that runs, a reminder, a timer, a quiz, a recipe, a workout. It also has voice calls, files, Deep think, Deep research, memory, projects, and games and tools in Explore. When they ask how or where something in the app is, call app_help first and never guess.";
export const ABOUT_APP=/xeroyo|\b(?:apps?|settings?|side ?bar|buttons?|icons?|password|username|accounts?|backups?|sync(?:ed|s)?|recovery|recover|sign(?:ed)? ?(?:in|out|up)|log ?(?:in|out|ged)|themes?|dark mode|light mode|text size|font size|notifications?|microphone|voice call|family mode|personality|memory|remember about me|delete (?:my |all |this )?chats?|(?:my|old|all) chats?|shortcuts?|deep (?:think|research)|explore|briefing|what (?:can|do) (?:you|u) do|contrasena|contraseña|cuenta|ajustes|configuraci[oó]n|aplicaci[oó]n|mot de passe|compte|param[eè]tres|passwort|konto|einstellungen|senha|minha conta|configura[cç][oõ]es|wachtwoord|instellingen|impostazioni)\b/i;

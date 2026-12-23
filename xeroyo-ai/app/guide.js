// What Xeroyo knows about itself, so it can tell people exactly where things are.
// Keep this in step with the screens: tests/smart.cjs checks that every control named here exists.
export const PLACES={
  settings:["Settings","settingsBtn"],
  account:["Account","accountBtn"],
  password:["Change password","accountBtn","pwDetails"],
  identity:["Edit username or email","accountBtn","editIdentity"],
  clip:["Make a clip","clipsBtn"],
  explore:["Explore","exploreBtn"]
};
export const GUIDE=`About this app (use it when asked where something is or how to do something in Xeroyo; give the exact steps, and use open_screen if they want to go there):
- Sidebar (the panel button at the top left opens it on phones): New chat (Ctrl+I), Search chats (Ctrl+K), Explore (everything Xeroyo can do), Make a clip, the list of recent chats (the bin icon on a chat deletes it), Settings, and the account button with the person's name at the bottom.
- Message box: + adds up to 4 photos or a file and has extra ways of working, the microphone types what they say, the arrow sends and the square stops a reply. The button with sound waves starts a voice call with Xeroyo; Mute, End and Voice are at the bottom of the call.
- Under their own last message: a pencil to edit it. Under each answer: Copy, Read aloud, Try again. Above code: Run (opens and plays web pages, games and apps in Live preview, which has Reload, Download and Close), Save and Copy. Under the answer: Save project ZIP. Under a picture: Download.
- There is one Xeroyo for everything. Nobody has to choose a mode: they just type what they want, such as a picture, a game, an answer or a search.
- Top bar: the ••• menu has New chat, Make a clip, Settings and Account.
- Settings: Answer length, Search the web, Picture shape, Custom instructions (how Xeroyo should answer or what it should know about them), Voice, Delete all chats, and privacy information.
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

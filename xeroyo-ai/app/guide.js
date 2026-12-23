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
- Sidebar (the panel button at the top left opens it on phones): New chat (Ctrl+I), Search chats (Ctrl+K), Explore (everything Xeroyo can do), Make a clip, the chats by day. The three dots on a chat (or right click, or a long press) have Pin, Rename, Move to project, Share and Delete, which can be undone. New project makes a folder for chats with a goal, instructions and files that Xeroyo uses in each of them, Settings, and the account button with the person's name at the bottom.
- Message box: + adds up to 4 photos or a file and has extra ways of working, the microphone types what they say, the arrow sends and the square stops a reply. The button with sound waves starts a voice call with Xeroyo; Mute, End and Voice are at the bottom of the call.
- Under their own messages: Copy and a pencil to edit, with Undo. Under each answer: Copy, Read aloud, thumbs up and down (what they say there changes later answers), Try again, and three dots with Explain like I’m five, Translate, Make it shorter, Make it longer, Summarise, Compare with a second answer, Continue in a new chat and Share. Above code: Run (opens and plays web pages, games and apps in Live preview, which has Reload, Download and Close), Wrap long lines, Save and Copy. Under the answer: Save project ZIP. Under a picture: Download.
- There is one Xeroyo for everything. Nobody has to choose a mode: they just type what they want, such as a picture, a game, an answer or a search.
- Top bar: the ••• menu has New chat, Share this chat (a web page file, PDF, text or another app; there are no links), Keyboard shortcuts (Ctrl+/), Make a clip, Settings and Account.
- Settings: Answer length, Search the web, Picture shape, Custom instructions (how Xeroyo should answer or what it should know about them), Voice, Read replies aloud, Learned from your ratings (what the thumbs taught Xeroyo, each can be removed), Wrap long lines of code, Delete all chats, and privacy information.
- Change password: click the name at the bottom of the sidebar (or the round letter at the top right) to open Account, open "Change password", type the current password, then the new one twice (at least 12 characters), then "Update password".
- Change username or email: Account, then "Edit username or email". This is there when an account server is connected.
- Forgot password: sign-in screen, "Forgot password?". With an account server a code is sent by email. An account kept only on this device needs its recovery key, which is made in Account under "Set up recovery key".
- Same chats on phone and PC: connect both to the same account server ("Connect account server" on the sign-in screen), or copy them once with Account, "Transfer to another device".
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

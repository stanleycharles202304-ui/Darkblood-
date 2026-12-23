// Thinks about the next chess move without holding up the screen.
import {best} from "./chess.js";
onmessage=e=>postMessage({id:e.data.id,move:best(e.data.moves,e.data.level,e.data.ms)});

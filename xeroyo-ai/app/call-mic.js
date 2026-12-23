// Runs on the audio thread: hands the microphone to call.js in 20 ms pieces. Its own output stays silent.
registerProcessor("xeroyo-mic",class extends AudioWorkletProcessor{
  constructor(){super();this.piece=new Float32Array(Math.round(sampleRate/50));this.at=0;}
  process([input]){
    for(const sample of input[0]||[]){
      this.piece[this.at++]=sample;
      if(this.at===this.piece.length){this.port.postMessage(this.piece.slice());this.at=0;}
    }
    return true;
  }
});
